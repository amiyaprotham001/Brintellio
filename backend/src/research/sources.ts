import { createHash } from "node:crypto";
import { z } from "zod";
import { ProviderHttpClient } from "../providers/transport.js";
import { providerRegistry } from "../providers/registry.js";

export type ResearchSourceRecord = {
  id: string;
  version: string;
  title: string;
  url: string;
  publisher: string | null;
  publishedAt: string | null;
  retrievedAt: string;
  providerId: "wikipedia" | "openalex" | "crossref";
  publicationType: string | null;
  material: string;
};

type ResearchScope = {
  topic?: string | undefined;
  resourceTypes?: Array<"web" | "academic"> | undefined;
  since?: string | undefined;
  until?: string | undefined;
};

const openAlexResponse = z.object({ results: z.array(z.record(z.string(), z.unknown())).max(100) }).passthrough();
const crossrefResponse = z.object({ message: z.object({ items: z.array(z.record(z.string(), z.unknown())).max(100) }).passthrough() }).passthrough();
const wikipediaResponse = z.object({ query: z.object({ pages: z.array(z.object({ title: z.string(), extract: z.string().optional(), fullurl: z.string().optional() }).passthrough()) }).passthrough() }).passthrough();
const transports = new WeakMap<typeof fetch, Map<string, ProviderHttpClient>>();

export function researchSourcesReady(environment: "development" | "test" | "production", now = Date.now(), openAlexKeyConfigured = false) {
  if (environment !== "production") return true;
  if (!openAlexKeyConfigured) return false;
  const providers = new Map(providerRegistry.list().map((provider) => [provider.provider_id, provider]));
  return ["wikipedia", "openalex", "crossref"].every((id) => {
    const provider = providers.get(id);
    if (!provider || provider.production_eligibility !== "eligible" || provider.license_review_status !== "approved") return false;
    const required = [provider.website, provider.documentation_url, provider.endpoint, provider.authentication, provider.request_schema,
      provider.response_schema, provider.pagination, provider.rate_limits, provider.free_quota, provider.commercial_use,
      provider.content_license, provider.attribution, provider.full_text_availability, provider.retention_rights,
      provider.operational_status, provider.last_verified_at, provider.verification_method, provider.quota_checked_at];
    return required.every((fact) => fact !== "UNVERIFIED")
      && /^https:\/\//i.test(provider.documentation_url)
      && Date.parse(provider.last_verified_at) >= now - 90 * 24 * 60 * 60 * 1_000
      && Date.parse(provider.quota_checked_at) >= now - 30 * 24 * 60 * 60 * 1_000;
  });
}

function providerTransport(providerId: string, host: string, fetcher: typeof fetch) {
  let providers = transports.get(fetcher);
  if (!providers) { providers = new Map(); transports.set(fetcher, providers); }
  const existing = providers.get(providerId);
  if (existing) return existing;
  const transport = new ProviderHttpClient({
    providerId, allowedHosts: [host], timeoutMs: 8_000, maxRetries: 1,
    minimumIntervalMs: providerId === "crossref" ? 1_000 : 250, cacheTtlMs: 30_000,
    maximumResponseBytes: 1_500_000, fetcher,
  });
  providers.set(providerId, transport);
  return transport;
}

function cleanText(value: unknown, maximum = 8_000): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, maximum) : null;
}

function abstractFromInvertedIndex(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const words: string[] = [];
  for (const [word, positions] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(positions)) {
      for (const position of positions) if (Number.isInteger(position) && Number(position) >= 0 && Number(position) < 8_000) words[Number(position)] = word;
    }
  }
  return cleanText(words.join(" "));
}

function stableId(providerId: ResearchSourceRecord["providerId"], key: string) {
  return `${providerId}:${createHash("sha256").update(key).digest("hex").slice(0, 32)}`;
}

