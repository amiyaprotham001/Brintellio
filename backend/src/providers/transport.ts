import { createHash } from "node:crypto";
import type { Logger } from "pino";
import { ProviderError } from "./provider-errors.js";

type ResponseSnapshot = {
  status: number;
  headers: [string, string][];
  body: Uint8Array;
};

type CacheEntry = ResponseSnapshot & { expiresAt: number };

export type ProviderHttpClientOptions = {
  providerId: string;
  allowedHosts: readonly string[];
  timeoutMs: number;
  maxRetries: number;
  minimumIntervalMs: number;
  cacheTtlMs: number;
  maximumResponseBytes: number;
  maximumCacheEntries?: number;
  circuitFailureThreshold?: number;
  circuitResetMs?: number;
  maximumRetryDelayMs?: number;
  fetcher?: typeof fetch;
  now?: () => number;
  random?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  logger?: Logger;
};

const defaultSleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
const cachedHeaderNames = ["content-type", "etag", "last-modified", "cache-control", "expires", "link", "retry-after", "x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset"];

async function readLimitedBody(response: Response, maximumBytes: number, providerId: string): Promise<Uint8Array> {
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > maximumBytes) {
    await response.body?.cancel();
    throw new ProviderError(providerId, "invalid_response", "Provider response exceeds the configured size limit.", response.status);
  }

  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    let part;
    try {
      part = await reader.read();
    } catch {
      throw new ProviderError(providerId, "unavailable", "Provider response could not be read.", response.status);
    }
    if (part.done) break;
    size += part.value.byteLength;
    if (size > maximumBytes) {
      await reader.cancel();
      throw new ProviderError(providerId, "invalid_response", "Provider response exceeds the configured size limit.", response.status);
    }
    chunks.push(part.value);
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function snapshot(response: Response, body: Uint8Array): ResponseSnapshot {
  const headers = new Headers();
  for (const name of cachedHeaderNames) {
    const value = response.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return { status: response.status, headers: [...headers.entries()], body };
}

function asResponse(value: ResponseSnapshot): Response {
  const bodyless = value.status === 204 || value.status === 205 || value.status === 304;
  return new Response(bodyless ? null : value.body.slice(), { status: value.status, headers: value.headers });
}

function cacheIsForbidden(headers: Headers) {
  const policy = headers.get("cache-control")?.toLowerCase() ?? "";
  return /(?:^|,)\s*(?:no-store|no-cache|private)(?:\s|,|$)/.test(policy) || headers.has("set-cookie");
}

function retryAfterMilliseconds(value: string | null, now: number, maximum: number) {
  if (!value) return null;
  const seconds = Number(value);
  const wait = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(value) - now;
  return Number.isFinite(wait) && wait >= 0 ? Math.min(wait, maximum) : null;
}

export class ProviderHttpClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<ResponseSnapshot>>();
  private failures = 0;
  private circuitOpenedAt: number | null = null;
  private nextAllowedAt = 0;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private readonly fetcher: typeof fetch;
  private readonly circuitFailureThreshold: number;
  private readonly circuitResetMs: number;
  private readonly maximumRetryDelayMs: number;
  private readonly maximumCacheEntries: number;

  constructor(private readonly options: ProviderHttpClientOptions) {
    if (!options.providerId || options.timeoutMs < 1 || options.maxRetries < 0 || options.maxRetries > 5
      || options.minimumIntervalMs < 0 || options.cacheTtlMs < 0 || options.maximumResponseBytes < 1
      || (options.maximumCacheEntries !== undefined && (!Number.isInteger(options.maximumCacheEntries) || options.maximumCacheEntries < 1))
      || options.allowedHosts.length === 0 || options.allowedHosts.some((host) => !host || host.includes("/") || host.includes("*"))) {
      throw new RangeError("Invalid provider HTTP policy.");
    }
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.sleep = options.sleep ?? defaultSleep;
    this.fetcher = options.fetcher ?? fetch;
    this.circuitFailureThreshold = options.circuitFailureThreshold ?? 5;
    this.circuitResetMs = options.circuitResetMs ?? 30_000;
    this.maximumRetryDelayMs = options.maximumRetryDelayMs ?? 5_000;
    this.maximumCacheEntries = options.maximumCacheEntries ?? 64;
  }

  async request(url: string | URL, init: RequestInit = {}, operation = "request"): Promise<Response> {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new ProviderError(this.options.providerId, "invalid_request", "Provider URL is invalid.");
    }
    if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password
      || !this.options.allowedHosts.some((host) => host.toLowerCase() === parsedUrl.hostname.toLowerCase())) {
      throw new ProviderError(this.options.providerId, "invalid_request", "Provider requests require a credential-free HTTPS URL.");
    }

    const method = (init.method ?? "GET").toUpperCase();
    const cacheKey = this.requestKey(parsedUrl, method, init.headers);
    const isCacheable = method === "GET" && this.options.cacheTtlMs > 0;
    const stale = isCacheable ? this.getCacheEntry(cacheKey) : undefined;
    const now = this.now();
    if (stale && stale.expiresAt > now) {
      this.log(operation, { status: stale.status, attempts: 0, durationMs: 0, cacheHit: true });
      return asResponse(stale);
    }

    const current = method === "GET" ? this.inFlight.get(cacheKey) : undefined;
    if (current) {
      const result = await current;
      this.log(operation, { status: result.status, attempts: 0, durationMs: 0, coalesced: true });
      return asResponse(result);
    }

    this.assertCircuitClosed();
    const startedAt = this.now();
    let attempts = 0;
    const pending = this.sendWithRetry(parsedUrl, init, stale, isCacheable, cacheKey, operation, (count) => { attempts = count; });
    if (method === "GET") this.inFlight.set(cacheKey, pending);
    try {
      const result = await pending;
      this.log(operation, { status: result.status, attempts, durationMs: this.now() - startedAt });
      return asResponse(result);
    } catch (error) {
      const normalized = error instanceof ProviderError ? error : new ProviderError(this.options.providerId, "unavailable", "Provider request failed.");
      this.log(operation, { status: normalized.status ?? null, attempts, durationMs: this.now() - startedAt, error: normalized.kind }, "warn");
      throw normalized;
    } finally {
      if (method === "GET") this.inFlight.delete(cacheKey);
    }
  }

  private requestKey(url: URL, method: string, requestHeaders?: RequestInit["headers"]) {
    const headers = new Headers(requestHeaders);
    const sensitiveHeaderHash = createHash("sha256").update([
      headers.get("authorization") ?? "",
      headers.get("apikey") ?? "",
      headers.get("x-api-key") ?? "",
      headers.get("accept") ?? "",
    ].join("\n")).digest("hex");
    return createHash("sha256").update(`${method}\n${url.toString()}\n${sensitiveHeaderHash}`).digest("hex");
  }

  private getCacheEntry(key: string): CacheEntry | undefined {
    const entry = this.cache.get(key);
    if (entry) {
      this.cache.delete(key);
      this.cache.set(key, entry);
    }
    return entry;
  }

  private setCacheEntry(key: string, entry: CacheEntry) {
    this.cache.delete(key);
    this.cache.set(key, entry);
    while (this.cache.size > this.maximumCacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  private assertCircuitClosed() {
    if (this.circuitOpenedAt === null) return;
    if (this.now() - this.circuitOpenedAt < this.circuitResetMs) {
      throw new ProviderError(this.options.providerId, "circuit_open", "Provider circuit breaker is open.");
    }
    this.circuitOpenedAt = null;
    this.failures = 0;
  }

  private recordFailure() {
    this.failures += 1;
    if (this.failures >= this.circuitFailureThreshold) this.circuitOpenedAt = this.now();
  }

  private recordSuccess() {
    this.failures = 0;
    this.circuitOpenedAt = null;
  }

  private async waitForRateLimit() {
    const now = this.now();
    const wait = Math.max(0, this.nextAllowedAt - now);
    this.nextAllowedAt = Math.max(now, this.nextAllowedAt) + this.options.minimumIntervalMs;
    if (wait > 0) await this.sleep(wait);
  }

  private async sendWithRetry(
    url: URL,
    init: RequestInit,
    stale: CacheEntry | undefined,
    cacheable: boolean,
    cacheKey: string,
    operation: string,
    onAttempt: (count: number) => void,
  ): Promise<ResponseSnapshot> {
    for (let attempt = 0; attempt <= this.options.maxRetries; attempt += 1) {
      onAttempt(attempt + 1);
      await this.waitForRateLimit();
      this.assertCircuitClosed();

      const headers = new Headers(init.headers);
      if (stale?.headers) {
        const previous = new Headers(stale.headers);
        if (previous.has("etag")) headers.set("if-none-match", previous.get("etag")!);
        if (previous.has("last-modified")) headers.set("if-modified-since", previous.get("last-modified")!);
      }
      const timeoutSignal = AbortSignal.timeout(this.options.timeoutMs);
      const signal = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
      let response: Response;

      try {
        response = await this.fetcher(url, {
          ...init,
          headers,
          cache: "no-store",
          redirect: "manual",
          signal,
        });
      } catch (error) {
        if (init.signal?.aborted) throw new ProviderError(this.options.providerId, "unavailable", "Provider request was cancelled.");
        this.recordFailure();
        const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
        if (attempt < this.options.maxRetries) {
          await this.sleep(this.backoff(attempt));
          continue;
        }
        throw new ProviderError(this.options.providerId, timeout ? "timeout" : "unavailable", "Provider request failed.");
      }

      if (response.status === 304) {
        await response.body?.cancel();
        if (!stale) throw new ProviderError(this.options.providerId, "invalid_response", "Provider returned 304 without a cached representation.", 304);
        const mergedHeaders = new Headers(stale.headers);
        for (const name of cachedHeaderNames) {
          const value = response.headers.get(name);
          if (value !== null) mergedHeaders.set(name, value);
        }
        const refreshed: CacheEntry = {
          status: stale.status,
          headers: [...mergedHeaders.entries()],
          body: stale.body,
          expiresAt: this.now() + this.options.cacheTtlMs,
        };
        this.setCacheEntry(cacheKey, refreshed);
        this.recordSuccess();
        return refreshed;
      }

      if ([408, 429, 500, 502, 503, 504].includes(response.status) && attempt < this.options.maxRetries) {
        const delay = retryAfterMilliseconds(response.headers.get("retry-after"), this.now(), this.maximumRetryDelayMs) ?? this.backoff(attempt);
        await response.body?.cancel();
        if (response.status >= 500) this.recordFailure();
        if (response.status === 429) this.log(operation, { status: 429, attempts: attempt + 1, retryInMs: delay }, "warn");
        await this.sleep(delay);
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        if (response.status >= 500 || response.status === 408) this.recordFailure();
        const kind = response.status === 429 ? "rate_limited" : response.status === 401 || response.status === 403 ? "unauthorized" : response.status >= 500 ? "unavailable" : "invalid_response";
        const retryAfterMs = retryAfterMilliseconds(response.headers.get("retry-after"), this.now(), this.maximumRetryDelayMs) ?? undefined;
        throw new ProviderError(this.options.providerId, kind, "Provider returned an unsuccessful response.", response.status, retryAfterMs);
      }

      if (response.status >= 300) {
        await response.body?.cancel();
        throw new ProviderError(this.options.providerId, "invalid_response", "Provider redirects are not followed.", response.status);
      }

      const body = await readLimitedBody(response, this.options.maximumResponseBytes, this.options.providerId);
      const result = snapshot(response, body);
      this.recordSuccess();
      if (cacheable && !cacheIsForbidden(response.headers) && (response.status === 200 || response.status === 203)) {
        this.setCacheEntry(cacheKey, {
          ...result,
          expiresAt: this.now() + this.options.cacheTtlMs,
        });
      }
      return result;
    }
    throw new ProviderError(this.options.providerId, "unavailable", "Provider request failed.");
  }

  private backoff(attempt: number) {
    const base = Math.min(this.maximumRetryDelayMs, 250 * 2 ** attempt);
    return Math.floor(base * (0.5 + Math.max(0, Math.min(1, this.random())) * 0.5));
  }

  private log(operation: string, fields: Record<string, unknown>, level: "info" | "warn" = "info") {
    const safeOperation = /^[a-z0-9:_-]{1,64}$/i.test(operation) ? operation : "request";
    const data = { providerId: this.options.providerId, operation: safeOperation, ...fields };
    if (level === "warn") this.options.logger?.warn(data, "provider request event");
    else this.options.logger?.info(data, "provider request event");
  }
}
