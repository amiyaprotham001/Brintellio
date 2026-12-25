import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { ContentFeatureAdapter, ContentFeatureOperation } from "./content-feature-routes.js";
import { canonicalizeUrl, canonicalContentSchema, finalizeCanonicalRecord, parseSourceDate, type CanonicalContentRecord } from "./providers/canonical.js";
import { ProviderHttpClient } from "./providers/transport.js";

const uuid = z.string().uuid();
const sourceRow = z.object({
  id: uuid, provider_id: z.literal("rss"), name: z.string().min(1).max(200), source_type: z.string().min(1).max(80),
  description: z.string().nullable(), website_url: z.string().url(), feed_url: z.string().url(),
  license_review_status: z.enum(["approved", "pending", "denied"]), license_id: z.string().nullable(), license_url: z.string().url().nullable(),
  attribution: z.string().min(1).max(1000), excerpt_storage_allowed: z.boolean(), excerpt_display_allowed: z.boolean(), max_excerpt_chars: z.number().int().min(0).max(1000),
  retention_days: z.number().int().min(1).max(3650), rights_verified_at: z.string().datetime({ offset: true }),
  enabled: z.boolean(), next_fetch_at: z.string().datetime({ offset: true }).nullable(), last_retrieved_at: z.string().datetime({ offset: true }).nullable(),
}).strict();
const articleRow = z.object({
  id: uuid, source_id: uuid, provider_record_id: z.string(), canonical_url: z.string().url(), title: z.string(), excerpt: z.string().nullable(),
  published_at: z.string().nullable(), retrieved_at: z.string(), expires_at: z.string(), canonical_record: canonicalContentSchema,
}).strict();
const topicRow = z.object({ id: uuid, slug: z.string(), name: z.string(), description: z.string().nullable() }).strict();

type Source = z.infer<typeof sourceRow>;
type Article = z.infer<typeof articleRow>;
const articleColumns = "id,source_id,provider_record_id,canonical_url,title,excerpt,published_at,retrieved_at,expires_at,canonical_record";
const sourceColumns = "id,provider_id,name,source_type,description,website_url,feed_url,license_review_status,license_id,license_url,attribution,excerpt_storage_allowed,excerpt_display_allowed,max_excerpt_chars,retention_days,rights_verified_at,enabled,next_fetch_at,last_retrieved_at";

function xmlText(value: string | undefined): string | null {
  if (!value) return null;
  const text = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, code: string) => decodeXmlCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => decodeXmlCodePoint(Number.parseInt(code, 16)))
    .replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" })[entity]!)
    .replace(/\s+/g, " ").trim();
  return text || null;
}

function decodeXmlCodePoint(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff)
    ? String.fromCodePoint(value)
    : "";
}