async function readJson(url: URL, host: string, signal: AbortSignal, transport: ProviderHttpClient): Promise<unknown> {
  if (url.protocol !== "https:" || url.hostname !== host || url.username || url.password) throw new Error("RESEARCH_PROVIDER_URL_REJECTED");
  const response = await transport.request(url, {
    headers: { accept: "application/json", "user-agent": "Brintellio Research/1.0 (https://brintellio.app)" },
    signal,
  });
  const size = Number(response.headers.get("content-length"));
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`RESEARCH_PROVIDER_HTTP_${response.status}`);
  }
  if (Number.isFinite(size) && size > 1_500_000) {
    await response.body?.cancel();
    throw new Error("RESEARCH_PROVIDER_RESPONSE_TOO_LARGE");
  }
  if (!response.body) throw new Error("RESEARCH_PROVIDER_RESPONSE_EMPTY");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteCount = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    byteCount += part.value.byteLength;
    if (byteCount > 1_500_000) {
      await reader.cancel();
      throw new Error("RESEARCH_PROVIDER_RESPONSE_TOO_LARGE");
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(byteCount);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as unknown;
}

async function searchWikipedia(query: string, limit: number, signal: AbortSignal, transport: ProviderHttpClient, retrievedAt: string) {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({ action: "query", generator: "search", gsrsearch: query.slice(0, 300), gsrnamespace: "0", gsrlimit: String(limit), prop: "extracts", exintro: "1", explaintext: "1", exchars: "1600", format: "json", formatversion: "2" }).toString();
  const parsed = wikipediaResponse.safeParse(await readJson(url, "en.wikipedia.org", signal, transport));
  if (!parsed.success) throw new Error("RESEARCH_WIKIPEDIA_RESPONSE_INVALID");
  return parsed.data.query.pages.flatMap((page) => {
    const material = cleanText(page.extract, 1_600);
    if (!material || !page.fullurl) return [];
    let sourceUrl: URL;
    try { sourceUrl = new URL(page.fullurl); } catch { return []; }
    if (sourceUrl.protocol !== "https:" || sourceUrl.hostname !== "en.wikipedia.org") return [];
    const id = stableId("wikipedia", sourceUrl.pathname);
    return [{ id, version: createHash("sha256").update(material).digest("hex"), title: page.title.slice(0, 500), url: sourceUrl.toString(), publisher: "Wikipedia", publishedAt: null, retrievedAt, providerId: "wikipedia" as const, publicationType: "encyclopedia-entry", material }];
  });
}

async function searchOpenAlex(query: string, scope: ResearchScope, limit: number, signal: AbortSignal, transport: ProviderHttpClient, retrievedAt: string, apiKey?: string) {
  if (!apiKey) throw new Error("RESEARCH_OPENALEX_API_KEY_REQUIRED");
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search", query);
  url.searchParams.set("per-page", String(limit));
  url.searchParams.set("select", "id,doi,title,publication_year,type,type_crossref,abstract_inverted_index,primary_location,authorships");
  url.searchParams.set("api_key", apiKey);
  const filters = [scope.since ? `from_publication_date:${scope.since}` : "", scope.until ? `to_publication_date:${scope.until}` : ""].filter(Boolean);
  if (filters.length) url.searchParams.set("filter", filters.join(","));
  const parsed = openAlexResponse.safeParse(await readJson(url, "api.openalex.org", signal, transport));
  if (!parsed.success) throw new Error("RESEARCH_OPENALEX_RESPONSE_INVALID");
  return parsed.data.results.flatMap((item) => {
    const title = cleanText(item.title, 500);
    const doi = typeof item.doi === "string" && /^https:\/\/doi\.org\//i.test(item.doi) ? item.doi : null;
    const workId = typeof item.id === "string" && /^https:\/\/openalex\.org\/W\d+$/i.test(item.id) ? item.id : null;
    const url = doi ?? workId;
    const material = abstractFromInvertedIndex(item.abstract_inverted_index);
    if (!title || !url || !material) return [];
    const authors = Array.isArray(item.authorships) ? item.authorships.flatMap((author) => {
      if (typeof author !== "object" || author === null) return [];
      const name = (author as { author?: { display_name?: unknown } }).author?.display_name;
      return typeof name === "string" ? [name] : [];
    }).slice(0, 8).join(", ") : "";
    const year = typeof item.publication_year === "number" && Number.isInteger(item.publication_year) ? `${item.publication_year}-01-01` : null;
    const publicationType = cleanText(item.type_crossref ?? item.type, 120);
    return [{ id: stableId("openalex", typeof item.id === "string" ? item.id : url), version: createHash("sha256").update(material).digest("hex"), title, url, publisher: authors || "OpenAlex", publishedAt: year, retrievedAt, providerId: "openalex" as const, publicationType, material }];
  });
}

