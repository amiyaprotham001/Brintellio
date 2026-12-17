import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSafeWorkspaceId } from "@/lib/workspace/contracts";

const maxRequestBytes = 16 * 1024;
const maxAiRequestBytes = 512 * 1024;
const maxUploadBytes = 25 * 1024 * 1024;
const maxResponseBytes = 1024 * 1024;
const timeoutMs = 10_000;
const aiRequestTimeoutMs = 40_000;
const allowedMethods = new Set(["GET", "POST", "PATCH", "DELETE", "PUT"]);
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(status: number, code: string, message: string, requestId: string) {
  return NextResponse.json({ error: { code, message, requestId }, meta: { requestId } }, {
    status,
    headers: { "Cache-Control": "private, no-store", "x-request-id": requestId },
  });
}

function backendUrl(path: string[], search: string) {
  const configured = process.env.BACKEND_API_ORIGIN;
  if (!configured) return null;

  try {
    const origin = new URL(configured);
    const localHttp = process.env.NODE_ENV !== "production" && origin.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
    if ((origin.protocol !== "https:" && !localHttp) || origin.username || origin.password
      || origin.pathname !== "/" || origin.search || origin.hash) return null;
    const target = new URL(`/api/v1/${path.map(encodeURIComponent).join("/")}`, origin);
    target.search = search;
    return target;
  } catch {
    return null;
  }
}

function allowedPath(path: string[], method: string) {
  if (path.length === 2 && path[0] === "workspaces" && path[1] === "personal") return method === "GET";
  if (path.length === 3 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "") && path[2] === "projects") {
    return method === "GET" || method === "POST";
  }
  if (path.length === 4 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "projects" && isSafeWorkspaceId(path[3] ?? "")) {
    return method === "GET" || method === "PATCH" || method === "DELETE";
  }
  if (path.length === 4 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "assets" && path[3] === "upload-grants") return method === "POST";
  if (path.length === 4 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "assets" && isSafeWorkspaceId(path[3] ?? "")) return method === "GET" || method === "DELETE";
  if (path.length === 5 && path[0] === "workspaces" && isSafeWorkspaceId(path[1] ?? "")
    && path[2] === "assets" && isSafeWorkspaceId(path[3] ?? "")) {
    if (path[4] === "finalize") return method === "POST";
    if (path[4] === "download-grant") return method === "GET";
    return false;
  }
  if (path.length === 3 && path[0] === "storage" && path[1] === "uploads" && isSafeWorkspaceId(path[2] ?? "")) return method === "PUT";
  if (path.length === 1 && path[0] === "jobs") return method === "POST";
  if (path.length === 2 && path[0] === "jobs" && isSafeWorkspaceId(path[1] ?? "")) return method === "GET";
  if (path.length === 3 && path[0] === "jobs" && isSafeWorkspaceId(path[1] ?? "") && path[2] === "cancel") return method === "POST";
  if (path.length === 1 && path[0] === "job-schedules") return method === "POST";
  if (path.length === 2 && path[0] === "job-schedules" && isSafeWorkspaceId(path[1] ?? "")) return method === "DELETE";
  if (path.length === 2 && path[0] === "billing" && path[1] === "state") return method === "GET";
  if (path.length === 2 && path[0] === "billing" && ["checkout", "portal", "health"].includes(path[1] ?? "")) {
    return path[1] === "health" ? method === "GET" : method === "POST";
  }
  if (path.length === 3 && path[0] === "billing" && path[1] === "subscription"
    && ["change", "cancel"].includes(path[2] ?? "")) return method === "POST";
  if (path.length === 2 && path[0] === "monetag" && path[1] === "consent") return method === "POST";
  if (path.length === 2 && path[0] === "monetag" && path[1] === "placement") return method === "GET";
  if (path.length === 2 && path[0] === "ai" && path[1] === "tasks") return method === "POST";
  if (path.length === 2 && path[0] === "ai" && path[1] === "keys") return method === "POST";
  if (path.length === 3 && path[0] === "ai" && path[1] === "keys"
    && /^[a-z0-9][a-z0-9._-]{0,119}$/.test(path[2] ?? "")) return method === "GET" || method === "DELETE";
  if (path.length === 4 && path[0] === "ai" && path[1] === "keys"
    && /^[a-z0-9][a-z0-9._-]{0,119}$/.test(path[2] ?? "") && path[3] === "revoke") return method === "POST";
  return false;
}

