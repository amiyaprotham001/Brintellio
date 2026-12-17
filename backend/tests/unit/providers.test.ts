import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  canonicalContentSchema,
  finalizeCanonicalRecord,
  mayUseFullText,
  normalizeLanguageCode,
  normalizeDoi,
  parseSourceDate,
} from "../../src/providers/canonical.js";
import { compareRecords, identityKeys } from "../../src/providers/deduplication.js";
import { ProviderError } from "../../src/providers/provider-errors.js";
import { ProviderRegistry } from "../../src/providers/registry.js";
import { createAdapterRuntime } from "../../src/providers/runtime.js";
import { ProviderHttpClient } from "../../src/providers/transport.js";
import type { ProviderAdapter, ProviderRegistration, ProviderVerification } from "../../src/providers/provider-types.js";

const providerId = "test-provider";
const checkedAt = "2026-12-15T12:00:00.000Z";

const verification: ProviderVerification = {
  provider_id: providerId,
  website: "UNVERIFIED",
  documentation_url: "UNVERIFIED",
  endpoint: "UNVERIFIED",
  authentication: "UNVERIFIED",
  request_schema: "UNVERIFIED",
  response_schema: "UNVERIFIED",
  pagination: "UNVERIFIED",
  rate_limits: "UNVERIFIED",
  free_quota: "UNVERIFIED",
  commercial_use: "UNVERIFIED",
  content_license: "UNVERIFIED",
  attribution: "UNVERIFIED",
  full_text_availability: "UNVERIFIED",
  retention_rights: "UNVERIFIED",
  operational_status: "UNVERIFIED",
  last_verified_at: "UNVERIFIED",
  verification_method: "UNVERIFIED",
  quota_checked_at: "UNVERIFIED",
  license_review_status: "UNVERIFIED",
  production_eligibility: "disabled",
};

const rawRecordSchema = z.object({
  id: z.string(),
  title: z.string(),
  abstract: z.string().nullable(),
  doi: z.string().nullable(),
  url: z.string().nullable(),
  language: z.string().nullable(),
  published: z.string().nullable(),
  updated: z.string().nullable(),
  version: z.string().nullable(),
}).strict();

type RawRecord = z.infer<typeof rawRecordSchema>;
const querySchema = z.object({ query: z.string().trim().min(1).max(200), cursor: z.string().max(200).nullable().optional() }).strict();
type SearchQuery = { query: string; cursor?: string | null | undefined };

function raw(overrides: Partial<RawRecord> = {}): RawRecord {
  return {
    id: "record-1",
    title: "Evidence title",
    abstract: "A complete, normalized abstract.",
    doi: "https://doi.org/10.1234/ABC.1",
    url: "https://journal.example/articles/1?utm_source=feed",
    language: "Bengali",
    published: "2024-02-29",
    updated: "2025-01-01T04:00:00+04:00",
    version: "v1",
    ...overrides,
  };
}

function adapter(overrides: Partial<ProviderAdapter<SearchQuery, RawRecord>> = {}): ProviderAdapter<SearchQuery, RawRecord> {
  return {
    querySchema,
    recordIdSchema: z.string().min(1).max(512),
    rawRecordSchema,
    search: async () => ({ records: [raw()], nextCursor: null }),
    fetchById: async () => raw(),
    normalize: (source) => ({
      providerRecordId: source.id,
      sourceUrl: source.url,
      canonicalUrl: source.url,
      doi: normalizeDoi(source.doi),
      externalId: source.id,
      title: source.title,
      authors: ["Example Author"],
      publisher: "Example Journal",
      language: normalizeLanguageCode(source.language),
      contentType: "scholarly_work",
      abstract: source.abstract,
      snippet: null,
      fullTextStatus: "not_checked",
      fullTextUrl: null,
      licenseId: null,
      licenseUrl: null,
      licenseReviewStatus: "UNVERIFIED",
      licensePermissions: null,
      attribution: null,
      eventDate: null,
      originalPublicationDate: parseSourceDate(source.published),
      lastUpdatedDate: parseSourceDate(source.updated),
      sourceConfidence: null,
      provenance: { retrievalMethod: "api", sourceFields: ["id", "title", "abstract"], confidenceBasis: null },
      sourceVersion: source.version,
    }),
    healthCheck: async () => ({ healthy: true }),
    getUsage: async () => ({ requestsRemaining: 5, resetsAt: checkedAt, quotaName: "daily" }),
    ...overrides,
  };
}