function tag(block: string, name: string): string | null {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}\\s*>`, "i").exec(block);
  return xmlText(match?.[1]);
}

function feedItems(xml: string) {
  const matches = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/gi)];
  return matches.flatMap((match) => {
    const block = match[2] ?? "";
    const title = tag(block, "title");
    const rawLink = tag(block, "link") ?? /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?\s*>/i.exec(block)?.[1] ?? null;
    const url = rawLink && rawLink.length <= 2048 ? canonicalizeUrl(rawLink) : null;
    if (!title || !url) return [];
    return [{
      title: title.slice(0, 2000), url,
      id: (tag(block, "guid") ?? tag(block, "id") ?? url).slice(0, 512),
      excerpt: tag(block, "description") ?? tag(block, "summary") ?? tag(block, "content:encoded"),
      publishedAt: normalizeFeedDate(tag(block, "pubDate") ?? tag(block, "published") ?? tag(block, "updated")),
      categories: [...block.matchAll(/<category(?:\s[^>]*)?>([\s\S]*?)<\/category\s*>/gi)]
        .flatMap((item) => xmlText(item[1]) ? [xmlText(item[1])!.slice(0, 100)] : []).slice(0, 8),
    }];
  });
}

function normalizeFeedDate(value: string | null) {
  if (!value) return null;
  const parsed = parseSourceDate(value);
  if (parsed) return parsed.value;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? date.toISOString() : null;
}

function stableUuid(value: string) {
  const hex = createHash("sha256").update(value).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 3) | 8).toString(16);
  const id = hex.join("");
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}

function feedHost(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || isIP(parsed.hostname)
    || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/i.test(parsed.hostname)) throw new Error("RSS_FEED_URL_INVALID");
  return parsed.hostname;
}

function approved(source: Source, now: number) {
  return source.enabled && source.license_review_status === "approved"
    && Boolean(source.attribution.trim()) && Boolean(source.license_id || source.license_url)
    && Date.parse(source.rights_verified_at) >= now - 90 * 24 * 60 * 60 * 1000;
}

function story(article: Article, source: Source, topic?: { id: string; name: string } | null) {
  return {
    id: article.id, title: article.title,
    excerpt: source.excerpt_storage_allowed && source.excerpt_display_allowed ? article.excerpt : null,
    sourceId: source.id, sourceName: source.name,
    sourceUrl: source.website_url, articleUrl: article.canonical_url, publishedAt: article.published_at,
    retrievedAt: article.retrieved_at, freshnessLabel: freshness(article.retrieved_at),
    topicId: topic?.id ?? null, topicName: topic?.name ?? null, savedItemId: null, relatedStories: [],
  };
}

function freshness(value: string) {
  const age = Date.now() - Date.parse(value);
  if (age < 24 * 60 * 60 * 1000) return "Retrieved within the last day";
  if (age < 7 * 24 * 60 * 60 * 1000) return "Retrieved within the last week";
  return "Older retrieval";
}

function cursorOffset(cursor: string | undefined) {
  if (!cursor) return 0;
  try {
    const offset = Number(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Number.isSafeInteger(offset) && offset >= 0 && offset <= 100_000) return offset;
  } catch { /* invalid cursors restart at the first page */ }
  throw new Error("CONTENT_CURSOR_INVALID");
}

function pagedCursor(offset: number, count: number, pageSize: number) {
  return count > pageSize ? Buffer.from(String(offset + pageSize)).toString("base64url") : null;
}

function parseGeneratedIdFilter(filter: string) {
  const match = /^in\.\(([\da-f,-]+)\)$/.exec(filter);
  if (match) return new Set(match[1]!.split(",").filter((id) => uuid.safeParse(id).success));
  const equal = /^eq\.([\da-f-]+)$/.exec(filter);
  return new Set(equal && uuid.safeParse(equal[1]).success ? [equal[1]!] : []);
}

export class SupabaseDiscoverContentService {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch, private readonly now = () => new Date()) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("DISCOVER_DATABASE_NOT_CONFIGURED");
  }

  adapters(): Partial<Record<ContentFeatureOperation, ContentFeatureAdapter>> {
    return {
      "sources.list": (request) => this.listSources(request.actorId, request.query),
      "discover.list": (request) => this.listStories(request.actorId, request.query),
      "discover.topic": (request) => this.topic(request.actorId, request.resourceId!, request.query),
      "discover.follow": (request) => this.follow(request.actorId, request.resourceId!),
      "discover.unfollow": (request) => this.unfollow(request.actorId, request.resourceId!),
      "discover.article": (request) => this.article(request.actorId, request.resourceId!),
      "digest.list": (request) => this.digest(request.actorId, request.query),
    };
  }

  async purgeExpiredArticles() {
    await this.request("content_articles", { method: "DELETE", query: { expires_at: `lte.${this.now().toISOString()}` } });
  }

  async ingestDueSources(signal: AbortSignal) {
    await this.purgeExpiredArticles();
    const sources = await this.select("content_sources", {
      select: sourceColumns, provider_id: "eq.rss", enabled: "eq.true", license_review_status: "eq.approved",
      or: `(next_fetch_at.is.null,next_fetch_at.lte.${this.now().toISOString()})`, order: "next_fetch_at.asc.nullsfirst", limit: "20",
    });
    const parsed = z.array(sourceRow).safeParse(sources);
    if (!parsed.success) throw new Error("DISCOVER_SOURCE_REGISTRY_INVALID");
    let ingested = 0;
    for (const source of parsed.data) {
      signal.throwIfAborted();
      if (!approved(source, this.now().valueOf())) continue;
      const host = feedHost(source.feed_url);
      const transport = new ProviderHttpClient({ providerId: `rss-${source.id}`, allowedHosts: [host], timeoutMs: 8_000,
        maxRetries: 1, minimumIntervalMs: 1_000, cacheTtlMs: 0, maximumResponseBytes: 1_000_000, fetcher: this.fetcher });
      const response = await transport.request(source.feed_url, { headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" }, signal }, "feed");
      const xml = await response.text();
      if (xml.length > 1_000_000 || !/<(?:rss|feed|rdf:RDF)\b/i.test(xml)) throw new Error("RSS_FEED_INVALID");
      const retrievedAt = this.now().toISOString();
      for (const item of feedItems(xml).slice(0, 100)) {
        signal.throwIfAborted();
        const published = item.publishedAt ? parseSourceDate(item.publishedAt) : null;
        const excerpt = source.excerpt_storage_allowed && source.excerpt_display_allowed && source.max_excerpt_chars > 0 ? item.excerpt?.slice(0, source.max_excerpt_chars) ?? null : null;
        const canonical = finalizeCanonicalRecord({
          providerRecordId: item.id, sourceUrl: source.website_url, canonicalUrl: item.url, doi: null, externalId: item.id,
          title: item.title, authors: [], publisher: source.name, language: null, contentType: "news_article", abstract: null,
          snippet: excerpt, fullTextStatus: "link_only", fullTextUrl: item.url, licenseId: source.license_id,
          licenseUrl: source.license_url, licenseReviewStatus: "approved",
          licensePermissions: { store: source.excerpt_storage_allowed, display: source.excerpt_display_allowed, summarize: false }, attribution: source.attribution,
          eventDate: published, originalPublicationDate: published, lastUpdatedDate: null, sourceConfidence: null,
          provenance: { retrievalMethod: "rss", sourceFields: ["title", "link", "guid", "description", "pubDate"], confidenceBasis: "Publisher-provided RSS/Atom metadata." },
          sourceVersion: null,
        }, { providerId: "rss", retrievedAt, ingestedAt: retrievedAt });
        await this.upsertArticle(source, canonical, excerpt, retrievedAt, item.categories);
        ingested += 1;
      }
      await this.request("content_sources", { method: "PATCH", query: { id: `eq.${source.id}` }, body: {
        last_retrieved_at: retrievedAt, next_fetch_at: new Date(Date.parse(retrievedAt) + 15 * 60_000).toISOString(),
      } });
    }
    return ingested;
  }

  private async listStories(actorId: string, query: Record<string, string>) {
    const offset = cursorOffset(query.cursor);
    const filters = await this.articleFilters(query);
    const articles = await this.articles(filters, offset, 21, query.sort === "relevance");
    const page = articles.slice(0, 20);
    const [sources, topics, follows] = await Promise.all([this.sourcesById(page.map((row) => row.source_id)), this.articleTopics(page.map((row) => row.id)), this.followedTopicIds(actorId)]);
    return { body: { data: page.flatMap((row) => {
      const source = sources.get(row.source_id);
      if (!source || !approved(source, this.now().valueOf())) return [];
      const topic = (topics.get(row.id) ?? []).find((item) => follows.has(item.id)) ?? topics.get(row.id)?.[0] ?? null;
      return [{ ...story(row, source, topic), savedItemId: null }];
    }), page: { nextCursor: pagedCursor(offset, articles.length, 20) }, meta: { relevanceControl: null } } };
  }

  private async listSources(actorId: string, query: Record<string, string>) {
    const rows = await this.select("content_sources", { select: sourceColumns, enabled: "eq.true", license_review_status: "eq.approved", order: "name.asc,id.asc", limit: "500" });
    const parsed = z.array(sourceRow).safeParse(rows);
    if (!parsed.success) throw new Error("DISCOVER_SOURCE_REGISTRY_INVALID");
    const needle = query.q?.trim().toLocaleLowerCase();
    const type = query.type?.trim().toLocaleLowerCase();
    const filtered = parsed.data.filter((row) => approved(row, this.now().valueOf())
      && (!needle || `${row.name} ${new URL(row.website_url).hostname} ${row.description ?? ""}`.toLocaleLowerCase().includes(needle))
      && (!type || row.source_type.toLocaleLowerCase() === type));
    const offset = cursorOffset(query.cursor);
    const selected = filtered.slice(offset, offset + 21);
    const recent = selected.length ? await this.articles({ source_id: `in.(${selected.map((row) => row.id).join(",")})` }, 0, 20, false) : [];
    const articlesBySource = new Map<string, Article[]>();
    for (const article of recent) articlesBySource.set(article.source_id, [...(articlesBySource.get(article.source_id) ?? []), article]);
    const sources = new Map(selected.map((row) => [row.id, row]));
    const topicMap = await this.articleTopics(recent.map((row) => row.id));
    return { body: { data: selected.slice(0, 20).map((row) => ({
      id: row.id, name: row.name, type: row.source_type, domain: new URL(row.website_url).hostname,
      identifyingInformation: row.description, homepageUrl: row.website_url,
      reliability: { label: null, value: null, methodology: null, assessedAt: null },
      recentContent: (articlesBySource.get(row.id) ?? []).map((article) => story(article, sources.get(article.source_id)!, topicMap.get(article.id)?.[0] ?? null)),
    })), page: { nextCursor: pagedCursor(offset, selected.length, 20) } } };
  }

  private async topic(actorId: string, topicId: string, query: Record<string, string>) {
    const topics = await this.select("content_topics", { select: "id,slug,name,description", id: `eq.${topicId}`, limit: "1" });
    const parsed = z.array(topicRow).safeParse(topics);
    const topic = parsed.success ? parsed.data[0] : undefined;
    if (!topic) return { status: 404, body: { error: { code: "TOPIC_NOT_FOUND" } } };
    const offset = cursorOffset(query.cursor);
    const links = await this.select("content_article_topics", { select: "article_id", topic_id: `eq.${topic.id}`, order: "article_id.asc", limit: "10000" });
    const ids = z.array(z.object({ article_id: uuid }).strict()).parse(links).map(({ article_id }) => article_id);
    const filters = { ...(ids.length ? { id: `in.(${ids.join(",")})` } : { id: "eq.00000000-0000-0000-0000-000000000000" }), ...(await this.articleFilters(query)) };
    const articles = await this.articles(filters, offset, 21, query.sort === "relevance");
    const page = articles.slice(0, 20);
    const sources = await this.sourcesById(page.map((row) => row.source_id));
    const follows = await this.followedTopicIds(actorId);
    const related = await this.select("content_article_topics", { select: "topic_id", article_id: page.length ? `in.(${page.map(({ id }) => id).join(",")})` : "eq.00000000-0000-0000-0000-000000000000", topic_id: `neq.${topic.id}`, limit: "500" });
    const relatedIds = [...new Set(z.array(z.object({ topic_id: uuid }).strict()).parse(related).map(({ topic_id }) => topic_id))];
    const relatedRows = relatedIds.length ? await this.select("content_topics", { select: "id,slug,name,description", id: `in.(${relatedIds.join(",")})`, order: "name.asc", limit: "20" }) : [];
    const relatedTopics = z.array(topicRow).parse(relatedRows).map(({ id, name, description }) => ({ id, name, description }));
    return { body: { data: { topic: { id: topic.id, name: topic.name, description: topic.description, followed: follows.has(topic.id), monitoring: null },
      stories: page.flatMap((article) => { const source = sources.get(article.source_id); return source && approved(source, this.now().valueOf()) ? [story(article, source, { id: topic.id, name: topic.name })] : []; }),
      relatedTopics }, page: { nextCursor: pagedCursor(offset, articles.length, 20) } } };
  }

  private async follow(actorId: string, topicId: string) {
    const workspaceId = await this.workspaceId(actorId);
    const topicRows = await this.select("content_topics", { select: "id", id: `eq.${topicId}`, limit: "1" });
    if (!z.array(z.object({ id: uuid }).strict()).safeParse(topicRows).success || !(topicRows as Array<{ id: string }>)[0]) {
      return { status: 404, body: { error: { code: "TOPIC_NOT_FOUND" } } };
    }
    await this.request("content_topic_follows", { method: "POST", query: { on_conflict: "owner_id,workspace_id,topic_id" },
      headers: { prefer: "resolution=ignore-duplicates,return=minimal" }, body: { owner_id: actorId, workspace_id: workspaceId, topic_id: topicId } });
    const links = await this.select("content_article_topics", { select: "article_id", topic_id: `eq.${topicId}`, limit: "1000" });
    const articleIds = z.array(z.object({ article_id: uuid }).strict()).parse(links).map(({ article_id }) => article_id);
    if (articleIds.length) {
      const articles = await this.articles({ id: `in.(${articleIds.join(",")})`, expires_at: `gt.${this.now().toISOString()}` }, 0, 1000, false);
      const sourceMap = await this.sourcesById(articles.map(({ source_id }) => source_id));
      const digestRows = articles.flatMap((article) => {
        const source = sourceMap.get(article.source_id);
        if (!source || !approved(source, this.now().valueOf())) return [];
        return [{ owner_id: actorId, workspace_id: workspaceId, article_id: article.id,
          summary_text: source.excerpt_storage_allowed && source.excerpt_display_allowed ? article.excerpt : null,
          summary_origin: "source_provided", expires_at: article.expires_at }];
      });
      if (digestRows.length) await this.request("content_digest_entries", { method: "POST", query: { on_conflict: "owner_id,workspace_id,article_id" },
        headers: { prefer: "resolution=ignore-duplicates,return=minimal" }, body: digestRows });
    }
    return { status: 201, body: { data: { topicId, followed: true } } };
  }

  private async unfollow(actorId: string, topicId: string) {
    const workspaceId = await this.workspaceId(actorId);
    await this.request("content_topic_follows", { method: "DELETE", query: { owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, topic_id: `eq.${topicId}` } });
    const following = await this.followedTopicIds(actorId);
    const links = following.size ? await this.select("content_article_topics", {
      select: "article_id", topic_id: `in.(${[...following].join(",")})`, limit: "10000",
    }) : [];
    const retainedArticleIds = new Set(z.array(z.object({ article_id: uuid }).strict()).parse(links).map(({ article_id }) => article_id));
    const entries = await this.select("content_digest_entries", {
      select: "article_id", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, limit: "1000",
    });
    const articleIds = z.array(z.object({ article_id: uuid }).strict()).parse(entries).map(({ article_id }) => article_id)
      .filter((id) => !retainedArticleIds.has(id));
    if (articleIds.length) await this.request("content_digest_entries", {
      method: "DELETE", query: { owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, article_id: `in.(${articleIds.join(",")})` },
    });
    return { status: 204, body: null };
  }

  private async article(actorId: string, articleId: string) {
    const rows = await this.articles({ id: `eq.${articleId}` }, 0, 1, false);
    const article = rows[0];
    if (!article) return { status: 404, body: { error: { code: "ARTICLE_NOT_FOUND" } } };
    const source = (await this.sourcesById([article.source_id])).get(article.source_id);
    if (!source || !approved(source, this.now().valueOf()) || Date.parse(article.expires_at) <= this.now().valueOf()) return { status: 404, body: { error: { code: "ARTICLE_NOT_FOUND" } } };
    const topics = (await this.articleTopics([article.id])).get(article.id) ?? [];
    return { body: { data: { article: { id: article.id, title: article.title, author: article.canonical_record.authors.join(", ") || null,
      publisher: source.name, sourceUrl: source.website_url, articleUrl: article.canonical_url, publishedAt: article.published_at,
      retrievedAt: article.retrieved_at, content: source.excerpt_storage_allowed && source.excerpt_display_allowed && article.excerpt ? { kind: "permitted_excerpt", text: article.excerpt } : null },
      summaries: [], keyPoints: null, explanation: null, savedItemId: null,
      relatedStories: [], audioUrl: null, sourceAttribution: source.attribution, topics: topics.map(({ id, name }) => ({ id, name })) } } };
  }

  private async digest(actorId: string, query: Record<string, string>) {
    const offset = cursorOffset(query.cursor);
    const workspaceId = await this.workspaceId(actorId);
    const follows = await this.followedTopicIds(actorId);
    const entries = await this.select("content_digest_entries", { select: "article_id,summary_text,summary_origin,created_at", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`,
      order: "created_at.desc,article_id.desc", limit: "1000" });
    const parsedEntries = z.array(z.object({ article_id: uuid, summary_text: z.string().nullable(), summary_origin: z.literal("source_provided"), created_at: z.string() }).strict()).parse(entries);
    const followedLinks = follows.size && parsedEntries.length ? await this.select("content_article_topics", {
      select: "article_id", topic_id: `in.(${[...follows].join(",")})`, article_id: `in.(${parsedEntries.map(({ article_id }) => article_id).join(",")})`, limit: "10000",
    }) : [];
    const visibleIds = [...new Set(z.array(z.object({ article_id: uuid }).strict()).parse(followedLinks).map(({ article_id }) => article_id))];
    const queryFilters = await this.articleFilters(query);
    if (queryFilters.id) {
      const selected = parseGeneratedIdFilter(queryFilters.id);
      queryFilters.id = `in.(${visibleIds.filter((id) => selected.has(id)).join(",") || "00000000-0000-0000-0000-000000000000"})`;
    } else {
      queryFilters.id = `in.(${visibleIds.join(",") || "00000000-0000-0000-0000-000000000000"})`;
    }
    const filters = queryFilters;
    const articles = await this.articles(filters, offset, 21, false);
    const page = articles.slice(0, 20);
    const sources = await this.sourcesById(page.map(({ source_id }) => source_id));
    const summaryByArticle = new Map(parsedEntries.map(({ article_id, summary_text }) => [article_id, summary_text]));
    const topics = await this.articleTopics(page.map(({ id }) => id));
    const valid = page.flatMap((article) => {
      const source = sources.get(article.source_id);
      if (!source || !approved(source, this.now().valueOf()) || Date.parse(article.expires_at) <= this.now().valueOf()) return [];
      const topic = (topics.get(article.id) ?? []).find(({ id }) => follows.has(id)) ?? topics.get(article.id)?.[0] ?? null;
      const summary = source.excerpt_storage_allowed && source.excerpt_display_allowed ? summaryByArticle.get(article.id) : null;
      return [{ story: story(article, source, topic), summary: summary ? { text: summary, origin: "source_provided" as const, generatedAt: article.retrieved_at } : null, keyPoints: null, audioUrl: null }];
    });
    const groupBy = query.groupBy;
    const grouped = new Map<string, typeof valid>();
    if (groupBy === "day" || groupBy === "week") {
      for (const entry of valid) {
        const rawDate = entry.story.publishedAt ?? entry.story.retrievedAt;
        const date = rawDate ? new Date(rawDate) : null;
        if (!date || !Number.isFinite(date.valueOf())) continue;
        if (groupBy === "week") date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
        const label = date.toISOString().slice(0, 10);
        grouped.set(label, [...(grouped.get(label) ?? []), entry]);
      }
    }
    const data = groupBy && groupBy !== "none"
      ? { groups: [...grouped].map(([label, entries]) => ({ id: label, label, entries })) }
      : { entries: valid };
    return { body: { data, page: { nextCursor: pagedCursor(offset, articles.length, 20) } } };
  }

  private async articleFilters(query: Record<string, string>) {
    const filters: Record<string, string> = { expires_at: `gt.${this.now().toISOString()}` };
    if (query.q) filters.title = `ilike.*${query.q.replace(/[\\%_*(),]/g, " ")}*`;
    if (query.source) {
      const sourceRows = await this.select("content_sources", { select: "id", enabled: "eq.true", license_review_status: "eq.approved", limit: "500" });
      const ids = z.array(z.object({ id: uuid }).strict()).parse(sourceRows).map(({ id }) => id);
      const all = await this.sourcesById(ids);
      const matched = [...all.values()].filter((source) => source.id === query.source || source.name.toLocaleLowerCase() === query.source!.toLocaleLowerCase()).map(({ id }) => id);
      filters.source_id = matched.length ? `in.(${matched.join(",")})` : "eq.00000000-0000-0000-0000-000000000000";
    }
    if (query.from) filters.published_at = `gte.${query.from}T00:00:00.000Z`;
    if (query.to) filters.and = `(published_at.lte.${query.to}T23:59:59.999Z)`;
    if (query.topic) {
      const topicRows = await this.select("content_topics", uuid.safeParse(query.topic).success
        ? { select: "id", id: `eq.${query.topic}`, limit: "1" }
        : { select: "id", name: `ilike.${query.topic.replace(/[\\%_*(),]/g, " ")}`, limit: "1" });
      const topic = z.array(z.object({ id: uuid }).passthrough()).safeParse(topicRows).success ? (topicRows as Array<{ id: string }>)[0] : undefined;
      const links = topic ? await this.select("content_article_topics", { select: "article_id", topic_id: `eq.${topic.id}`, limit: "10000" }) : [];
      const ids = z.array(z.object({ article_id: uuid }).strict()).parse(links).map(({ article_id }) => article_id);
      filters.id = ids.length ? `in.(${ids.join(",")})` : "eq.00000000-0000-0000-0000-000000000000";
    }
    return filters;
  }

  private async articles(filters: Record<string, string>, offset: number, limit: number, relevance: boolean) {
    const order = relevance ? "published_at.desc.nullslast,retrieved_at.desc,id.desc" : "retrieved_at.desc,id.desc";
    const rows = await this.select("content_articles", { select: articleColumns, ...filters, order, limit: String(limit), offset: String(offset) });
    const parsed = z.array(articleRow).safeParse(rows);
    if (!parsed.success) throw new Error("DISCOVER_ARTICLE_RESPONSE_INVALID");
    return parsed.data;
  }

  private async sourcesById(ids: string[]) {
    if (!ids.length) return new Map<string, Source>();
    const rows = await this.select("content_sources", { select: sourceColumns, id: `in.(${[...new Set(ids)].join(",")})`, limit: String(Math.min(ids.length, 500)) });
    const parsed = z.array(sourceRow).safeParse(rows);
    if (!parsed.success) throw new Error("DISCOVER_SOURCE_RESPONSE_INVALID");
    return new Map(parsed.data.map((source) => [source.id, source]));
  }

  private async articleTopics(articleIds: string[]) {
    if (!articleIds.length) return new Map<string, Array<{ id: string; name: string }>>();
    const rows = await this.select("content_article_topics", { select: "article_id,content_topics(id,name)", article_id: `in.(${[...new Set(articleIds)].join(",")})`, limit: String(Math.min(articleIds.length * 8, 1000)) });
    const parsed = z.array(z.object({ article_id: uuid, content_topics: z.object({ id: uuid, name: z.string() }).nullable() }).strict()).safeParse(rows);
    if (!parsed.success) throw new Error("DISCOVER_TOPIC_RESPONSE_INVALID");
    const result = new Map<string, Array<{ id: string; name: string }>>();
    for (const item of parsed.data) if (item.content_topics) result.set(item.article_id, [...(result.get(item.article_id) ?? []), item.content_topics]);
    return result;
  }

  private async followedTopicIds(actorId: string) {
    const workspaceId = await this.workspaceId(actorId);
    const rows = await this.select("content_topic_follows", { select: "topic_id", owner_id: `eq.${actorId}`, workspace_id: `eq.${workspaceId}`, limit: "500" });
    return new Set(z.array(z.object({ topic_id: uuid }).strict()).parse(rows).map(({ topic_id }) => topic_id));
  }

  private async workspaceId(actorId: string) {
    if (!uuid.safeParse(actorId).success) throw new Error("CONTENT_ACTOR_INVALID");
    const rows = await this.select("personal_workspaces", { select: "id", owner_id: `eq.${actorId}`, limit: "1" });
    const result = z.array(z.object({ id: uuid }).strict()).safeParse(rows);
    if (!result.success || !result.data[0]) throw new Error("CONTENT_WORKSPACE_UNAVAILABLE");
    return result.data[0].id;
  }

  private async upsertArticle(source: Source, record: CanonicalContentRecord, excerpt: string | null, retrievedAt: string, categories: string[]) {
    const articleId = stableUuid(`${source.id}\n${record.canonicalUrl ?? record.providerRecordId}`);
    const expiresAt = new Date(Date.parse(retrievedAt) + source.retention_days * 24 * 60 * 60_000).toISOString();
    await this.request("content_articles", { method: "POST", query: { on_conflict: "id" }, headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: {
      id: articleId, source_id: source.id, provider_record_id: record.providerRecordId, canonical_url: record.canonicalUrl,
      title: record.title, excerpt, published_at: record.originalPublicationDate?.value ?? null, retrieved_at: retrievedAt,
      expires_at: expiresAt, canonical_record: record,
    } });
    for (const name of categories) {
      const slug = name.toLocaleLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
      if (!slug) continue;
      const topicId = stableUuid(`publisher-category:${slug}`);
      await this.request("content_topics", { method: "POST", query: { on_conflict: "id" }, headers: { prefer: "resolution=ignore-duplicates,return=minimal" }, body: { id: topicId, slug, name: name.slice(0, 100), description: null } });
      await this.request("content_article_topics", { method: "POST", query: { on_conflict: "article_id,topic_id" }, headers: { prefer: "resolution=ignore-duplicates,return=minimal" }, body: { article_id: articleId, topic_id: topicId } });
    }
    await this.request("content_digest_entries", { method: "POST", query: { on_conflict: "owner_id,workspace_id,article_id" }, headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
      body: await this.digestRowsForArticle(articleId, source, excerpt, expiresAt) });
  }

  private async digestRowsForArticle(articleId: string, source: Source, excerpt: string | null, expiresAt: string) {
    const topics = await this.select("content_article_topics", { select: "topic_id", article_id: `eq.${articleId}`, limit: "100" });
    const topicIds = z.array(z.object({ topic_id: uuid }).strict()).parse(topics).map(({ topic_id }) => topic_id);
    if (!topicIds.length) return [];
    const follows = await this.select("content_topic_follows", { select: "owner_id,workspace_id,topic_id", topic_id: `in.(${topicIds.join(",")})`, limit: "1000" });
    const parsed = z.array(z.object({ owner_id: uuid, workspace_id: uuid, topic_id: uuid }).strict()).safeParse(follows);
    if (!parsed.success) throw new Error("DISCOVER_FOLLOW_RESPONSE_INVALID");
    return parsed.data.map((follow) => ({ owner_id: follow.owner_id, workspace_id: follow.workspace_id, article_id: articleId,
      summary_text: excerpt && source.excerpt_storage_allowed && source.excerpt_display_allowed ? excerpt : null, summary_origin: "source_provided", expires_at: expiresAt }));
  }

  private async select(table: string, query: Record<string, string>) {
    const response = await this.request(table, { method: "GET", query });
    if (!response.ok) throw new Error("DISCOVER_DATABASE_READ_FAILED");
    return response.json() as Promise<unknown>;
  }

  private async request(table: string, options: { method: "GET" | "POST" | "PATCH" | "DELETE"; query: Record<string, string | undefined>; headers?: Record<string, string>; body?: unknown }) {
    const url = new URL(`/rest/v1/${table}`, this.config.SUPABASE_URL);
    for (const [key, value] of Object.entries(options.query)) if (value !== undefined) url.searchParams.set(key, value);
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    const response = await this.fetcher(url, { method: options.method, headers: { apikey: key, authorization: `Bearer ${key}`, accept: "application/json",
      ...(options.body === undefined ? {} : { "content-type": "application/json" }), ...options.headers },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS) });
    if (!response.ok) throw new Error("DISCOVER_DATABASE_WRITE_FAILED");
    return response;
  }
}

export function createDiscoverIngestionWorker(service: SupabaseDiscoverContentService, ingestionEnabled: boolean, intervalMs = 60_000) {
  let stopping = false;
  let task: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wake: (() => void) | null = null;
  const controller = new AbortController();
  const pause = () => new Promise<void>((resolve) => {
    wake = resolve;
    timer = setTimeout(() => {
      timer = null;
      wake = null;
      resolve();
    }, intervalMs);
  });
  return {
    start() {
      if (task) return task;
      stopping = false;
      task = (async () => {
        while (!stopping) {
          try {
            if (ingestionEnabled) await service.ingestDueSources(controller.signal);
            else await service.purgeExpiredArticles();
          } catch { /* the next scheduled pass retries the due source */ }
          if (!stopping) await pause();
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