async function searchCrossref(query: string, scope: ResearchScope, limit: number, signal: AbortSignal, transport: ProviderHttpClient, retrievedAt: string) {
  const url = new URL("https://api.crossref.org/works");
  url.searchParams.set("query.bibliographic", query);
  url.searchParams.set("rows", String(limit));
  const filters = [scope.since ? `from-pub-date:${scope.since}` : "", scope.until ? `until-pub-date:${scope.until}` : ""].filter(Boolean);
  if (filters.length) url.searchParams.set("filter", filters.join(","));
  const parsed = crossrefResponse.safeParse(await readJson(url, "api.crossref.org", signal, transport));
  if (!parsed.success) throw new Error("RESEARCH_CROSSREF_RESPONSE_INVALID");
  return parsed.data.message.items.flatMap((item) => {
    const title = Array.isArray(item.title) ? cleanText(item.title[0], 500) : null;
    const doi = typeof item.DOI === "string" && /^[A-Za-z0-9./_-]{1,200}$/.test(item.DOI) ? item.DOI : null;
    const abstract = cleanText(item.abstract, 8_000);
    if (!title || !doi || !abstract) return [];
    const dateParts = (item.published as { "date-parts"?: unknown } | undefined)?.["date-parts"];
    const year = Array.isArray(dateParts) && Array.isArray(dateParts[0]) && typeof dateParts[0][0] === "number" ? `${dateParts[0][0]}-01-01` : null;
    return [{ id: stableId("crossref", doi), version: createHash("sha256").update(abstract).digest("hex"), title, url: `https://doi.org/${encodeURI(doi)}`, publisher: cleanText(item.publisher, 250) ?? "Crossref", publishedAt: year, retrievedAt, providerId: "crossref" as const, publicationType: cleanText(item.type, 120), material: abstract }];
  });
}

export async function retrieveResearchSources(input: { question: string; scope?: ResearchScope; depth: "quick" | "standard" | "detailed"; signal: AbortSignal; fetcher?: typeof fetch; now?: () => Date; openAlexApiKey?: string }) {
  const fetcher = input.fetcher ?? fetch;
  const scope = input.scope ?? {};
  const resourceTypes = scope.resourceTypes?.length ? scope.resourceTypes : ["academic", "web"];
  const query = [scope.topic, input.question].filter(Boolean).join(" ").trim().slice(0, 500);
  const limit = input.depth === "quick" ? 5 : input.depth === "detailed" ? 12 : 8;
  const retrievedAt = (input.now ?? (() => new Date()))().toISOString();
  const wikipediaTransport = providerTransport("wikipedia", "en.wikipedia.org", fetcher);
  const openAlexTransport = providerTransport("openalex", "api.openalex.org", fetcher);
  const crossrefTransport = providerTransport("crossref", "api.crossref.org", fetcher);
  const providers: Array<{ id: string; run: () => Promise<ResearchSourceRecord[]> }> = [
    ...(resourceTypes.includes("web") ? [{ id: "wikipedia", run: () => searchWikipedia(query, Math.min(5, limit), input.signal, wikipediaTransport, retrievedAt) }] : []),
    ...(resourceTypes.includes("academic") ? [
      { id: "openalex", run: () => searchOpenAlex(query, scope, Math.min(10, limit), input.signal, openAlexTransport, retrievedAt, input.openAlexApiKey) },
      { id: "crossref", run: () => searchCrossref(query, scope, Math.min(10, limit), input.signal, crossrefTransport, retrievedAt) },
    ] : []),
  ];
  const results = await Promise.allSettled(providers.map((provider) => provider.run()));
  input.signal.throwIfAborted();
  const records = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  const failedProviders = results.flatMap((result, index) => result.status === "rejected" ? [providers[index]!.id] : []);
  const deduped = new Map<string, ResearchSourceRecord>();
  for (const source of records) {
    const key = source.url.toLocaleLowerCase();
    const current = deduped.get(key);
    if (!current || source.material.length > current.material.length) deduped.set(key, source);
  }
  return { sources: [...deduped.values()].slice(0, limit), failedProviders };
}
