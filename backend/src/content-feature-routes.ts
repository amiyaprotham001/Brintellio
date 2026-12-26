import { createHash } from "node:crypto";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "./auth.js";
import type { AppConfig } from "./config.js";
import type { AppEnv } from "./types.js";

const identifier = z.string().trim().min(1).max(512).refine((value) => value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/.test(value));
const cursor = z.string().min(1).max(2048);
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
});
const progressBody = z.object({
  positionSeconds: z.number().finite().min(0).max(1_800_000),
  durationSeconds: z.number().finite().positive().max(1_800_000).nullable(),
  completed: z.boolean(),
}).strict().refine((value) => value.durationSeconds === null || value.positionSeconds <= value.durationSeconds)
  .refine((value) => !value.completed || value.durationSeconds === null || value.positionSeconds === value.durationSeconds);
const documentUploadBody = z.object({ name: z.string().trim().min(1).max(255), mime: z.string().trim().min(1).max(120), size: z.number().int().positive().max(25 * 1024 * 1024) }).strict();
const completeUploadBody = z.object({ uploadToken: z.string().min(1).max(4096) }).strict();
const alertCreateBody = z.object({
  name: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(120).nullable().optional(),
  keywords: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  sourceIds: z.array(identifier).max(100).optional(),
  scheduleId: identifier.optional(),
  timeZone: z.string().trim().min(1).max(80).optional(),
}).strict().refine((value) => (value.topic?.length ?? 0) > 0 || (value.keywords?.length ?? 0) > 0);
const alertPatchBody = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  topic: z.string().trim().max(120).nullable().optional(),
  keywords: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  sourceIds: z.array(identifier).max(100).optional(),
  scheduleId: identifier.optional(),
  timeZone: z.string().trim().min(1).max(80).optional(),
  status: z.enum(["active", "paused"]).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const preferencesBody = z.object({ preferences: z.array(z.object({ id: identifier, enabled: z.boolean() }).strict()).max(100) }).strict()
  .refine(({ preferences }) => new Set(preferences.map(({ id }) => id)).size === preferences.length);
