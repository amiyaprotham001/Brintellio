import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../../src/config.js";
import { SupabaseDiscoverContentService } from "../../src/discover-content.js";

const actorId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const sourceId = "30000000-0000-4000-8000-000000000003";
const topicId = "40000000-0000-4000-8000-000000000004";
const articleId = "50000000-0000-4000-8000-000000000005";
const config = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "server-role-key", SUPABASE_REST_TIMEOUT_MS: 5_000 } as unknown as AppConfig;
const source = {
  id: sourceId, provider_id: "rss", name: "Approved Publisher", source_type: "publisher", description: "Publisher source",
  website_url: "https://publisher.example", feed_url: "https://publisher.example/feed.xml", license_review_status: "approved",
  license_id: "terms-v1", license_url: null, attribution: "Publisher-provided attribution", excerpt_storage_allowed: true,
  excerpt_display_allowed: true, max_excerpt_chars: 60, retention_days: 30, rights_verified_at: "2026-12-25T12:00:00.000Z",
  enabled: true, next_fetch_at: null, last_retrieved_at: null,
};
const canonical = {
  providerId: "rss", providerRecordId: "entry-1", sourceUrl: source.website_url, canonicalUrl: "https://publisher.example/story",
  doi: null, externalId: "entry-1", title: "Budget and transit", authors: [], publisher: source.name, language: null,
  contentType: "news_article", abstract: null, snippet: "Publisher provided a short excerpt.", fullTextStatus: "link_only",
  fullTextUrl: "https://publisher.example/story", licenseId: "terms-v1", licenseUrl: null, licenseReviewStatus: "approved",
  licensePermissions: { store: true, display: true, summarize: false }, attribution: source.attribution,
  eventDate: { precision: "instant", value: "2026-12-25T11:00:00.000Z" },
  originalPublicationDate: { precision: "instant", value: "2026-12-25T11:00:00.000Z" }, lastUpdatedDate: null,
  ingestedAt: "2026-12-25T12:00:00.000Z", retrievedAt: "2026-12-25T12:00:00.000Z", sourceConfidence: null,
  provenance: { retrievalMethod: "rss", sourceFields: ["title", "link", "guid", "description", "pubDate"], confidenceBasis: "Publisher-provided RSS/Atom metadata." },
  sourceVersion: null, contentHash: "a".repeat(64),
};
const article = {
  id: articleId, source_id: sourceId, provider_record_id: "entry-1", canonical_url: "https://publisher.example/story",
  title: "Budget and transit", excerpt: "Publisher provided a short excerpt.", published_at: "2026-12-25T11:00:00.000Z",
  retrieved_at: "2026-12-25T12:00:00.000Z", expires_at: "2027-01-24T12:00:00.000Z", canonical_record: canonical,
};

function responseFor(method: string, path: string, body?: unknown, search?: URLSearchParams) {
  if (method === "GET" && path.endsWith("/content_sources")) return Response.json([source]);
  if (method === "GET" && path.endsWith("/content_articles")) return Response.json([article]);
  if (method === "GET" && path.endsWith("/content_topics")) return Response.json([{ id: topicId, slug: "economy", name: "Economy", description: null }]);
  if (method === "GET" && path.endsWith("/content_article_topics")) {
    if (search?.get("select") === "article_id,content_topics(id,name)") return Response.json([{ article_id: articleId, content_topics: { id: topicId, name: "Economy" } }]);
    if (search?.get("select") === "article_id") return Response.json([{ article_id: articleId }]);
    return Response.json([{ topic_id: topicId }]);
  }
  if (method === "GET" && path.endsWith("/content_topic_follows")) return search?.get("select") === "topic_id"
    ? Response.json([{ topic_id: topicId }])
    : Response.json([{ owner_id: actorId, workspace_id: workspaceId, topic_id: topicId }]);
  if (method === "GET" && path.endsWith("/personal_workspaces")) return Response.json([{ id: workspaceId }]);
  if (method === "GET" && path.endsWith("/content_digest_entries")) return Response.json([{ article_id: articleId, summary_text: "Publisher provided a short excerpt.", summary_origin: "source_provided", created_at: "2026-12-25T12:00:00.000Z" }]);
  if (method === "POST" && path.endsWith("/content_digest_entries")) {
    expect(body).toEqual([expect.objectContaining({ owner_id: actorId, workspace_id: workspaceId, summary_origin: "source_provided" })]);
    return new Response(null, { status: 204 });
  }
  return new Response(null, { status: 204 });
}

