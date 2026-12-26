import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import { nextAlertRunAt } from "./content-feature-persistence.js";

const uuid = z.string().uuid();
const alertRow = z.object({
  id: uuid, owner_id: uuid, workspace_id: uuid, name: z.string(), topic: z.string().nullable(),
  keywords: z.array(z.string()), source_ids: z.array(uuid), schedule_id: z.string().nullable(),
  time_zone: z.string().nullable(), last_evaluated_at: z.string().nullable(),
}).passthrough();
const articleRow = z.object({
  id: uuid, source_id: uuid, title: z.string(), canonical_url: z.string().url(), excerpt: z.string().nullable(),
  retrieved_at: z.string(), expires_at: z.string(),
}).strict();
const sourceRow = z.object({ id: uuid, name: z.string(), enabled: z.boolean(), license_review_status: z.string(), license_id: z.string().nullable(), license_url: z.string().nullable(), attribution: z.string(), rights_verified_at: z.string() }).strict();
const articleTopicRow = z.object({ article_id: uuid, content_topics: z.object({ name: z.string(), slug: z.string() }).nullable() }).strict();
const historyRow = z.object({ id: uuid, alert_id: uuid, owner_id: uuid, workspace_id: uuid, article_title: z.string().nullable(), article_url: z.string().nullable() }).strict();
const deliveryRow = z.object({ id: uuid, history_id: uuid, owner_id: uuid, workspace_id: uuid, attempts: z.number().int() }).strict();

type Alert = z.infer<typeof alertRow>;
type Article = z.infer<typeof articleRow>;
type Source = z.infer<typeof sourceRow>;