const documentSearchQuery = z.object({ q: z.string().trim().min(1).max(200) }).strict();
const documentViewerQuery = z.object({ page: z.coerce.number().int().min(1).max(10_000) }).strict();
const audioLibraryQuery = z.object({ q: z.string().trim().max(200).optional(), cursor: cursor.optional() }).strict();
const sourceDirectoryQuery = z.object({ q: z.string().trim().max(200).optional(), type: z.string().trim().max(80).optional(), cursor: cursor.optional() }).strict();
const documentListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(["awaiting_upload", "uploaded", "queued", "processing", "ready", "failed", "delete_requested", "deleted"]).optional(),
  mimeType: z.string().trim().max(120).optional(),
  cursor: cursor.optional(),
}).strict();
const discoverQuery = z.object({
  q: z.string().trim().max(200).optional(), topic: z.string().trim().max(100).optional(),
  source: z.string().trim().max(120).optional(), from: calendarDate.optional(), to: calendarDate.optional(),
  sort: z.enum(["recent", "relevance"]).optional(), relevance: z.coerce.number().finite().min(0).max(100).optional(), cursor: cursor.optional(),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);
const digestQuery = z.object({
  q: z.string().trim().max(200).optional(), topic: z.string().trim().max(100).optional(),
  source: z.string().trim().max(120).optional(), from: calendarDate.optional(), to: calendarDate.optional(),
  groupBy: z.enum(["none", "day", "week"]).optional(), cursor: cursor.optional(),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);
const topicQuery = z.object({
  q: z.string().trim().max(200).optional(), source: z.string().trim().max(120).optional(),
  from: calendarDate.optional(), to: calendarDate.optional(), sort: z.enum(["recent", "relevance"]).optional(), cursor: cursor.optional(),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);
const emptyQuery = z.object({}).strict();

export type ContentFeatureOperation =
  | "sources.list"
  | "discover.list" | "discover.topic" | "discover.follow" | "discover.unfollow" | "discover.article"
  | "digest.list"
  | "documents.capabilities" | "documents.list" | "documents.upload" | "documents.completeUpload" | "documents.retry" | "documents.remove"
  | "documents.viewer" | "documents.search" | "documents.content" | "documents.download"
  | "documents.chat.capabilities" | "documents.chat.create" | "documents.chat.conversation" | "documents.chat.task" | "documents.chat.retry"
  | "audio.library"
  | "alerts.read" | "alerts.create" | "alerts.update" | "alerts.remove" | "alerts.preferences";

export type ContentFeatureRequest = {
  operation: ContentFeatureOperation;
  actorId: string;
  accessToken: string;
  resourceId?: string;
  query: Record<string, string>;
  body?: unknown;
  idempotencyKey: string;
  signal: AbortSignal;
};

export type AlertCreateInput = {
  name: string;
  topic?: string | null;
  keywords?: string[];
  sourceIds?: string[];
  scheduleId?: string;
  timeZone?: string;
};
export type AlertPatchInput = Partial<AlertCreateInput> & { status?: "active" | "paused" };

export type ContentFeatureReply = { status?: number; body: unknown; headers?: Record<string, string> };
export type ContentFeatureAdapter = (request: ContentFeatureRequest) => Promise<unknown | ContentFeatureReply>;

export type OwnedAudioAsset = { workspaceId: string; kind: string; privacy: string; status: string; durationSeconds: number | null };
export type AudioProgress = z.infer<typeof progressBody>;
export type ContentFeaturePersistence = {
  resolveOwnedAudioAsset(actorId: string, accessToken: string, assetId: string): Promise<OwnedAudioAsset | null>;
  saveAudioProgress(actorId: string, accessToken: string, assetId: string, workspaceId: string, progress: AudioProgress): Promise<void>;
  listAudioLibrary?(actorId: string, accessToken: string, query: Record<string, string>): Promise<unknown>;
  listAlerts?(actorId: string, accessToken: string): Promise<unknown>;
  createAlert?(actorId: string, accessToken: string, input: AlertCreateInput): Promise<unknown>;
  updateAlert?(actorId: string, accessToken: string, alertId: string, input: AlertPatchInput): Promise<unknown | null>;
  removeAlert?(actorId: string, accessToken: string, alertId: string): Promise<boolean>;
  listAlertPreferences?(actorId: string, accessToken: string): Promise<unknown>;
  updateAlertPreferences?(actorId: string, accessToken: string, preferences: Array<{ id: string; enabled: boolean }>): Promise<unknown>;
};

export type ContentFeatureDependencies = {
  adapters?: Partial<Record<ContentFeatureOperation, ContentFeatureAdapter>>;
  persistence?: ContentFeaturePersistence;
};

function accessToken(context: Context<AppEnv>) {
  return /^Bearer\s+([^\s]+)$/i.exec(context.req.header("authorization") ?? "")?.[1] ?? "";
}

function apiError(context: Context<AppEnv>, status: 400 | 404 | 409 | 413 | 503, code: string, message: string) {
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status);
}

function alertPersistenceError(context: Context<AppEnv>, error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code === "ALERT_NOT_FOUND") return apiError(context, 404, code, "The alert was not found.");
  if (code === "ALERT_TIME_ZONE_INVALID" || code === "ALERT_SCHEDULE_INVALID") return apiError(context, 400, "INVALID_ALERT_SCHEDULE", "Choose a supported schedule and IANA time zone.");
  if (code === "ALERT_SCHEDULER_UNAVAILABLE" || code === "ALERT_FILTER_UNAVAILABLE") {
    return apiError(context, 409, "ALERT_MONITORING_UNAVAILABLE", "Alert configuration can be saved while paused; monitoring is not configured.");
  }
  return apiError(context, 503, "ALERTS_UNAVAILABLE", "Alert configuration could not be saved.");
}

function invalid(context: Context<AppEnv>) {
  return apiError(context, 400, "INVALID_REQUEST", "The request does not match the supported feature contract.");
}

function query(context: Context<AppEnv>, schema: z.ZodType): Record<string, string> | null {
  const params = new URL(context.req.url).searchParams;
  const values: Record<string, string> = {};
  for (const key of new Set(params.keys())) {
    if (params.getAll(key).length !== 1) return null;
    values[key] = params.get(key) ?? "";
  }
  const parsed = schema.safeParse(values);
  if (!parsed.success) return null;
  return Object.fromEntries(Object.entries(parsed.data as Record<string, unknown>).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]));
}