describe("Supabase Discover content pipeline", () => {
  it("ingests only approved RSS metadata with canonical provenance and excerpt rights", async () => {
    const requests: Array<{ method: string; path: string; body: unknown }> = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      requests.push({ method, path: url.pathname, body });
      if (url.pathname === "/feed.xml") return new Response(`<rss><channel><item><guid>entry-1</guid><title>Budget &amp; transit</title><link>https://publisher.example/story</link><description>Publisher provided a short excerpt.</description><pubDate>Fri, 25 Dec 2026 11:00:00 GMT</pubDate><category>Economy</category></item></channel></rss>`, { headers: { "content-type": "application/rss+xml" } });
      return responseFor(method, url.pathname, body, url.searchParams);
    });
    const service = new SupabaseDiscoverContentService(config, fetcher, () => new Date("2026-12-25T12:00:00.000Z"));
    expect(await service.ingestDueSources(new AbortController().signal)).toBe(1);

    const insertedArticle = requests.find(({ method, path }) => method === "POST" && path.endsWith("/content_articles"));
    expect(insertedArticle?.body).toMatchObject({
      title: "Budget & transit", excerpt: "Publisher provided a short excerpt.", source_id: sourceId,
      canonical_record: { providerId: "rss", provenance: { retrievalMethod: "rss" }, licensePermissions: { store: true, display: true } },
    });
    expect(requests.some(({ method, path }) => method === "POST" && path.endsWith("/content_article_topics"))).toBe(true);
    expect(requests.some(({ method, path, body }) => method === "PATCH" && path.endsWith("/content_sources")
      && (body as Record<string, unknown>).last_retrieved_at === "2026-12-25T12:00:00.000Z")).toBe(true);
    expect(fetcher.mock.calls.find(([url]) => String(url).endsWith("/feed.xml"))?.[1]).toMatchObject({ redirect: "manual" });
  });

  it("does not fetch stale rights and excludes unapproved content from the owner feed", async () => {
    const staleSource = { ...source, rights_verified_at: "2026-08-01T00:00:00.000Z" };
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/content_sources")) return Response.json([staleSource]);
      return responseFor(init?.method ?? "GET", url.pathname, undefined, url.searchParams);
    });
    const service = new SupabaseDiscoverContentService(config, fetcher, () => new Date("2026-12-25T12:00:00.000Z"));
    expect(await service.ingestDueSources(new AbortController().signal)).toBe(0);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("publisher.example/feed.xml"))).toBe(false);
    const feed = await service.adapters()["discover.list"]!({
      operation: "discover.list", actorId, accessToken: "user-token", query: {}, idempotencyKey: "", signal: new AbortController().signal,
    }) as { body: { data: unknown[] } };
    expect(feed.body.data).toEqual([]);
  });

  it("retains no publisher excerpt when source rights only permit metadata", async () => {
    const metadataOnly = { ...source, excerpt_storage_allowed: false, excerpt_display_allowed: false, max_excerpt_chars: 0 };
    const requests: Array<{ method: string; path: string; body: unknown }> = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      requests.push({ method, path: url.pathname, body });
      if (url.pathname === "/feed.xml") return new Response(`<rss><channel><item><guid>entry-1</guid><title>Budget and transit</title><link>https://publisher.example/story</link><description>Do not store this excerpt.</description></item></channel></rss>`);
      const result = responseFor(method, url.pathname, body, url.searchParams);
      return resultForSourceRegistry(url.pathname, result, metadataOnly);
    });
    const service = new SupabaseDiscoverContentService(config, fetcher, () => new Date("2026-12-25T12:00:00.000Z"));
    await service.ingestDueSources(new AbortController().signal);
    const inserted = requests.find(({ method, path }) => method === "POST" && path.endsWith("/content_articles"))?.body as Record<string, unknown>;
    expect(inserted).toMatchObject({ excerpt: null, canonical_record: { snippet: null, licensePermissions: { store: false, display: false } } });
  });

  it("persists and returns followed-topic digests with source-provided summaries", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      return responseFor(init?.method ?? "GET", url.pathname, init?.body ? JSON.parse(String(init.body)) : undefined, url.searchParams);
    });
    const service = new SupabaseDiscoverContentService(config, fetcher, () => new Date("2026-12-25T12:00:00.000Z"));
    const reply = await service.adapters()["digest.list"]!({
      operation: "digest.list", actorId, accessToken: "user-token", query: { groupBy: "day" }, idempotencyKey: "", signal: new AbortController().signal,
    }) as { body: { data: { groups: Array<{ entries: Array<{ summary: { text: string; origin: string } | null }> }> } } };
    expect(reply.body.data.groups).toHaveLength(1);
    expect(reply.body.data.groups[0]?.entries[0]?.summary).toEqual({ text: "Publisher provided a short excerpt.", origin: "source_provided", generatedAt: article.retrieved_at });
    const ungrouped = await service.adapters()["digest.list"]!({
      operation: "digest.list", actorId, accessToken: "user-token", query: {}, idempotencyKey: "", signal: new AbortController().signal,
    }) as { body: { data: { entries: unknown[] } } };
    expect(ungrouped.body.data.entries).toHaveLength(1);
  });
});

function resultForSourceRegistry(path: string, fallback: Response, row: typeof source) {
  return path.endsWith("/content_sources") ? Response.json([row]) : fallback;
}
