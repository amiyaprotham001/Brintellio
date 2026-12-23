import { createRoute, z } from "@hono/zod-openapi";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "../auth.js";
import type { AppConfig } from "../config.js";
import type { AppEnv } from "../types.js";
import { StorageService, StorageServiceError } from "./service.js";
import type { UploadAuthorization } from "./contracts.js";

const uuid = z.string().uuid();
const emptyQuery = z.object({}).strict();
const workspaceParams = z.object({ workspaceId: uuid }).strict();
const assetParams = workspaceParams.extend({ assetId: uuid });
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }).strict() }).strict();
const uploadBody = z.object({
  kind: z.enum(["document", "image", "audio"]),
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120),
  expectedBytes: z.number().int().positive().max(25 * 1024 * 1024),
}).strict();
let activeUploads = 0;
const MAX_ACTIVE_UPLOADS = 2;
const UPLOAD_READ_TIMEOUT_MS = 60_000;

function errorResponse(context: Context<AppEnv>, status: 400 | 403 | 404 | 413 | 503, code: string, message: string): never {
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status) as never;
}

function statusFor(error: StorageServiceError): { status: 400 | 403 | 404 | 413 | 503; code: string; message: string } {
  if (error.code === "PROCESSING_UNAVAILABLE") return { status: 503, code: error.code, message: "Document processing is not ready." };
  if (["WORKSPACE_ACCESS_DENIED", "STORAGE_AUTH_REQUIRED", "UPLOAD_GRANT_INVALID"].includes(error.code)) return { status: 403, code: error.code, message: "The storage operation is not permitted." };
  if (error.code === "ASSET_NOT_FOUND") return { status: 404, code: error.code, message: "The asset was not found." };
  if (error.code === "UPLOAD_SIZE_LIMIT") return { status: 413, code: error.code, message: "The asset exceeds the upload size limit." };
  if (["UNSUPPORTED_MEDIA_TYPE", "ASSET_STATE_CONFLICT", "UPLOAD_METADATA_MISMATCH", "FILE_SIGNATURE_MISMATCH"].includes(error.code)) return { status: 400, code: error.code, message: "The asset request is invalid." };
  return { status: 503, code: error.code, message: "Private storage is temporarily unavailable." };
}

function authorization(context: Context<AppEnv>, config: AppConfig, workspaceId: string): UploadAuthorization {
  const token = /^Bearer\s+([^\s]+)$/i.exec(context.req.header("authorization") ?? "")?.[1] ?? "";
  return {
    ownerId: context.get("actor").id,
    workspaceId,
    access: { ownerId: context.get("actor").id, accessToken: token, apiKey: config.SUPABASE_ANON_KEY ?? "" },
  };
}