async function jsonBody(context: Context<AppEnv>, schema: z.ZodType): Promise<{ ok: true; value: unknown } | { ok: false }> {
  if (!context.req.header("content-type")?.toLowerCase().startsWith("application/json")) return { ok: false };
  try {
    const length = Number(context.req.header("content-length"));
    if (Number.isFinite(length) && length > 256 * 1024) return { ok: false };
    const value: unknown = await context.req.json();
    if (JSON.stringify(value).length > 256 * 1024) return { ok: false };
    const parsed = schema.safeParse(value);
    return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

function validResourceId(value: string | undefined) {
  return identifier.safeParse(value).success;
}

function requestKey(context: Context<AppEnv>, operation: ContentFeatureOperation, body: unknown) {
  const supplied = context.req.header("idempotency-key");
  if (supplied && /^[A-Za-z0-9._:-]{1,160}$/.test(supplied)) return supplied;
  const material = `${context.get("actor").id}\n${operation}\n${context.req.path}\n${JSON.stringify(body ?? null)}`;
  return createHash("sha256").update(material).digest("hex");
}

function mapReply(context: Context<AppEnv>, value: unknown) {
  if (value instanceof Response) {
    if (value.status >= 300 && value.status < 400) return apiError(context, 503, "FEATURE_RESPONSE_INVALID", "The feature provider returned an unsafe redirect.");
    const headers = new Headers(value.headers);
    headers.delete("location");
    headers.delete("set-cookie");
    headers.set("cache-control", "private, no-store");
    return new Response(value.body, { status: value.status, headers });
  }
  const reply = value && typeof value === "object" && "body" in value
    ? value as ContentFeatureReply
    : { body: value };
  const status = reply.status ?? 200;
  if (status === 204 || status === 304) return new Response(null, { status });
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" });
  for (const [name, header] of Object.entries(reply.headers ?? {})) {
    if (["content-type", "content-disposition", "accept-ranges", "content-range"].includes(name.toLowerCase())) headers.set(name, header);
  }
  return new Response(JSON.stringify(reply.body), { status, headers });
}

async function invoke(context: Context<AppEnv>, dependencies: ContentFeatureDependencies, operation: ContentFeatureOperation, input: { resourceId?: string; query?: Record<string, string>; body?: unknown }) {
  const suppliedKey = context.req.header("idempotency-key");
  if (suppliedKey && !/^[A-Za-z0-9._:-]{1,160}$/.test(suppliedKey)) return invalid(context);
  const handler = dependencies.adapters?.[operation];
  if (!handler) return apiError(context, 503, "FEATURE_UNAVAILABLE", "This feature is not connected to a registered provider or worker.");
  try {
    const result = await handler({
      operation,
      actorId: context.get("actor").id,
      accessToken: accessToken(context),
      ...(input.resourceId ? { resourceId: input.resourceId } : {}),
      query: input.query ?? {},
      ...(input.body === undefined ? {} : { body: input.body }),
      idempotencyKey: requestKey(context, operation, input.body),
      signal: context.req.raw.signal,
    });
    if (result === null || result === undefined) return apiError(context, 503, "FEATURE_RESPONSE_INVALID", "The feature provider did not return a valid response.");
    return mapReply(context, result);
  } catch {
    return apiError(context, 503, "FEATURE_UNAVAILABLE", "This feature is temporarily unavailable.");
  }
}

function safeIdParam(context: Context<AppEnv>, name: string) {
  const value = context.req.param(name);
  return validResourceId(value) ? value : null;
}

function installProtectedPaths(app: OpenAPIHono<AppEnv>, config: AppConfig, fetcher: typeof fetch, verifier?: TokenVerifier) {
  const paths = ["/api/v1/sources", "/api/v1/discover", "/api/v1/discover/*", "/api/v1/digests", "/api/v1/topics/*", "/api/v1/articles/*", "/api/v1/documents", "/api/v1/documents/*", "/api/v1/audio/*", "/api/v1/alerts", "/api/v1/alerts/*"];
  const noStore: MiddlewareHandler<AppEnv> = async (context, next) => {
    context.header("cache-control", "private, no-store");
    await next();
  };
  for (const path of paths) {
    app.use(path, noStore);
    app.use(path, createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config, fetcher)));
  }
}

