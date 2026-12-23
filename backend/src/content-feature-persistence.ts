import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { AlertCreateInput, AlertPatchInput, AudioProgress, ContentFeaturePersistence, OwnedAudioAsset } from "./content-feature-routes.js";

const uuid = z.string().uuid();
const audioAssetRow = z.object({
  id: uuid,
  workspace_id: uuid,
  kind: z.string(),
  privacy: z.string(),
  status: z.string(),
}).passthrough();
const audioJobRow = z.object({ duration_ms: z.number().int().nonnegative().nullable() }).strict();
const workspaceRow = z.object({ id: uuid }).strict();
const alertRow = z.object({
  id: uuid,
  owner_id: uuid,
  workspace_id: uuid,
  name: z.string(),
  topic: z.string().nullable(),
  keywords: z.array(z.string()),
  source_ids: z.array(z.string()),
  schedule_id: z.string().nullable(),
  time_zone: z.string().nullable(),
  status: z.enum(["active", "paused", "pending", "failed", "disabled"]),
  next_run_at: z.string().nullable(),
  updated_at: z.string(),
}).strict();
const historyRow = z.object({ id: uuid, alert_id: uuid, message: z.string(), occurred_at: z.string() }).strict();
const alertSelect = "id,owner_id,workspace_id,name,topic,keywords,source_ids,schedule_id,time_zone,status,next_run_at,updated_at";

function alertItem(row: z.infer<typeof alertRow>) {
  const paused = row.status === "paused";
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    topic: row.topic,
    keywords: row.keywords,
    sourceIds: row.source_ids,
    scheduleId: row.schedule_id,
    timeZone: row.time_zone,
    nextRunAt: row.next_run_at,
    actions: { edit: paused, pause: row.status === "active", resume: false, delete: true },
    history: [],
  };
}