export class SupabaseContentAlertMonitor {
  private readonly workerId = randomUUID();

  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch, private readonly now = () => new Date()) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("ALERT_MONITOR_DATABASE_NOT_CONFIGURED");
  }

  async runOnce(signal: AbortSignal) {
    signal.throwIfAborted();
    await this.rpc("prune_expired_content_alert_history", {});
    const claimed = await this.rpc("claim_due_content_alerts", { p_lease_owner: this.workerId, p_batch_size: 25 });
    const alerts = z.array(alertRow).safeParse(claimed);
    if (!alerts.success) throw new Error("ALERT_CLAIM_RESPONSE_INVALID");
    let evaluated = 0;
    for (const alert of alerts.data) {
      signal.throwIfAborted();
      try {
        await this.evaluate(alert, signal);
        const evaluatedAt = this.now();
        const nextRunAt = nextAlertRunAt(alert.schedule_id!, alert.time_zone ?? "UTC", evaluatedAt);
        const finished = await this.rpc("finish_content_alert_run", {
          p_alert_id: alert.id, p_lease_owner: this.workerId,
          p_last_evaluated_at: evaluatedAt.toISOString(), p_next_run_at: nextRunAt,
        });
        if (finished !== true) throw new Error("ALERT_LEASE_LOST");
        evaluated += 1;
      } catch (error) {
        await this.rpc("release_content_alert_run", { p_alert_id: alert.id, p_lease_owner: this.workerId }).catch(() => null);
        if (signal.aborted) throw signal.reason;
        throw error;
      }
    }
    if (this.config.ALERT_EMAIL_ENABLED) await this.retryEmailDeliveries(signal);
    return evaluated;
  }

  private async evaluate(alert: Alert, signal: AbortSignal) {
    const since = alert.last_evaluated_at ?? this.now().toISOString();
    let after: { retrievedAt: string; id: string } | null = null;
    while (true) {
      const query: Record<string, string> = {
        select: "id,source_id,title,canonical_url,excerpt,retrieved_at,expires_at",
        retrieved_at: `gte.${since}`, expires_at: `gt.${this.now().toISOString()}`,
        order: "retrieved_at.asc,id.asc", limit: "50",
      };
      if (alert.source_ids.length) query.source_id = `in.(${alert.source_ids.join(",")})`;
      if (after) query.or = `(retrieved_at.gt.${after.retrievedAt},and(retrieved_at.eq.${after.retrievedAt},id.gt.${after.id}))`;
      const parsedArticles = z.array(articleRow).safeParse(await this.table("content_articles", query));
      if (!parsedArticles.success) throw new Error("ALERT_ARTICLE_RESPONSE_INVALID");
      if (!parsedArticles.data.length) break;
      const sources = await this.sources([...new Set(parsedArticles.data.map(({ source_id }) => source_id))]);
      const eligible = parsedArticles.data.filter((article) => {
        const source = sources.get(article.source_id);
        return source && source.enabled && source.license_review_status === "approved"
          && Boolean(source.attribution.trim()) && Boolean(source.license_id || source.license_url)
          && Date.parse(source.rights_verified_at) >= this.now().valueOf() - 90 * 24 * 60 * 60_000;
      });
      if (eligible.length) {
        const topicRows = await this.table("content_article_topics", {
          select: "article_id,content_topics(name,slug)",
          article_id: `in.(${eligible.map(({ id }) => id).join(",")})`, limit: "1000",
        });
        const parsedTopics = z.array(articleTopicRow).safeParse(topicRows);
        if (!parsedTopics.success) throw new Error("ALERT_TOPIC_RESPONSE_INVALID");
        const topics = new Map<string, string[]>();
        for (const row of parsedTopics.data) if (row.content_topics) topics.set(row.article_id, [
          ...(topics.get(row.article_id) ?? []), row.content_topics.name, row.content_topics.slug,
        ]);
        for (const article of eligible) {
          signal.throwIfAborted();
          if (alertMatches(alert, article, topics.get(article.id) ?? [])) await this.recordMatch(alert, article);
        }
      }
      const last = parsedArticles.data.at(-1)!;
      after = { retrievedAt: last.retrieved_at, id: last.id };
      if (parsedArticles.data.length < 50) break;
    }
  }

  private async recordMatch(alert: Alert, article: Article) {
    const result = await this.rpc("record_content_alert_match", {
      p_alert_id: alert.id, p_lease_owner: this.workerId, p_article_id: article.id,
      p_article_title: article.title.slice(0, 500), p_article_url: article.canonical_url,
      p_occurred_at: this.now().toISOString(),
    });
    const rows = z.array(historyRow).safeParse(result);
    if (!rows.success) throw new Error("ALERT_HISTORY_RESPONSE_INVALID");
  }

  private async retryEmailDeliveries(signal: AbortSignal, historyId?: string) {
    const rows = await this.table("content_alert_deliveries", {
      select: "id,history_id,owner_id,workspace_id,attempts", status: "in.(queued,failed)", attempts: "lt.5",
      ...(historyId ? { history_id: `eq.${historyId}` } : {}), order: "updated_at.asc,id.asc", limit: "20",
    });
    const deliveries = z.array(deliveryRow).safeParse(rows);
    if (!deliveries.success) throw new Error("ALERT_DELIVERY_RESPONSE_INVALID");
    for (const delivery of deliveries.data) {
      signal.throwIfAborted();
      const historyRows = await this.table("content_alert_history", {
        select: "id,alert_id,owner_id,workspace_id,article_title,article_url", id: `eq.${delivery.history_id}`,
        owner_id: `eq.${delivery.owner_id}`, workspace_id: `eq.${delivery.workspace_id}`, limit: "1",
      });
      const history = z.array(historyRow).safeParse(historyRows).success ? (historyRows as z.infer<typeof historyRow>[])[0] : undefined;
      if (!history) continue;
      const alerts = await this.table("content_alerts", {
        select: "id,name", id: `eq.${history.alert_id}`, owner_id: `eq.${delivery.owner_id}`, workspace_id: `eq.${delivery.workspace_id}`, limit: "1",
      });
      const alert = z.array(z.object({ id: uuid, name: z.string() }).strict()).safeParse(alerts);
      if (!alert.success || !alert.data[0]) continue;
      try {
        const sent = await this.sendEmail(delivery, alert.data[0].name, history);
        await this.updateDelivery(delivery, sent ? "sent" : "failed", sent ? null : "user_opted_out", !sent);
      } catch {
        await this.updateDelivery(delivery, "failed", "provider_error");
      }
    }
  }

  private async sendEmail(delivery: z.infer<typeof deliveryRow>, alertName: string, history: z.infer<typeof historyRow>) {
    const preferenceRows = await this.table("content_alert_preferences", {
      select: "enabled", owner_id: `eq.${delivery.owner_id}`, workspace_id: `eq.${delivery.workspace_id}`, channel: "eq.email", limit: "1",
    });
    const preferences = z.array(z.object({ enabled: z.boolean() }).strict()).safeParse(preferenceRows);
    if (!preferences.success) throw new Error("ALERT_EMAIL_PREFERENCE_INVALID");
    if (preferences.data[0]?.enabled !== true) return false;
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    const userUrl = new URL(`/auth/v1/admin/users/${delivery.owner_id}`, this.config.SUPABASE_URL);
    const userResponse = await this.fetcher(userUrl, { headers: { apikey: key, authorization: `Bearer ${key}`, accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS) });
    if (!userResponse.ok) throw new Error("ALERT_RECIPIENT_LOOKUP_FAILED");
    const user = z.object({ email: z.string().email() }).passthrough().safeParse(await userResponse.json());
    if (!user.success) throw new Error("ALERT_RECIPIENT_UNAVAILABLE");
    const title = history.article_title ?? "A new article matched your alert";
    const link = history.article_url;
    const safeAlertName = alertName.replace(/[\r\n]+/g, " ").slice(0, 80);
    const text = `${safeAlertName}\n\n${title}${link ? `\n${link}` : ""}`;
    const mail = await this.fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${this.config.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": `alert-${delivery.history_id}-email` },
      body: JSON.stringify({ from: this.config.ALERT_EMAIL_FROM, to: [user.data.email], subject: `Alert: ${safeAlertName}`, text }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!mail.ok) throw new Error("ALERT_EMAIL_PROVIDER_FAILED");
    return true;
  }

  private async updateDelivery(delivery: z.infer<typeof deliveryRow>, status: "sent" | "failed", error: string | null, permanent = false) {
    const response = await this.request("content_alert_deliveries", {
      method: "PATCH", query: { id: `eq.${delivery.id}`, owner_id: `eq.${delivery.owner_id}`, status: "in.(queued,failed)", attempts: "lt.5" },
      body: { status, attempts: permanent ? 5 : delivery.attempts + 1, last_error: error, updated_at: this.now().toISOString() },
    });
    if (!response.ok) throw new Error("ALERT_DELIVERY_UPDATE_FAILED");
  }

  private async sources(ids: string[]) {
    if (!ids.length) return new Map<string, Source>();
    const rows = await this.table("content_sources", { select: "id,name,enabled,license_review_status,license_id,license_url,attribution,rights_verified_at", id: `in.(${ids.join(",")})`, limit: String(ids.length) });
    const parsed = z.array(sourceRow).safeParse(rows);
    if (!parsed.success) throw new Error("ALERT_SOURCE_RESPONSE_INVALID");
    return new Map(parsed.data.map((source) => [source.id, source]));
  }

  private async rpc(name: string, body: Record<string, unknown>) {
    const response = await this.request(`rpc/${name}`, { method: "POST", query: {}, body });
    if (!response.ok) throw new Error("ALERT_SCHEDULER_RPC_FAILED");
    return response.json() as Promise<unknown>;
  }

  private async table(name: string, query: Record<string, string>) {
    const response = await this.request(name, { method: "GET", query });
    if (!response.ok) throw new Error("ALERT_MONITOR_READ_FAILED");
    return response.json() as Promise<unknown>;
  }

  private request(path: string, options: { method: "GET" | "POST" | "PATCH"; query: Record<string, string>; headers?: Record<string, string>; body?: unknown }) {
    const url = new URL(`/rest/v1/${path}`, this.config.SUPABASE_URL);
    for (const [key, value] of Object.entries(options.query)) url.searchParams.set(key, value);
    const serviceKey = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    return this.fetcher(url, {
      method: options.method,
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, accept: "application/json", ...(options.body === undefined ? {} : { "content-type": "application/json" }), ...options.headers },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
  }
}

export function alertMatches(alert: Pick<Alert, "topic" | "keywords">, article: Pick<Article, "title" | "excerpt">, topicNames: string[]) {
  const corpus = `${article.title} ${article.excerpt ?? ""}`.toLocaleLowerCase();
  const topic = alert.topic?.trim().toLocaleLowerCase();
  return Boolean((topic && (corpus.includes(topic) || topicNames.some((name) => name.toLocaleLowerCase().includes(topic))))
    || alert.keywords.some((keyword) => corpus.includes(keyword.toLocaleLowerCase())));
}

export function createContentAlertWorker(monitor: SupabaseContentAlertMonitor, enabled: boolean, intervalMs = 60_000, onError: (error: unknown) => void = () => undefined) {
  let stopping = false;
  let task: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wake: (() => void) | null = null;
  const controller = new AbortController();
  return {
    start() {
      if (task) return task;
      stopping = false;
      task = (async () => {
        while (!stopping) {
          try { if (enabled) await monitor.runOnce(controller.signal); } catch (error) { if (!controller.signal.aborted) onError(error); }
          if (stopping) break;
          await new Promise<void>((resolve) => {
            wake = resolve;
            timer = setTimeout(() => { timer = null; wake = null; resolve(); }, intervalMs);
          });
        }
        task = null;
      })();
      return task;
    },
    stop() {
      stopping = true;
      controller.abort();
      if (timer) clearTimeout(timer);
      timer = null;
      wake?.();
      wake = null;
    },
  };
}