/** Register owner-scoped, provider-backed product routes without modifying shared app wiring. */
export function registerContentFeatureRoutes(
  app: OpenAPIHono<AppEnv>,
  config: AppConfig,
  fetcher: typeof fetch,
  dependencies: ContentFeatureDependencies = {},
  verifier?: TokenVerifier,
) {
  app.use("/api/v1/sources", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/discover", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/discover/*", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/digests", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/topics/*", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/articles/*", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/documents", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/documents/*", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/audio/*", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/alerts", bodyLimit({ maxSize: 256 * 1024 }));
  app.use("/api/v1/alerts/*", bodyLimit({ maxSize: 256 * 1024 }));
  installProtectedPaths(app, config, fetcher, verifier);

  app.get("/api/v1/sources", async (context) => {
    const filters = query(context, sourceDirectoryQuery);
    return filters ? invoke(context, dependencies, "sources.list", { query: filters }) : invalid(context);
  });
  app.get("/api/v1/discover", async (context) => {
    const filters = query(context, discoverQuery);
    return filters ? invoke(context, dependencies, "discover.list", { query: filters }) : invalid(context);
  });
  app.get("/api/v1/digests", async (context) => {
    const filters = query(context, digestQuery);
    return filters ? invoke(context, dependencies, "digest.list", { query: filters }) : invalid(context);
  });
  app.get("/api/v1/topics/:topicId", async (context) => {
    const topicId = safeIdParam(context, "topicId");
    const filters = query(context, topicQuery);
    return topicId && filters ? invoke(context, dependencies, "discover.topic", { resourceId: topicId, query: filters }) : invalid(context);
  });
  app.post("/api/v1/topics/:topicId/follow", async (context) => {
    const topicId = safeIdParam(context, "topicId");
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, emptyQuery);
    return topicId && body.ok ? invoke(context, dependencies, "discover.follow", { resourceId: topicId, body: body.value }) : invalid(context);
  });
  app.delete("/api/v1/topics/:topicId/follow", async (context) => {
    const topicId = safeIdParam(context, "topicId");
    return topicId && query(context, emptyQuery) ? invoke(context, dependencies, "discover.unfollow", { resourceId: topicId }) : invalid(context);
  });
  app.get("/api/v1/articles/:articleId", async (context) => {
    const articleId = safeIdParam(context, "articleId");
    const params = query(context, emptyQuery);
    return articleId && params ? invoke(context, dependencies, "discover.article", { resourceId: articleId }) : invalid(context);
  });

  app.get("/api/v1/documents/capabilities", (context) => query(context, emptyQuery)
    ? invoke(context, dependencies, "documents.capabilities", {})
    : invalid(context));
  app.get("/api/v1/documents", async (context) => {
    const filters = query(context, documentListQuery);
    return filters ? invoke(context, dependencies, "documents.list", { query: filters }) : invalid(context);
  });
  app.post("/api/v1/documents/upload", async (context) => {
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, documentUploadBody);
    return body.ok ? invoke(context, dependencies, "documents.upload", { body: body.value }) : invalid(context);
  });
  app.post("/api/v1/documents/:documentId/complete-upload", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, completeUploadBody);
    return documentId && body.ok ? invoke(context, dependencies, "documents.completeUpload", { resourceId: documentId, body: body.value }) : invalid(context);
  });
  app.post("/api/v1/documents/:documentId/retry", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    const params = query(context, emptyQuery);
    return documentId && params ? invoke(context, dependencies, "documents.retry", { resourceId: documentId }) : invalid(context);
  });
  app.delete("/api/v1/documents/:documentId", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    const params = query(context, emptyQuery);
    return documentId && params ? invoke(context, dependencies, "documents.remove", { resourceId: documentId }) : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/viewer", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    const params = query(context, documentViewerQuery);
    return documentId && params ? invoke(context, dependencies, "documents.viewer", { resourceId: documentId, query: params }) : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/search", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    const params = query(context, documentSearchQuery);
    return documentId && params ? invoke(context, dependencies, "documents.search", { resourceId: documentId, query: params }) : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/content", (context) => {
    const documentId = safeIdParam(context, "documentId");
    return documentId && query(context, emptyQuery) ? invoke(context, dependencies, "documents.content", { resourceId: documentId }) : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/download", (context) => {
    const documentId = safeIdParam(context, "documentId");
    return documentId && query(context, emptyQuery) ? invoke(context, dependencies, "documents.download", { resourceId: documentId }) : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/chat", (context) => {
    const documentId = safeIdParam(context, "documentId");
    return documentId && query(context, emptyQuery) ? invoke(context, dependencies, "documents.chat.capabilities", { resourceId: documentId }) : invalid(context);
  });
  app.post("/api/v1/documents/:documentId/chat", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    if (!query(context, emptyQuery)) return invalid(context);
    const schema = z.object({ message: z.string().trim().min(1).max(20_000), conversationId: identifier.optional(), clientRequestId: z.string().min(1).max(160) }).strict();
    const body = await jsonBody(context, schema);
    return documentId && body.ok ? invoke(context, dependencies, "documents.chat.create", { resourceId: documentId, body: body.value }) : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/chat/:conversationId", (context) => {
    const documentId = safeIdParam(context, "documentId");
    const conversationId = safeIdParam(context, "conversationId");
    const params = query(context, emptyQuery);
    return documentId && conversationId && params
      ? invoke(context, dependencies, "documents.chat.conversation", { resourceId: documentId, query: { conversationId } })
      : invalid(context);
  });
  app.get("/api/v1/documents/:documentId/chat/tasks/:taskId", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    const taskId = safeIdParam(context, "taskId");
    const params = query(context, z.object({ conversationId: z.string().max(512) }).strict());
    return documentId && taskId && params ? invoke(context, dependencies, "documents.chat.task", { resourceId: documentId, query: { ...params, taskId } }) : invalid(context);
  });
  app.post("/api/v1/documents/:documentId/chat/tasks/:taskId/retry", async (context) => {
    const documentId = safeIdParam(context, "documentId");
    const taskId = safeIdParam(context, "taskId");
    const body = await jsonBody(context, z.object({ clientRequestId: z.string().min(1).max(160) }).strict());
    return documentId && taskId && body.ok ? invoke(context, dependencies, "documents.chat.retry", { resourceId: documentId, query: { taskId }, body: body.value }) : invalid(context);
  });

  app.get("/api/v1/audio/library", async (context) => {
    const filters = query(context, audioLibraryQuery);
    if (!filters) return invalid(context);
    if (dependencies.adapters?.["audio.library"]) return invoke(context, dependencies, "audio.library", { query: filters });
    if (!dependencies.persistence?.listAudioLibrary) return apiError(context, 503, "AUDIO_LIBRARY_UNAVAILABLE", "The audio library service is not configured.");
    try {
      const result = await dependencies.persistence.listAudioLibrary(context.get("actor").id, accessToken(context), filters);
      return mapReply(context, result);
    } catch {
      return apiError(context, 503, "AUDIO_LIBRARY_UNAVAILABLE", "The audio library could not be loaded.");
    }
  });
  app.put("/api/v1/audio/history/:audioId", async (context) => {
    const audioId = safeIdParam(context, "audioId");
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, progressBody);
    if (!audioId || !body.ok) return invalid(context);
    if (!dependencies.persistence) return apiError(context, 503, "AUDIO_PROGRESS_UNAVAILABLE", "Listening progress storage is not configured.");
    try {
      const actorId = context.get("actor").id;
      const token = accessToken(context);
      const asset = await dependencies.persistence.resolveOwnedAudioAsset(actorId, token, audioId);
      if (!asset || asset.kind !== "audio" || asset.privacy !== "private" || asset.status !== "ready") return apiError(context, 404, "AUDIO_NOT_FOUND", "The audio asset was not found.");
      const progress = body.value as AudioProgress;
      if (asset.durationSeconds !== null && (progress.positionSeconds > asset.durationSeconds || (progress.durationSeconds !== null && progress.durationSeconds !== asset.durationSeconds))) return invalid(context);
      await dependencies.persistence.saveAudioProgress(actorId, token, audioId, asset.workspaceId, progress);
      context.header("cache-control", "private, no-store");
      return context.json({ data: { id: audioId, positionSeconds: progress.completed && progress.durationSeconds !== null ? progress.durationSeconds : progress.positionSeconds, durationSeconds: progress.durationSeconds ?? asset.durationSeconds, completed: progress.completed } }, 200);
    } catch {
      return apiError(context, 503, "AUDIO_PROGRESS_UNAVAILABLE", "Listening progress could not be saved.");
    }
  });

  app.get("/api/v1/alerts", async (context) => {
    if (!query(context, emptyQuery)) return invalid(context);
    if (dependencies.adapters?.["alerts.read"]) return invoke(context, dependencies, "alerts.read", {});
    if (!dependencies.persistence?.listAlerts) return apiError(context, 503, "ALERTS_UNAVAILABLE", "Alert configuration storage is not available.");
    try {
      const result = await dependencies.persistence.listAlerts(context.get("actor").id, accessToken(context));
      return mapReply(context, result);
    } catch {
      return apiError(context, 503, "ALERTS_UNAVAILABLE", "Alert configuration could not be loaded.");
    }
  });
  app.post("/api/v1/alerts", async (context) => {
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, alertCreateBody);
    if (!body.ok) return invalid(context);
    if (dependencies.adapters?.["alerts.create"]) return invoke(context, dependencies, "alerts.create", { body: body.value });
    if (!dependencies.persistence?.createAlert) return apiError(context, 503, "ALERTS_UNAVAILABLE", "Alert configuration storage is not available.");
    try {
      const alert = await dependencies.persistence.createAlert(context.get("actor").id, accessToken(context), body.value as AlertCreateInput);
      return mapReply(context, { status: 201, body: { data: { alert } } });
    } catch (error) { return alertPersistenceError(context, error); }
  });
  app.patch("/api/v1/alerts/preferences", async (context) => {
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, preferencesBody);
    if (!body.ok) return invalid(context);
    if (dependencies.adapters?.["alerts.preferences"]) return invoke(context, dependencies, "alerts.preferences", { body: body.value });
    if (!dependencies.persistence?.updateAlertPreferences) return apiError(context, 503, "ALERTS_UNAVAILABLE", "Notification preferences are not available.");
    try {
      const values = body.value as z.infer<typeof preferencesBody>;
      return mapReply(context, await dependencies.persistence.updateAlertPreferences(context.get("actor").id, accessToken(context), values.preferences));
    } catch (error) { return alertPersistenceError(context, error); }
  });
  app.patch("/api/v1/alerts/:alertId", async (context) => {
    const alertId = safeIdParam(context, "alertId");
    if (!query(context, emptyQuery)) return invalid(context);
    const body = await jsonBody(context, alertPatchBody);
    if (!alertId || !body.ok) return invalid(context);
    if (dependencies.adapters?.["alerts.update"]) return invoke(context, dependencies, "alerts.update", { resourceId: alertId, body: body.value });
    if (!dependencies.persistence?.updateAlert) return apiError(context, 503, "ALERTS_UNAVAILABLE", "Alert configuration storage is not available.");
    try {
      const alert = await dependencies.persistence.updateAlert(context.get("actor").id, accessToken(context), alertId, body.value as AlertPatchInput);
      return alert ? mapReply(context, { body: { data: { alert } } }) : apiError(context, 404, "ALERT_NOT_FOUND", "The alert was not found.");
    } catch (error) { return alertPersistenceError(context, error); }
  });
  app.delete("/api/v1/alerts/:alertId", async (context) => {
    const alertId = safeIdParam(context, "alertId");
    const params = query(context, emptyQuery);
    if (!alertId || !params) return invalid(context);
    if (dependencies.adapters?.["alerts.remove"]) return invoke(context, dependencies, "alerts.remove", { resourceId: alertId });
    if (!dependencies.persistence?.removeAlert) return apiError(context, 503, "ALERTS_UNAVAILABLE", "Alert configuration storage is not available.");
    try {
      const removed = await dependencies.persistence.removeAlert(context.get("actor").id, accessToken(context), alertId);
      return removed ? context.body(null, 204) : apiError(context, 404, "ALERT_NOT_FOUND", "The alert was not found.");
    } catch (error) { return alertPersistenceError(context, error); }
  });
}
