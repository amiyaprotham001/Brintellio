import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getBackendApiOrigin } from "@/lib/api/backend-origin";
import { isSupportedBackendApiRoute, isSupportedBackendStreamRoute } from "@/lib/api/backend-routes";

const maxRequestBytes = 16 * 1024;
const maxAiRequestBytes = 512 * 1024;
const maxFeatureRequestBytes = 256 * 1024;
const maxUploadBytes = 25 * 1024 * 1024;
const maxResponseBytes = 1024 * 1024;
const maxDocumentViewerResponseBytes = 8 * 1024 * 1024;
const maxStreamResponseBytes = 16 * 1024 * 1024;
const timeoutMs = 10_000;
const aiRequestTimeoutMs = 40_000;
const streamTimeoutMs = 120_000;
const documentResponseTimeoutMs = 120_000;
const allowedMethods = new Set(["GET", "POST", "PATCH", "DELETE", "PUT"]);
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(status: number, code: string, message: string, requestId: string) {
  return NextResponse.json({ error: { code, message, requestId }, meta: { requestId } }, {
    status,
    headers: { "Cache-Control": "private, no-store", "x-request-id": requestId },
  });
}

function backendUrl(path: string[], search: string) {
  const origin = getBackendApiOrigin();
  if (!origin) return null;
  const target = new URL(`/api/v1/${path.map(encodeURIComponent).join("/")}`, origin);
  target.search = search;
  return target;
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
    return origin === new URL(request.url).origin;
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
  if (!allowedMethods.has(method) || !isSupportedBackendApiRoute(path, method) || request.nextUrl.search.length > 2_048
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
    const isRawUpload = method === "PUT" && path[0] === "storage" && path[1] === "uploads";
    const bodyLimit = isRawUpload ? maxUploadBytes
      : path[0] === "ai" && path[1] === "tasks" ? maxAiRequestBytes
        : ["research", "verify", "assistant", "translate", "documents"].includes(path[0] ?? "") ? maxFeatureRequestBytes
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
       signal: AbortSignal.timeout(path[0] === "documents" && path.length === 3
         && (["content", "download"].includes(path[2] ?? "") || path[2] === "viewer")
         ? documentResponseTimeoutMs
         : path[0] === "ai" && path[1] === "tasks"
           || ["research", "verify", "assistant", "translate"].includes(path[0] ?? "") && method === "POST"
           ? aiRequestTimeoutMs : timeoutMs),
    });
    if (response.status >= 300 && response.status < 400) {
      return errorResponse(502, "BACKEND_RESPONSE_INVALID", "Backend returned an unexpected response.", requestId);
    }

    const isDocumentStream = method === "GET" && path[0] === "documents" && path.length === 3 && ["content", "download"].includes(path[2] ?? "");
    const isDocumentViewer = method === "GET" && path[0] === "documents" && path.length === 3 && path[2] === "viewer";
    const responseLimit = isDocumentStream ? maxUploadBytes : isDocumentViewer ? maxDocumentViewerResponseBytes : maxResponseBytes;
    const responseBody = await readLimited(response.body, responseLimit);
    if (!responseBody) return errorResponse(502, "BACKEND_RESPONSE_TOO_LARGE", "Backend response exceeds the configured limit.", requestId);
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store", "x-request-id": requestId });
    const contentType = response.headers.get("content-type");
    if (contentType && (contentType.toLowerCase().startsWith("application/json")
      || (isDocumentStream && /^(?:application\/pdf|text\/plain)(?:\s*;|$)/i.test(contentType)))) responseHeaders.set("Content-Type", contentType);
    if (isDocumentStream) {
      for (const name of ["content-disposition", "accept-ranges", "content-range"]) {
        const value = response.headers.get(name);
        if (value) responseHeaders.set(name, value);
      }
    }
    const backendRequestId = response.headers.get("x-request-id");
    if (backendRequestId && requestIdPattern.test(backendRequestId)) responseHeaders.set("x-request-id", backendRequestId);
    return new NextResponse(response.status === 204 ? null : toArrayBuffer(responseBody), { status: response.status, headers: responseHeaders });
  } catch {
    return errorResponse(503, "BACKEND_UNAVAILABLE", "Backend API is temporarily unavailable.", requestId);
  }
}