async function readLimited(stream: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<Uint8Array | null> {
  if (!stream) return new Uint8Array();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function sameOriginMutation(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function verifiedSessionToken() {
  try {
    const client = await createSupabaseServerClient();
    if (!client) return { token: null, status: 503 as const };

    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) {
      const status = error?.status ?? 401;
      return { token: null, status: status === 0 || status === 429 || status >= 500 ? 503 as const : 401 as const };
    }

    const { data: { session }, error: sessionError } = await client.auth.getSession();
    if (sessionError) return { token: null, status: 503 as const };
    if (!session?.access_token || session.user.id !== user.id) return { token: null, status: 401 as const };
    return { token: session.access_token, status: null };
  } catch {
    return { token: null, status: 503 as const };
  }
}

export async function proxyBackendRequest(request: NextRequest, path: string[]) {
  const requestedId = request.headers.get("x-request-id") ?? "";
  const requestId = requestIdPattern.test(requestedId) ? requestedId : randomUUID();
  const method = request.method.toUpperCase();
  if (!allowedMethods.has(method) || !allowedPath(path, method) || request.nextUrl.search.length > 2_048
    || (method !== "GET" && request.nextUrl.search)) {
    return errorResponse(404, "NOT_FOUND", "The requested resource was not found.", requestId);
  }
  if (method !== "GET" && !sameOriginMutation(request)) {
    return errorResponse(403, "ORIGIN_DENIED", "Request origin is not allowed.", requestId);
  }

  const target = backendUrl(path, request.nextUrl.search);
  if (!target) return errorResponse(503, "BACKEND_UNAVAILABLE", "Backend API is not configured.", requestId);

  const { token, status } = await verifiedSessionToken();
  if (!token) return status === 401
    ? errorResponse(401, "UNAUTHENTICATED", "A valid session is required.", requestId)
    : errorResponse(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.", requestId);

  const headers = new Headers({ authorization: `Bearer ${token}`, "x-request-id": requestId });
  let body: Uint8Array | undefined;
  if (method === "POST" || method === "PATCH" || method === "PUT") {
    const isRawUpload = method === "PUT";
    const bodyLimit = isRawUpload ? maxUploadBytes
      : path[0] === "ai" && path[1] === "tasks" ? maxAiRequestBytes
        : maxRequestBytes;
    const contentType = request.headers.get("content-type") ?? "";
    const supportedUploadType = /^(?:application\/pdf|text\/plain|image\/(?:jpeg|png|webp|gif)|audio\/(?:mpeg|wav|ogg|mp4))(?:\s*;|$)/i.test(contentType);
    if (isRawUpload ? !supportedUploadType : !/^application\/json(?:\s*;|$)/i.test(contentType)) {
      return errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", isRawUpload ? "The upload content type is not supported." : "A JSON request body is required.", requestId);
    }
    const contentLength = request.headers.get("content-length");
    if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > bodyLimit)) {
      return errorResponse(413, "BODY_TOO_LARGE", "Request body exceeds the configured limit.", requestId);
    }
    const bytes = await readLimited(request.body, bodyLimit);
    if (!bytes) return errorResponse(413, "BODY_TOO_LARGE", "Request body exceeds the configured limit.", requestId);
    body = bytes;
    headers.set("content-type", contentType.split(";")[0]!.trim().toLowerCase());
    if (isRawUpload) {
      const grant = request.headers.get("x-storage-upload-grant");
      if (!grant || grant.length > 8_192) return errorResponse(403, "UPLOAD_GRANT_INVALID", "The upload authorization is invalid.", requestId);
      headers.set("x-storage-upload-grant", grant);
    }
  }

  try {
    const response = await fetch(target, {
      method,
      headers,
      ...(body === undefined ? {} : { body: toArrayBuffer(body) }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(path[0] === "ai" && path[1] === "tasks" ? aiRequestTimeoutMs : timeoutMs),
    });
    if (response.status >= 300 && response.status < 400) {
      return errorResponse(502, "BACKEND_RESPONSE_INVALID", "Backend returned an unexpected response.", requestId);
    }

    const responseBody = await readLimited(response.body, maxResponseBytes);
    if (!responseBody) return errorResponse(502, "BACKEND_RESPONSE_TOO_LARGE", "Backend response exceeds the configured limit.", requestId);
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store", "x-request-id": requestId });
    const contentType = response.headers.get("content-type");
    if (contentType?.toLowerCase().startsWith("application/json")) responseHeaders.set("Content-Type", contentType);
    const backendRequestId = response.headers.get("x-request-id");
    if (backendRequestId && requestIdPattern.test(backendRequestId)) responseHeaders.set("x-request-id", backendRequestId);
    return new NextResponse(response.status === 204 ? null : toArrayBuffer(responseBody), { status: response.status, headers: responseHeaders });
  } catch {
    return errorResponse(503, "BACKEND_UNAVAILABLE", "Backend API is temporarily unavailable.", requestId);
  }
}
