import { z } from "zod";
import { isSupportedApplicationApiRoute, isSupportedBackendApiRoute } from "@/lib/api/backend-routes";

const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().optional(),
    requestId: z.string().optional(),
  }).optional(),
  meta: z.object({ requestId: z.string().optional() }).optional(),
});

const DEFAULT_TIMEOUT_MS = 15_000;
const NETWORK_RETRY_DELAY_MS = 100;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;

  constructor(message: string, status: number, code: string, requestId: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export function createRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else bytes.forEach((_, index) => { bytes[index] = Math.floor(Math.random() * 256); });
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type FetchApiOptions = { timeoutMs?: number };

function apiTransport(input: RequestInfo | URL, method: string): { input: RequestInfo | URL } | { unavailable: Response } {
  const isRequest = input instanceof Request;
  const original = isRequest ? input.url : input instanceof URL ? input.href : input;
  let url: URL;
  try {
    url = new URL(original, typeof location === "undefined" ? "http://localhost" : location.origin);
  } catch {
    return { input };
  }
  if ((isRequest || input instanceof URL || /^[a-z][a-z0-9+.-]*:/i.test(original))
    && (typeof location === "undefined" || url.origin !== location.origin)) return { input };
  const legacyPrefix = "/api/v1/";
  const backendPrefix = "/api/backend/v1/";
  const sourcePrefix = url.pathname.startsWith(legacyPrefix) ? legacyPrefix
    : url.pathname.startsWith(backendPrefix) ? backendPrefix : null;
  if (!sourcePrefix) {
    return url.pathname === "/api/v1" || url.pathname === "/api/backend/v1"
      ? { unavailable: unavailableResponse() }
      : { input };
  }

  let path: string[];
  try {
    path = url.pathname.slice(sourcePrefix.length).split("/").map(decodeURIComponent);
  } catch {
    return { unavailable: unavailableResponse() };
  }

  if (sourcePrefix === legacyPrefix && isSupportedApplicationApiRoute(path, method)) return { input };
  if (!isSupportedBackendApiRoute(path, method)) return { unavailable: unavailableResponse() };
  if (sourcePrefix === backendPrefix) return { input };

  url.pathname = `${backendPrefix}${path.map(encodeURIComponent).join("/")}`;
  const emptyQuery = original.split("#", 1)[0]?.endsWith("?") ?? false;
  if (emptyQuery) url.search = "?";
  if (isRequest) return { input: new Request(url, input) };
  if (input instanceof URL) return { input: url };
  const search = url.search || (emptyQuery ? "?" : "");
  return { input: original.startsWith("/") ? `${url.pathname}${search}${url.hash}` : url.href };
}

function unavailableResponse() {
  const requestId = createRequestId();
  return new Response(JSON.stringify({
    error: { code: "API_ROUTE_UNAVAILABLE", message: "This API route is not available in the current application contract.", requestId },
    meta: { requestId },
  }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store", "x-request-id": requestId } });
}

export async function fetchApi(input: RequestInfo | URL, init: RequestInit = {}, options: FetchApiOptions = {}) {
  const method = (init.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const transport = apiTransport(input, method);
  if ("unavailable" in transport) return transport.unavailable;
  input = transport.input;
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  const requestId = headers.get("x-request-id") ?? createRequestId();
  headers.set("x-request-id", requestId);
  const fetchHeaders: HeadersInit = init.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers)
    ? Object.fromEntries([...headers].map(([key, value]) => {
      const originalKey = Object.keys(init.headers as Record<string, string>).find((candidate) => candidate.toLowerCase() === key);
      return [originalKey ?? key, value];
    }))
    : headers;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) throw new RangeError("API request timeout must be between 1 and 120000 milliseconds");
  const callerSignal = init.signal ?? (input instanceof Request ? input.signal : undefined);
  const attempts = method === "GET" ? 2 : 1;

  for (let attempt = 0; ; attempt += 1) {
    const signal = callerSignal ? AbortSignal.any([callerSignal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetch(input, {
        ...init,
        headers: fetchHeaders,
        signal,
        cache: "no-store",
        credentials: init.credentials ?? "same-origin",
      });
      return response;
    } catch (error) {
      if (callerSignal?.aborted || attempt + 1 === attempts) throw error;
    }

    await new Promise((resolve) => setTimeout(resolve, NETWORK_RETRY_DELAY_MS));
    if (callerSignal?.aborted) throw callerSignal.reason;
  }
}

async function send(input: RequestInfo | URL, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  return fetchApi(input, {
    ...init,
    headers,
  });
}

async function responseBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function throwApiError(response: Response) {
  const body = await responseBody(response);
  const parsed = errorEnvelopeSchema.safeParse(body);
  const error = parsed.success ? parsed.data.error : undefined;
  const requestId = parsed.success
    ? parsed.data.meta?.requestId ?? parsed.data.error?.requestId ?? response.headers?.get?.("x-request-id") ?? null
    : response.headers?.get?.("x-request-id") ?? null;
  throw new ApiError(
    "The service could not complete this request.",
    response.status,
    error?.code?.trim() || "REQUEST_FAILED",
    requestId,
  );
}

export async function requestJson<T>(input: RequestInfo | URL, schema: z.ZodType<T>, init?: RequestInit, expectedStatus?: number): Promise<T> {
  const response = await send(input, init);
  if (!response.ok) await throwApiError(response);
  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    throw new ApiError("The service returned an unexpected response status.", response.status, "INVALID_RESPONSE");
  }
  const body = await responseBody(response);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError("The service returned an invalid response.", response.status, "INVALID_RESPONSE");
  }
  return parsed.data;
}

export async function requestNoContent(input: RequestInfo | URL, init?: RequestInit): Promise<void> {
  const response = await send(input, init);
  if (!response.ok) await throwApiError(response);
  if (response.status !== 204) {
    throw new ApiError("The service did not confirm this request.", response.status, "INVALID_RESPONSE");
  }
}