export async function proxyBackendStreamRequest(request: NextRequest, path: string[]) {
  const requestedId = request.headers.get("x-request-id") ?? "";
  const requestId = requestIdPattern.test(requestedId) ? requestedId : randomUUID();
  if (request.method !== "POST" || !isSupportedBackendStreamRoute(path) || request.nextUrl.search
    || !/^text\/event-stream(?:\s*;|$)/i.test(request.headers.get("accept") ?? "")) {
    return errorResponse(404, "NOT_FOUND", "The requested resource was not found.", requestId);
  }
  if (!sameOriginMutation(request)) {
    return errorResponse(403, "ORIGIN_DENIED", "Request origin is not allowed.", requestId);
  }
  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!requestIdPattern.test(idempotencyKey)) {
    return errorResponse(400, "INVALID_IDEMPOTENCY_KEY", "A valid idempotency key is required.", requestId);
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    return errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", "A JSON request body is required.", requestId);
  }

  const target = backendUrl(path, "");
  if (!target) return errorResponse(503, "BACKEND_UNAVAILABLE", "Backend API is not configured.", requestId);

  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > maxFeatureRequestBytes)) {
    return errorResponse(413, "BODY_TOO_LARGE", "Request body exceeds the configured limit.", requestId);
  }
  const body = await readLimited(request.body, maxFeatureRequestBytes);
  if (!body) return errorResponse(413, "BODY_TOO_LARGE", "Request body exceeds the configured limit.", requestId);

  const { token, status } = await verifiedSessionToken();
  if (!token) return status === 401
    ? errorResponse(401, "UNAUTHENTICATED", "A valid session is required.", requestId)
    : errorResponse(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.", requestId);

  const abortController = new AbortController();
  const abortOnClientDisconnect = () => abortController.abort(new Error("Client disconnected."));
  request.signal.addEventListener("abort", abortOnClientDisconnect, { once: true });
  if (request.signal.aborted) abortOnClientDisconnect();
  const timeout = setTimeout(() => abortController.abort(new Error("Stream timed out.")), streamTimeoutMs);
  const cleanup = () => {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortOnClientDisconnect);
  };

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "text/event-stream",
        "idempotency-key": idempotencyKey,
        "x-request-id": requestId,
      },
      body: toArrayBuffer(body),
      cache: "no-store",
      redirect: "manual",
      signal: abortController.signal,
    });
  } catch {
    cleanup();
    return errorResponse(503, "BACKEND_UNAVAILABLE", "Backend API is temporarily unavailable.", requestId);
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    await upstream.body?.cancel();
    cleanup();
    return errorResponse(502, "BACKEND_RESPONSE_INVALID", "Backend returned an unexpected response.", requestId);
  }

  if (upstream.status >= 400) {
    const responseBody = await readLimited(upstream.body, maxResponseBytes);
    cleanup();
    if (!responseBody) return errorResponse(502, "BACKEND_RESPONSE_TOO_LARGE", "Backend response exceeds the configured limit.", requestId);
    const headers = new Headers({ "Cache-Control": "private, no-store", "x-request-id": requestId });
    const contentType = upstream.headers.get("content-type");
    if (contentType?.toLowerCase().startsWith("application/json")) headers.set("Content-Type", contentType);
    return new NextResponse(toArrayBuffer(responseBody), { status: upstream.status, headers });
  }

  if (upstream.status !== 200) {
    await upstream.body?.cancel();
    cleanup();
    return errorResponse(502, "BACKEND_RESPONSE_INVALID", "Backend did not return an event stream.", requestId);
  }

  if (!/^text\/event-stream(?:\s*;|$)/i.test(upstream.headers.get("content-type") ?? "") || !upstream.body) {
    await upstream.body?.cancel();
    cleanup();
    return errorResponse(502, "BACKEND_RESPONSE_INVALID", "Backend did not return an event stream.", requestId);
  }
  const upstreamLength = upstream.headers.get("content-length");
  if (upstreamLength && /^\d+$/.test(upstreamLength) && Number(upstreamLength) > maxStreamResponseBytes) {
    await upstream.body.cancel();
    cleanup();
    return errorResponse(502, "BACKEND_RESPONSE_TOO_LARGE", "Backend stream exceeds the configured limit.", requestId);
  }

  const reader = upstream.body.getReader();
  let streamedBytes = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          cleanup();
          controller.close();
          return;
        }
        streamedBytes += value.byteLength;
        if (streamedBytes > maxStreamResponseBytes) {
          const error = new Error("Backend stream exceeds the configured limit.");
          abortController.abort(error);
          await reader.cancel(error).catch(() => undefined);
          cleanup();
          controller.error(error);
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        cleanup();
        controller.error(error);
      }
    },
    async cancel(reason) {
      abortController.abort(reason);
      await reader.cancel(reason).catch(() => undefined);
      cleanup();
    },
  });
  const headers = new Headers({
    "Cache-Control": "private, no-store, no-transform",
    "Content-Type": "text/event-stream; charset=utf-8",
    "x-accel-buffering": "no",
    "x-request-id": requestId,
  });
  return new NextResponse(stream, { status: 200, headers });
}