export class SupabaseContentFeaturePersistence implements ContentFeaturePersistence {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) throw new Error("CONTENT_FEATURE_DATABASE_NOT_CONFIGURED");
  }

  async resolveOwnedAudioAsset(actorId: string, accessToken: string, assetId: string): Promise<OwnedAudioAsset | null> {
    if (!uuid.safeParse(actorId).success || !uuid.safeParse(assetId).success || !accessToken) return null;
    const rows = await this.table("storage_assets", accessToken, {
      select: "id,workspace_id,kind,privacy,status",
      id: `eq.${assetId}`,
      owner_id: `eq.${actorId}`,
      limit: "1",
    });
    const result = z.array(audioAssetRow).safeParse(rows);
    const row = result.success ? result.data[0] : undefined;
    if (!row) return null;
    const audioJobs = await this.table("audio_processing_jobs", accessToken, {
      select: "duration_ms",
      owner_id: `eq.${actorId}`,
      workspace_id: `eq.${row.workspace_id}`,
      result_asset_id: `eq.${assetId}`,
      status: "eq.succeeded",
      order: "updated_at.desc,id.desc",
      limit: "1",
    });
    const parsedJobs = z.array(audioJobRow).safeParse(audioJobs);
    if (!parsedJobs.success) throw new Error("AUDIO_JOB_RESPONSE_INVALID");
    const durationMs = parsedJobs.data[0]?.duration_ms;
    return { workspaceId: row.workspace_id, kind: row.kind, privacy: row.privacy, status: row.status, durationSeconds: durationMs == null ? null : durationMs / 1000 };
  }

  async saveAudioProgress(actorId: string, accessToken: string, assetId: string, workspaceId: string, progress: AudioProgress): Promise<void> {
    if (![actorId, assetId, workspaceId].every((value) => uuid.safeParse(value).success) || !accessToken) throw new Error("AUDIO_PROGRESS_FORBIDDEN");
    const now = new Date().toISOString();
    const response = await this.request("audio_playback_progress", accessToken, {
      method: "POST",
      query: { on_conflict: "owner_id,workspace_id,asset_id" },
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: {
        owner_id: actorId,
        workspace_id: workspaceId,
        asset_id: assetId,
        position_seconds: progress.completed && progress.durationSeconds !== null ? progress.durationSeconds : progress.positionSeconds,
        duration_seconds: progress.durationSeconds,
        completed: progress.completed,
        last_played_at: now,
        updated_at: now,
      },
    });
    if (!response.ok) throw new Error("AUDIO_PROGRESS_SAVE_FAILED");
  }

  async listAlerts(actorId: string, accessToken: string): Promise<unknown> {
    if (!uuid.safeParse(actorId).success || !accessToken) throw new Error("ALERT_READ_FORBIDDEN");
    const workspaceId = await this.workspaceId(actorId, accessToken);

    const rows = await this.table("content_alerts", accessToken, {
      select: alertSelect,
      owner_id: `eq.${actorId}`,
      workspace_id: `eq.${workspaceId}`,
      order: "updated_at.desc,id.desc",
      limit: "200",
    });
    const parsed = z.array(alertRow).safeParse(rows);
    if (!parsed.success) throw new Error("ALERT_RESPONSE_INVALID");
    const ids = parsed.data.map(({ id }) => id);
    const history = ids.length ? await this.table("content_alert_history", accessToken, {
      select: "id,alert_id,message,occurred_at",
      owner_id: `eq.${actorId}`,
      workspace_id: `eq.${workspaceId}`,
      alert_id: `in.(${ids.join(",")})`,
      order: "occurred_at.desc,id.desc",
      limit: "1000",
    }) : [];
    const events = z.array(historyRow).safeParse(history);
    if (!events.success) throw new Error("ALERT_HISTORY_INVALID");
    const byAlert = new Map<string, Array<{ id: string; occurredAt: string; message: string }>>();
    for (const event of events.data) {
      const list = byAlert.get(event.alert_id) ?? [];
      if (list.length < 50) list.push({ id: event.id, occurredAt: event.occurred_at, message: event.message });
      byAlert.set(event.alert_id, list);
    }
    return {
      data: {
        alerts: parsed.data.map((alert) => ({ ...alertItem(alert), history: byAlert.get(alert.id) ?? [] })),
        capabilities: {
          create: true,
          topic: true,
          keywords: true,
          sourceFilters: [],
          schedules: [],
          history: false,
          notificationPreferences: false,
          scheduler: false,
          delivery: false,
          configurationOnly: true,
        },
        preferences: [],
      },
    };
  }

  async createAlert(actorId: string, accessToken: string, input: AlertCreateInput): Promise<unknown> {
    this.assertUnsupportedAlertFilters(input);
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const result = await this.writeAlert(accessToken, {
      method: "POST",
      query: { select: alertSelect },
      headers: { prefer: "return=representation" },
      body: {
        owner_id: actorId,
        workspace_id: workspaceId,
        name: input.name,
        topic: input.topic ?? null,
        keywords: input.keywords ?? [],
        source_ids: [],
        schedule_id: null,
        time_zone: null,
        status: "paused",
        next_run_at: null,
      },
    });
    return alertItem(result);
  }

  async updateAlert(actorId: string, accessToken: string, alertId: string, input: AlertPatchInput): Promise<unknown | null> {
    this.assertUnsupportedAlertFilters(input);
    if (input.status === "active") throw new Error("ALERT_SCHEDULER_UNAVAILABLE");
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.name !== undefined) body.name = input.name;
    if (input.topic !== undefined) body.topic = input.topic;
    if (input.keywords !== undefined) body.keywords = input.keywords;
    if (input.status === "paused") {
      body.status = "paused";
      body.next_run_at = null;
      body.schedule_id = null;
    }
    const response = await this.request("content_alerts", accessToken, {
      method: "PATCH",
      query: { select: alertSelect, id: `eq.${alertId}`, owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, status: input.status === "paused" ? "in.(active,paused)" : "eq.paused" },
      headers: { prefer: "return=representation" },
      body,
    });
    if (!response.ok) throw new Error("ALERT_WRITE_FAILED");
    const result = z.array(alertRow).safeParse(await response.json().catch(() => null));
    if (!result.success) throw new Error("ALERT_RESPONSE_INVALID");
    return result.data[0] ? alertItem(result.data[0]) : null;
  }

  async removeAlert(actorId: string, accessToken: string, alertId: string): Promise<boolean> {
    const workspaceId = await this.workspaceId(actorId, accessToken);
    const response = await this.request("content_alerts", accessToken, {
      method: "DELETE",
      query: { select: "id", id: `eq.${alertId}`, owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}` },
      headers: { prefer: "return=representation" },
    });
    if (!response.ok) throw new Error("ALERT_WRITE_FAILED");
    const result = z.array(z.object({ id: uuid }).strict()).safeParse(await response.json().catch(() => null));
    if (!result.success) throw new Error("ALERT_RESPONSE_INVALID");
    return result.data.length === 1;
  }

  private async workspaceId(actorId: string, accessToken: string) {
    if (!uuid.safeParse(actorId).success || !accessToken) throw new Error("ALERT_READ_FORBIDDEN");
    const workspaceRows = await this.table("personal_workspaces", accessToken, { select: "id", owner_id: `eq.${actorId}`, limit: "1" });
    const workspaceResult = z.array(workspaceRow).safeParse(workspaceRows);
    const workspaceId = workspaceResult.success ? workspaceResult.data[0]?.id : undefined;
    if (!workspaceId) throw new Error("PERSONAL_WORKSPACE_UNAVAILABLE");
    return workspaceId;
  }

  private assertUnsupportedAlertFilters(input: AlertCreateInput | AlertPatchInput) {
    if ((input.sourceIds?.length ?? 0) > 0 || (input.scheduleId !== undefined && input.scheduleId !== "")) {
      throw new Error("ALERT_FILTER_UNAVAILABLE");
    }
  }

  private async writeAlert(token: string, options: { method: "POST"; query: Record<string, string>; headers: Record<string, string>; body: unknown }) {
    const response = await this.request("content_alerts", token, options);
    if (!response.ok) throw new Error("ALERT_WRITE_FAILED");
    const result = z.array(alertRow).safeParse(await response.json().catch(() => null));
    if (!result.success || !result.data[0]) throw new Error("ALERT_RESPONSE_INVALID");
    return result.data[0];
  }

  private async table(name: "storage_assets" | "audio_processing_jobs" | "personal_workspaces" | "content_alerts" | "content_alert_history", token: string, query: Record<string, string>): Promise<unknown> {
    const response = await this.request(name, token, { method: "GET", query });
    if (!response.ok) throw new Error("CONTENT_FEATURE_READ_FAILED");
    return response.json() as Promise<unknown>;
  }

  private request(name: string, token: string, options: { method: "GET" | "POST" | "PATCH" | "DELETE"; query: Record<string, string>; headers?: Record<string, string>; body?: unknown }) {
    const url = new URL(`/rest/v1/${name}`, this.config.SUPABASE_URL);
    for (const [key, value] of Object.entries(options.query)) url.searchParams.set(key, value);
    return this.fetcher(url, {
      method: options.method,
      headers: {
        apikey: this.config.SUPABASE_ANON_KEY!,
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...options.headers,
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
  }
}