function registration(adapterOverride: Partial<ProviderAdapter<SearchQuery, RawRecord>> = {}): ProviderRegistration<SearchQuery, RawRecord> {
  return {
    verification,
    enabled: true,
    cacheTtlMs: 0,
    minimumIntervalMs: 0,
    timeoutMs: 1_000,
    adapter: adapter(adapterOverride),
  };
}

function transport(fetcher: typeof fetch, overrides: Partial<ConstructorParameters<typeof ProviderHttpClient>[0]> = {}) {
  return new ProviderHttpClient({
    providerId,
    allowedHosts: ["provider.example"],
    timeoutMs: 1_000,
    maxRetries: 0,
    minimumIntervalMs: 0,
    cacheTtlMs: 0,
    maximumResponseBytes: 64 * 1024,
    fetcher,
    sleep: async () => {},
    ...overrides,
  });
}

function canonical(overrides: Partial<RawRecord> = {}) {
  const source = raw(overrides);
  return finalizeCanonicalRecord({
    providerRecordId: source.id,
    sourceUrl: source.url,
    canonicalUrl: source.url,
    doi: normalizeDoi(source.doi),
    externalId: source.id,
    title: source.title,
    authors: ["Example Author"],
    publisher: "Example Journal",
    language: normalizeLanguageCode(source.language),
    contentType: "scholarly_work",
    abstract: source.abstract,
    snippet: null,
    fullTextStatus: "unavailable",
    fullTextUrl: null,
    licenseId: null,
    licenseUrl: null,
    licenseReviewStatus: "UNVERIFIED",
    licensePermissions: null,
    attribution: null,
    eventDate: null,
    originalPublicationDate: parseSourceDate(source.published),
    lastUpdatedDate: parseSourceDate(source.updated),
    sourceConfidence: null,
    provenance: { retrievalMethod: "api", sourceFields: ["id", "title", "abstract"], confidenceBasis: null },
    sourceVersion: source.version,
  }, { providerId, retrievedAt: checkedAt, ingestedAt: checkedAt });
}

