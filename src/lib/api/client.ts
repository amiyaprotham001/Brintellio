import { z } from "zod";

const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().optional(),
  }).optional(),
  meta: z.object({ requestId: z.string().optional() }).optional(),
});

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
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function fetchApi(input: RequestInfo | URL, init: RequestInit = {}) {
  return fetch(input, {
    ...init,
    cache: "no-store",
    credentials: init.credentials ?? "same-origin",
  });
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
  const requestId = parsed.success ? parsed.data.meta?.requestId ?? null : null;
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