export function registerStorageRoutes(app: OpenAPIHono<AppEnv>, config: AppConfig, service: StorageService | null, verifier?: TokenVerifier) {
  app.put("/api/v1/storage/uploads/:assetId", async (context) => {
    if (!service) return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is not configured.");
    const assetId = context.req.param("assetId");
    const grant = context.req.header("x-storage-upload-grant") ?? "";
    const contentType = context.req.header("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    const declaredLength = Number(context.req.header("content-length"));
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 1 || declaredLength > 25 * 1024 * 1024) {
      return context.json({ error: { code: "UPLOAD_SIZE_LIMIT", message: "The asset exceeds the upload size limit." } }, 413);
    }
    try {
      await service.authorizeUploadGrant(assetId, grant, declaredLength, contentType);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        context.header("cache-control", "private, no-store");
        return context.json({ error: { code: detail.code, message: detail.message, requestId: context.get("requestId") } }, detail.status);
      }
      return context.json({ error: { code: "UPLOAD_FAILED", message: "The private upload could not be completed." } }, 503);
    }
    if (activeUploads >= MAX_ACTIVE_UPLOADS) {
      return context.json({ error: { code: "UPLOAD_CAPACITY_REACHED", message: "Private upload capacity is temporarily full." } }, 503);
    }
    activeUploads += 1;
    try {
      const bytes = await readBoundedUpload(context.req.raw, 25 * 1024 * 1024, UPLOAD_READ_TIMEOUT_MS);
      await service.uploadWithGrant(assetId, grant, bytes, contentType, context.req.raw.signal);
      context.header("cache-control", "private, no-store");
      return context.body(null, 204);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        return context.json({ error: { code: detail.code, message: detail.message } }, detail.status);
      }
      if (error instanceof Error && error.message === "UPLOAD_SIZE_LIMIT") {
        return context.json({ error: { code: "UPLOAD_SIZE_LIMIT", message: "The asset exceeds the upload size limit." } }, 413);
      }
      if (error instanceof Error && error.message === "UPLOAD_READ_TIMEOUT") {
        return context.json({ error: { code: "UPLOAD_READ_TIMEOUT", message: "The private upload timed out." } }, 408);
      }
      return context.json({ error: { code: "UPLOAD_FAILED", message: "The private upload could not be completed." } }, 503);
    } finally {
      activeUploads -= 1;
    }
  });

  app.use("/api/v1/workspaces/*/assets/*", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config)));

  const uploadRoute = createRoute({
    method: "post",
    path: "/api/v1/workspaces/{workspaceId}/assets/upload-grants",
    request: { params: workspaceParams, query: emptyQuery, body: { content: { "application/json": { schema: uploadBody } }, required: true } },
    security: [{ bearerAuth: [] }],
    responses: {
      201: { description: "Short-lived private upload grant.", content: { "application/json": { schema: z.object({ data: z.object({ assetId: uuid, upload: z.object({ url: z.string(), method: z.literal("PUT"), headers: z.record(z.string(), z.string()), expiresAt: z.string() }) }) }) } } },
      400: { description: "Invalid upload request.", content: { "application/json": { schema: errorSchema } } },
      401: { description: "Authentication required.", content: { "application/json": { schema: errorSchema } } },
      403: { description: "Workspace access denied.", content: { "application/json": { schema: errorSchema } } },
      413: { description: "Upload exceeds the configured limit.", content: { "application/json": { schema: errorSchema } } },
      503: { description: "Storage or quota service unavailable.", content: { "application/json": { schema: errorSchema } } },
    },
  });
  app.openapi(uploadRoute, async (context) => {
    if (!service) return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is not configured.");
    try {
      const params = context.req.valid("param");
      const body = context.req.valid("json");
      const grant = await service.createUploadGrant(authorization(context, config, params.workspaceId), { ...body, workspaceId: params.workspaceId });
      context.header("cache-control", "private, no-store");
      return context.json({ data: grant }, 201);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        return errorResponse(context, detail.status, detail.code, detail.message);
      }
      return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is temporarily unavailable.");
    }
  });

  const finalizeRoute = createRoute({
    method: "post",
    path: "/api/v1/workspaces/{workspaceId}/assets/{assetId}/finalize",
    request: { params: assetParams, query: emptyQuery },
    security: [{ bearerAuth: [] }],
    responses: {
      202: { description: "Upload accepted for asynchronous quarantine and processing.", content: { "application/json": { schema: z.object({ data: z.object({ assetId: uuid, status: z.literal("queued") }) }) } } },
      400: { description: "Invalid asset state or upload metadata.", content: { "application/json": { schema: errorSchema } } },
      401: { description: "Authentication required.", content: { "application/json": { schema: errorSchema } } },
      404: { description: "Asset not found.", content: { "application/json": { schema: errorSchema } } },
      503: { description: "Storage or job queue unavailable.", content: { "application/json": { schema: errorSchema } } },
    },
  });
  app.openapi(finalizeRoute, async (context) => {
    if (!service) return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is not configured.");
    try {
      const params = context.req.valid("param");
      const result = await service.finalizeUpload(authorization(context, config, params.workspaceId), params.assetId, context.req.raw.signal);
      context.header("cache-control", "private, no-store");
      return context.json({ data: result }, 202);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        return errorResponse(context, detail.status, detail.code, detail.message);
      }
      return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is temporarily unavailable.");
    }
  });

  const downloadRoute = createRoute({
    method: "get",
    path: "/api/v1/workspaces/{workspaceId}/assets/{assetId}/download-grant",
    request: { params: assetParams, query: emptyQuery },
    security: [{ bearerAuth: [] }],
    responses: {
      200: { description: "Short-lived signed download grant for a ready private asset.", content: { "application/json": { schema: z.object({ data: z.object({ assetId: uuid, download: z.object({ url: z.string().url(), expiresAt: z.string() }) }) }) } } },
      401: { description: "Authentication required.", content: { "application/json": { schema: errorSchema } } },
      404: { description: "Asset not found.", content: { "application/json": { schema: errorSchema } } },
      503: { description: "Storage unavailable.", content: { "application/json": { schema: errorSchema } } },
    },
  });
  app.openapi(downloadRoute, async (context) => {
    if (!service) return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is not configured.");
    try {
      const params = context.req.valid("param");
      const result = await service.createDownloadGrant(authorization(context, config, params.workspaceId), params.assetId);
      context.header("cache-control", "private, no-store");
      return context.json({ data: result }, 200);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        return errorResponse(context, detail.status, detail.code, detail.message);
      }
      return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is temporarily unavailable.");
    }
  });

  const statusRoute = createRoute({
    method: "get",
    path: "/api/v1/workspaces/{workspaceId}/assets/{assetId}",
    request: { params: assetParams, query: emptyQuery },
    security: [{ bearerAuth: [] }],
    responses: {
      200: { description: "Owner-scoped storage and processing status.", content: { "application/json": { schema: z.object({ data: z.object({ assetId: uuid, status: z.enum(["pending_upload", "queued", "processing", "ready", "quarantined", "failed", "deleting"]), kind: z.enum(["document", "image", "audio"]), filename: z.string(), declaredMimeType: z.string(), detectedMimeType: z.string().nullable(), bytes: z.number().nullable(), createdAt: z.string() }) }) } } },
      401: { description: "Authentication required.", content: { "application/json": { schema: errorSchema } } },
      404: { description: "Asset not found.", content: { "application/json": { schema: errorSchema } } },
      503: { description: "Storage unavailable.", content: { "application/json": { schema: errorSchema } } },
    },
  });
  app.openapi(statusRoute, async (context) => {
    if (!service) return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is not configured.");
    try {
      const params = context.req.valid("param");
      const result = await service.getAssetStatus(authorization(context, config, params.workspaceId), params.assetId);
      context.header("cache-control", "private, no-store");
      return context.json({ data: result }, 200);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        return errorResponse(context, detail.status, detail.code, detail.message);
      }
      return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is temporarily unavailable.");
    }
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/workspaces/{workspaceId}/assets/{assetId}",
    request: { params: assetParams, query: emptyQuery },
    security: [{ bearerAuth: [] }],
    responses: {
      202: { description: "Deletion queued; signed access is blocked immediately.", content: { "application/json": { schema: z.object({ data: z.object({ assetId: uuid, status: z.literal("deleting") }) }) } } },
      401: { description: "Authentication required.", content: { "application/json": { schema: errorSchema } } },
      404: { description: "Asset not found.", content: { "application/json": { schema: errorSchema } } },
      503: { description: "Deletion queue unavailable.", content: { "application/json": { schema: errorSchema } } },
    },
  });
  app.openapi(deleteRoute, async (context) => {
    if (!service) return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is not configured.");
    try {
      const params = context.req.valid("param");
      const result = await service.deleteAsset(authorization(context, config, params.workspaceId), params.assetId);
      context.header("cache-control", "private, no-store");
      return context.json({ data: result }, 202);
    } catch (error) {
      if (error instanceof StorageServiceError) {
        const detail = statusFor(error);
        return errorResponse(context, detail.status, detail.code, detail.message);
      }
      return errorResponse(context, 503, "STORAGE_UNAVAILABLE", "Private storage is temporarily unavailable.");
    }
  });
}

export async function readBoundedUpload(request: Request, maxBytes: number, timeoutMs = UPLOAD_READ_TIMEOUT_MS): Promise<Uint8Array> {
  if (!request.body) throw new Error("UPLOAD_SIZE_LIMIT");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error("UPLOAD_READ_TIMEOUT")), timeoutMs);
    timeout.unref?.();
  });
  try {
    while (true) {
      const item = await Promise.race([reader.read(), deadline]);
      if (item.done) break;
      size += item.value.byteLength;
      if (size > maxBytes) throw new Error("UPLOAD_SIZE_LIMIT");
      chunks.push(item.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