describe("provider adapters and canonical records", () => {
  it("rejects malformed provider records and missing page fields", async () => {
    const badRecordRuntime = createAdapterRuntime(registration({
      search: async () => ({ records: [{ id: "missing-title" }], nextCursor: null }),
    }), { allowedHosts: ["provider.example"] }, "test", () => new Date(checkedAt));
    await expect(badRecordRuntime.search({ query: "test" })).rejects.toMatchObject({ kind: "invalid_response" });

    const badPageRuntime = createAdapterRuntime(registration({
      search: async () => ({ records: [raw()] } as unknown as { records: unknown[]; nextCursor: string | null }),
    }), { allowedHosts: ["provider.example"] }, "test", () => new Date(checkedAt));
    await expect(badPageRuntime.search({ query: "test" })).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("normalizes provider IDs, language, dates, pagination and optional usage", async () => {
    const runtime = createAdapterRuntime(registration(), { allowedHosts: ["provider.example"] }, "test", () => new Date(checkedAt));
    const page = await runtime.search({ query: "Bangladesh research", cursor: null });

    expect(page.records).toHaveLength(1);
    expect(page.records[0]).toMatchObject({
      providerId,
      providerRecordId: "record-1",
      sourceUrl: "https://journal.example/articles/1?utm_source=feed",
      language: "bn",
      originalPublicationDate: { precision: "date", value: "2024-02-29" },
      lastUpdatedDate: { precision: "instant", value: "2025-01-01T00:00:00.000Z" },
      retrievedAt: checkedAt,
      ingestedAt: checkedAt,
    });
    expect(page.nextCursor).toBeNull();
    expect(await runtime.getUsage()).toMatchObject({ requestsRemaining: 5, quotaName: "daily" });

    const noUsageRegistration = registration();
    delete noUsageRegistration.adapter.getUsage;
    const withoutUsage = createAdapterRuntime(noUsageRegistration, { allowedHosts: ["provider.example"] }, "test");
    await expect(withoutUsage.getUsage()).resolves.toBeNull();
  });

  it("does not run providers whose production verification or license gates are incomplete", async () => {
    const health = vi.fn(async () => ({ healthy: true }));
    const runtime = createAdapterRuntime(registration({ healthCheck: health }), { allowedHosts: ["provider.example"] }, "production");
    await expect(runtime.healthCheck()).rejects.toMatchObject({ kind: "disabled" });
    expect(health).not.toHaveBeenCalled();

    const registry = new ProviderRegistry();
    expect(registry.list()).toEqual([]);
    expect(() => registry.createRuntime("missing", { allowedHosts: ["provider.example"] }, "production")).toThrow(ProviderError);

    const configuredRegistry = new ProviderRegistry();
    configuredRegistry.register(registration());
    expect(configuredRegistry.createRuntime(providerId, { allowedHosts: ["provider.example"] }, "test"))
      .toBe(configuredRegistry.createRuntime(providerId, { allowedHosts: ["provider.example"] }, "test"));
    const production = configuredRegistry.createRuntime(providerId, { allowedHosts: ["provider.example"] }, "production");
    await expect(production.healthCheck()).rejects.toMatchObject({ kind: "disabled" });
    expect(() => configuredRegistry.register(registration())).toThrow("duplicated");
  });

  it("deduplicates by DOI, canonical URL and exact content hash, not title similarity", () => {
    const first = canonical();
    const doiDuplicate = canonical({ id: "other-id", url: "https://other.example/work", doi: "10.1234/abc.1" });
    expect(identityKeys(first)).toContain("doi:10.1234/abc.1");
    expect(compareRecords(first, doiDuplicate)).toBe("duplicate");

    const urlDuplicate = canonical({ id: "other-id", doi: null, url: "https://journal.example/articles/1?utm_campaign=x" });
    expect(identityKeys(urlDuplicate)).toContain("url:https://journal.example/articles/1");
    expect(compareRecords(first, urlDuplicate)).toBe("duplicate");

    const sameTitleOnly = canonical({ id: "different-source-record", doi: null, url: null, abstract: null, updated: null });
    const anotherTitleOnly = canonical({ id: "another-record", doi: null, url: null, abstract: null, updated: null });
    expect(sameTitleOnly.contentHash).toBeNull();
    expect(compareRecords(sameTitleOnly, anotherTitleOnly)).toBe("new_record");
  });

  it("identifies changed source versions without replacing source identities", () => {
    const original = canonical();
    const updated = canonical({ abstract: "A changed source version with revised content.", version: "v2" });
    expect(compareRecords(original, updated)).toBe("new_version");
    expect(updated.sourceVersion).toBe("v2");
  });

  it("keeps full text unavailable and rejects content without explicit per-use permission", () => {
    const record = canonical();
    expect(mayUseFullText(record, "display")).toBe(false);

    const permitted = canonicalContentSchema.parse({
      ...record,
      fullTextStatus: "available",
      licenseId: "CC-BY-4.0",
      licenseReviewStatus: "approved",
      licensePermissions: { store: false, display: true, summarize: true },
    });
    expect(mayUseFullText(permitted, "display")).toBe(true);
    expect(mayUseFullText(permitted, "summarize")).toBe(true);
    expect(mayUseFullText(permitted, "store")).toBe(false);
    expect(mayUseFullText(canonicalContentSchema.parse({ ...permitted, licenseReviewStatus: "denied" }), "display")).toBe(false);
  });

  it("preserves date precision and rejects ambiguous timestamps", () => {
    expect(parseSourceDate("2024-02-29")).toEqual({ precision: "date", value: "2024-02-29" });
    expect(parseSourceDate("2023-02-29")).toBeNull();
    expect(parseSourceDate("2025-01-01T04:00:00")).toBeNull();
    expect(parseSourceDate("2025-01-01T04:00:00+04:00")).toEqual({ precision: "instant", value: "2025-01-01T00:00:00.000Z" });
    expect(normalizeLanguageCode("Bengali")).toBe("bn");
    expect(normalizeLanguageCode("bn-BD")).toBe("bn-BD");
    expect(normalizeLanguageCode("not a language tag")).toBeNull();
  });
});

describe("provider HTTP resilience", () => {
  it("retries bounded rate limits and honors Retry-After", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429, headers: { "retry-after": "0" } }))
      .mockResolvedValueOnce(new Response("{\"ok\":true}", { status: 200 }));
    const sleep = vi.fn(async () => {});
    const client = transport(fetcher, { maxRetries: 1, sleep });

    const response = await client.request("https://provider.example/search", {}, "search");
    expect(response.status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(0);
  });

  it("normalizes timeouts and opens a circuit on repeated provider failures", async () => {
    const timeoutClient = transport(vi.fn<typeof fetch>(async () => {
      const timeout = new Error("Timed out");
      timeout.name = "TimeoutError";
      throw timeout;
    }));
    await expect(timeoutClient.request("https://provider.example/timeout")).rejects.toMatchObject({ kind: "timeout" });

    const fetcher = vi.fn<typeof fetch>(async () => new Response("", { status: 503 }));
    const client = transport(fetcher, { circuitFailureThreshold: 1 });
    await expect(client.request("https://provider.example/outage")).rejects.toMatchObject({ kind: "unavailable" });
    await expect(client.request("https://provider.example/outage")).rejects.toMatchObject({ kind: "circuit_open" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("uses ETag conditional requests and serves cached content on 304", async () => {
    let now = 0;
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("{\"version\":1}", { status: 200, headers: { etag: '"v1"' } }))
      .mockImplementationOnce(async (_input, init) => {
        expect(new Headers(init?.headers).get("if-none-match")).toBe('"v1"');
        return new Response(null, { status: 304, headers: { etag: '"v1"' } });
      });
    const client = transport(fetcher, { cacheTtlMs: 10, now: () => now });

    expect(await (await client.request("https://provider.example/record")).json()).toEqual({ version: 1 });
    expect(await (await client.request("https://provider.example/record")).json()).toEqual({ version: 1 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 20;
    expect(await (await client.request("https://provider.example/record")).json()).toEqual({ version: 1 });
    expect(await (await client.request("https://provider.example/record")).json()).toEqual({ version: 1 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent identical GET requests and rejects unapproved hosts", async () => {
    let release!: () => void;
    let entered!: () => void;
    const started = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const fetcher = vi.fn<typeof fetch>(async () => {
      entered();
      await gate;
      return new Response("shared", { status: 200 });
    });
    const client = transport(fetcher);
    const first = client.request("https://provider.example/search");
    await started;
    const second = client.request("https://provider.example/search");
    release();
    const responses = await Promise.all([first, second]);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await Promise.all(responses.map((response) => response.text()))).toEqual(["shared", "shared"]);
    await expect(client.request("https://attacker.example/data")).rejects.toMatchObject({ kind: "invalid_request" });
  });

  it("evicts least-recently-used cache entries at the configured bound", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => new Response(new URL(String(input)).pathname));
    const client = transport(fetcher, { cacheTtlMs: 10_000, maximumCacheEntries: 2 });

    await client.request("https://provider.example/one");
    await client.request("https://provider.example/two");
    await client.request("https://provider.example/one");
    await client.request("https://provider.example/three");
    await client.request("https://provider.example/one");
    await client.request("https://provider.example/two");

    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
