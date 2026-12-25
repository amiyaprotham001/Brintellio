import { z } from "@hono/zod-openapi";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AiGatewayError, type AiGateway } from "./ai-gateway.js";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "./auth.js";
import type { AppConfig } from "./config.js";
import type { AppEnv } from "./types.js";

const uuid = z.string().uuid();
const cursor = z.string().min(1).max(512).optional();
const taskStatuses = ["submitted", "queued", "running", "retrieving_sources", "analyzing_evidence", "preparing_report", "completed", "completed_with_limitations", "failed", "cancelled"] as const;
const verificationStatuses = ["queued", "running", "completed", "completed_with_limitations", "failed", "cancelled"] as const;
const contextTypes = ["general", "documents", "articles", "research"] as const;
const resourceTypes = ["article", "document", "research", "topic"] as const;
const isNavigableId = (value: string) => {
  if (!value.trim() || value === "." || value === ".." || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try { encodeURIComponent(value); return true; } catch { return false; }
};
const researchTaskId = z.string().min(1).max(200).refine(isNavigableId);
const verificationTaskId = z.string().min(1).max(200).refine((value) => value === value.trim() && value !== "." && value !== ".." && !/[\u0000-\u001f\u007f]/.test(value));
const featureResourceId = z.string().min(1).max(200).refine(isNavigableId);
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const historyStatuses = [...taskStatuses, "searching", "analyzing", "synthesizing"] as const;
const researchQuery = z.object({ q: z.string().max(200).optional(), status: z.enum(historyStatuses).optional(), from: calendarDate.optional(), to: calendarDate.optional(), cursor: cursor }).strict().refine((value) => !value.from || !value.to || value.from <= value.to);
const verificationQuery = z.object({ cursor }).strict();
const assistantConversationsQuery = z.object({ q: z.string().max(200).optional(), cursor }).strict();
const assistantTaskQuery = z.object({ conversationId: featureResourceId }).strict();
const translationQuery = z.object({ q: z.string().max(200).optional(), cursor }).strict();

const idempotencyHeader = z.string().uuid();
export type VerifiedTranslationCapabilities = {
  enabled: true;
  languages: { code: string; label: string }[];
  autoDetect: boolean;
  simplificationStyles: { code: string; label: string }[];
  maxInputCharacters: number;
};
const researchBody = z.object({
  question: z.string().trim().min(20).max(2_000),
  scope: z.object({
    topic: z.string().trim().max(120).optional(),
    resourceTypes: z.array(z.enum(["web", "academic"])).max(2).optional(),
    since: calendarDate.optional(),
    until: calendarDate.optional(),
  }).strict().optional(),
  depth: z.enum(["quick", "standard", "detailed"]),
}).strict().superRefine((value, context) => {
  const scope = value.scope;
  if (scope?.since && scope.until && scope.since > scope.until) context.addIssue({ code: "custom", path: ["scope", "until"], message: "Start date must be on or before end date." });
  for (const [field, date] of [["since", scope?.since], ["until", scope?.until]] as const) {
    if (!date) continue;
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) context.addIssue({ code: "custom", path: ["scope", field], message: "Enter a valid calendar date." });
  }
});
const verificationBody = z.object({ claim: z.string().trim().min(10).max(2_000) }).strict();
const translationBody = z.object({
  text: z.string().min(1).max(100_000).refine((value) => value.trim().length > 0),
  sourceLanguage: z.string().trim().min(1).max(100),
  targetLanguage: z.string().trim().min(1).max(100),
  mode: z.enum(["translate", "simplify"]),
  style: z.string().trim().min(1).max(100).optional(),
}).strict().superRefine((value, context) => {
  if (value.mode === "simplify" && !value.style) context.addIssue({ code: "custom", path: ["style"], message: "A simplification style is required." });
  if (value.mode === "translate" && value.style !== undefined) context.addIssue({ code: "custom", path: ["style"], message: "Translation does not accept a simplification style." });
});
const contextRef = z.object({ type: z.enum(resourceTypes), id: z.string().trim().min(1).max(300), title: z.string().trim().min(1).max(500) }).strict();
const assistantConversationBody = z.object({ contextType: z.enum(contextTypes), contextRefs: z.array(contextRef).max(50).optional() }).strict();
const assistantMessageBody = z.object({
  content: z.string().trim().min(1).max(4_000),
  contextType: z.enum(contextTypes),
  contextRefs: z.array(contextRef).max(50),
  clientRequestId: uuid,
}).strict();
const retryBody = z.object({ clientRequestId: uuid }).strict();

export type AiFeatureListQuery = { q?: string; status?: string; from?: string; to?: string; cursor?: string };
// Implementations must scope every read/write by ownerId, persist idempotency before returning,
// and only expose submit methods when their corresponding durable worker is registered.
export type AiFeatureServices = {
  authorize(actorId: string, workspaceId: string | null): Promise<boolean>;
  submissionReadiness?: { research: boolean; verify: boolean };
  research?: {
    list(ownerId: string, query: AiFeatureListQuery): Promise<unknown>;
    get(ownerId: string, taskId: string): Promise<unknown | null>;
    submit(ownerId: string, requestId: string, input: z.infer<typeof researchBody>): Promise<unknown>;
    action(ownerId: string, taskId: string, action: "retry" | "cancel", requestId: string | null): Promise<unknown | null>;
  };
  verify?: {
    list(ownerId: string, pageCursor?: string): Promise<unknown>;
    get(ownerId: string, taskId: string): Promise<unknown | null>;
    submit(ownerId: string, requestId: string, input: z.infer<typeof verificationBody>): Promise<unknown>;
  };
  translate?: {
    capabilities: VerifiedTranslationCapabilities;
    list(ownerId: string, query: string, pageCursor?: string): Promise<unknown>;
    execute(ownerId: string, requestId: string, input: z.infer<typeof translationBody>): Promise<unknown>;
    get(ownerId: string, taskId: string): Promise<unknown | null>;
    cancel(ownerId: string, taskId: string): Promise<unknown | null>;
  };
  assistant?: {
    capabilities: { enabled: true; streaming: false; contexts: { type: typeof contextTypes[number]; label: string }[] };
    list(ownerId: string, query: string, pageCursor?: string): Promise<unknown>;
    get(ownerId: string, conversationId: string): Promise<unknown | null>;
    create(ownerId: string, requestId: string, input: z.infer<typeof assistantConversationBody>): Promise<unknown>;
    send(ownerId: string, conversationId: string, requestId: string, input: z.infer<typeof assistantMessageBody>): Promise<unknown>;
    task(ownerId: string, taskId: string, conversationId: string): Promise<unknown | null>;
    retry(ownerId: string, taskId: string, requestId: string, input: z.infer<typeof retryBody>): Promise<unknown | null>;
    cancel(ownerId: string, taskId: string, conversationId: string): Promise<unknown | null>;
  };
};

function err(context: Context<AppEnv>, status: 400 | 403 | 404 | 409 | 413 | 500 | 503, code: string, message: string) {
  context.header("cache-control", "private, no-store");
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status);
}

export class AiFeatureServiceError extends Error {
  constructor(readonly code: "IDEMPOTENCY_CONFLICT" | "REQUEST_IN_PROGRESS" | "ACCESS_DENIED", message: string = code) {
    super(message);
    this.name = "AiFeatureServiceError";
  }
}

const serviceErrors = new WeakMap<object, AiFeatureServiceError>();
const serviceFailures = new WeakSet<object>();

function unavailable(context: Context<AppEnv>, feature: string) {
  return err(context, 503, `${feature.toUpperCase()}_UNAVAILABLE`, `The ${feature} service is not configured with verified providers and workers.`);
}

function serviceFailure(context: Context<AppEnv>) {
  const error = serviceErrors.get(context);
  serviceErrors.delete(context);
  serviceFailures.delete(context);
  if (error?.code === "IDEMPOTENCY_CONFLICT") return err(context, 409, error.code, "This idempotency key was already used for a different request.");
  if (error?.code === "REQUEST_IN_PROGRESS") return err(context, 409, error.code, "A request with this idempotency key is still processing.");
  if (error?.code === "ACCESS_DENIED") return err(context, 403, error.code, "The requested resource is not available to this account.");
  return err(context, 503, "FEATURE_SERVICE_UNAVAILABLE", "The requested service is temporarily unavailable.");
}

function notFoundOrFailure(context: Context<AppEnv>, code: string, message: string) {
  return serviceErrors.has(context) || serviceFailures.has(context) ? serviceFailure(context) : err(context, 404, code, message);
}

function output<T extends z.ZodType>(context: Context<AppEnv>, schema: T, value: unknown, status: 200 | 201 | 202 = 200) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) return serviceFailure(context);
  context.header("cache-control", "private, no-store");
  return context.json(parsed.data, status);
}

async function guarded<T>(context: Context<AppEnv>, action: () => Promise<T>, fallback: T): Promise<T> {
  try { return await action(); } catch (error) {
    serviceFailures.add(context);
    if (error instanceof AiFeatureServiceError) serviceErrors.set(context, error);
    if (error instanceof AiGatewayError && ["DUPLICATE_REQUEST", "IDEMPOTENCY_CONFLICT"].includes(error.code)) {
      serviceErrors.set(context, new AiFeatureServiceError("IDEMPOTENCY_CONFLICT"));
    }
    return fallback;
  }
}

function parseQuery<T extends z.ZodType>(context: Context<AppEnv>, schema: T): z.infer<T> | null {
  const params = new URL(context.req.url).searchParams;
  const values: Record<string, string> = {};
  for (const key of new Set(params.keys())) {
    if (params.getAll(key).length !== 1) return null;
    values[key] = params.get(key) ?? "";
  }
  const parsed = schema.safeParse(values);
  return parsed.success ? parsed.data : null;
}

const researchHistoryItem = z.object({ id: researchTaskId, question: z.string().min(1).max(2_000), status: z.enum(taskStatuses), createdAt: z.string().datetime({ offset: true }), projectName: z.string().nullable().optional() }).strict();
const verifyHistoryItem = z.object({ id: verificationTaskId, claim: z.string().min(1).max(2_000), status: z.enum(verificationStatuses), createdAt: z.string().datetime({ offset: true }) }).strict();
const assistantSummary = z.object({ id: featureResourceId, title: z.string().min(1).max(300), updatedAt: z.string().datetime({ offset: true }) }).strict();
const translationHistoryItem = z.object({ id: featureResourceId, status: z.enum(["queued", "running", "completed", "failed", "cancelled"]), text: z.string().max(180), mode: z.enum(["translate", "simplify"]), createdAt: z.string().datetime({ offset: true }) }).strict();
const pageSchema = z.object({ data: z.array(researchHistoryItem), page: z.object({ nextCursor: z.string().nullable() }).strict() }).strict();
const verifyPageSchema = z.object({ data: z.object({ items: z.array(verifyHistoryItem) }).strict(), page: z.object({ nextCursor: z.string().nullable() }).strict() }).strict();
const assistantListSchema = z.object({ data: z.array(assistantSummary), page: z.object({ nextCursor: z.string().nullable() }).strict() }).strict();
const researchAcceptedSchema = z.object({ data: z.object({ taskId: researchTaskId, status: z.literal("queued") }).strict() }).strict();
const verifyAcceptedSchema = z.object({ data: z.object({ taskId: verificationTaskId, status: z.literal("queued") }).strict() }).strict();
const translationResultSchema = z.object({ data: z.object({ mode: z.enum(["translate", "simplify"]), output: z.string().min(1), sourceLanguage: z.string().nullable(), targetLanguage: z.string().min(1), style: z.string().nullable().optional() }).strict() }).strict();
const translationAcceptedSchema = z.object({ data: z.object({ id: featureResourceId, status: z.enum(["queued", "running", "completed", "failed", "cancelled"]), result: translationResultSchema.shape.data.nullable().optional(), actions: z.object({ retry: z.boolean(), cancel: z.boolean() }).strict().optional() }).strict() }).strict().refine((value) => value.data.status !== "completed" || Boolean(value.data.result), "Completed translation tasks require a result.");
const translationHistorySchema = z.object({ data: z.array(translationHistoryItem), page: z.object({ nextCursor: z.string().nullable() }).strict() }).strict();
const assistantCapabilitiesSchema = z.object({ data: z.object({ capabilities: z.object({ enabled: z.boolean(), streaming: z.boolean() }).strict(), contexts: z.array(z.object({ type: z.enum(contextTypes), label: z.string().min(1) }).strict()).min(1) }).strict() }).strict();
const assistantTaskAcceptedSchema = z.object({ data: z.object({ taskId: featureResourceId, conversationId: featureResourceId, status: z.enum(["queued", "running"]) }).strict() }).strict();
const assistantCitation = z.object({ resourceType: z.enum(resourceTypes), resourceId: z.string().min(1), title: z.string().min(1), excerpt: z.string().nullable().optional(), pageNumber: z.number().int().positive().nullable().optional(), pageReference: z.string().nullable().optional(), locator: z.string().nullable().optional() }).strict();
const assistantMessage = z.object({ id: z.string().min(1), role: z.literal("assistant"), content: z.string(), citations: z.array(assistantCitation).optional(), followUpPrompts: z.array(z.string().max(300)).optional() }).strict();
const assistantMessageResponseSchema = z.object({ data: z.object({ conversationId: featureResourceId, assistantMessage }).strict() }).strict();
const assistantStoredMessage = z.object({ id: z.string().min(1), role: z.enum(["user", "assistant"]), content: z.string(), citations: z.array(assistantCitation).optional(), followUpPrompts: z.array(z.string().max(300)).optional() }).strict();
const assistantContextRef = z.object({ type: z.enum(resourceTypes), id: z.string().min(1), title: z.string().min(1) }).strict();
const assistantConversation = z.object({
  id: featureResourceId, title: z.string().min(1).max(300), updatedAt: z.string().datetime({ offset: true }),
  contextType: z.enum(contextTypes), contextRefs: z.array(assistantContextRef).optional(), messages: z.array(assistantStoredMessage),
}).strict();
const researchTaskDetail = z.object({
  id: researchTaskId.optional(), taskId: researchTaskId.optional(), status: z.enum(taskStatuses),
  question: z.string().max(2_000).optional(), progress: z.object({ stage: z.enum(["retrieving_sources", "analyzing_evidence", "preparing_report"]).optional(), percent: z.number().finite().min(0).max(100).optional() }).strict().optional(),
  failureMessage: z.string().max(500).optional(), report: z.record(z.string(), z.unknown()).optional(), sources: z.array(z.record(z.string(), z.unknown())).optional(),
  actions: z.object({ retry: z.boolean(), cancel: z.boolean() }).strict().optional(), createdAt: z.string().optional(),
}).strict().refine((value) => Boolean(value.id || value.taskId));
const verificationTaskDetail = z.object({
  id: verificationTaskId, claim: z.string().max(2_000).optional(), status: z.enum(verificationStatuses), assessment: z.enum(["supported", "disputed", "mixed", "insufficient_information"]).nullable().optional(),
  confidence: z.enum(["moderate", "low", "not_assessed"]).nullable().optional(), confidenceMethod: z.string().max(1_000).nullable().optional(),
  summary: z.string().nullable().optional(), evidence: z.array(z.record(z.string(), z.unknown())).optional(), sources: z.array(z.record(z.string(), z.unknown())).optional(),
  uncertainty: z.array(z.string()).optional(), limitations: z.array(z.string()).optional(), result: z.record(z.string(), z.unknown()).optional(),
}).strict();
const assistantTaskDetail = z.object({ taskId: featureResourceId, conversationId: featureResourceId, status: z.enum(["queued", "running", "completed", "failed", "cancelled"]), assistantMessage: assistantMessage.optional(), actions: z.object({ retry: z.boolean(), cancel: z.boolean() }).strict().optional() }).strict().refine((value) => value.status !== "completed" || Boolean(value.assistantMessage));

function requiredKey(context: Context<AppEnv>) {
  const parsed = idempotencyHeader.safeParse(context.req.header("idempotency-key"));
  return parsed.success ? parsed.data : null;
}

export function registerAiFeatureRoutes(
  app: OpenAPIHono<AppEnv>,
  options: { config: AppConfig; verifier?: TokenVerifier; services?: AiFeatureServices; gateway?: AiGateway; translateCapabilities?: VerifiedTranslationCapabilities },
) {
  const auth = createAuthenticationMiddleware(options.verifier ?? createSupabaseTokenVerifier(options.config));
  for (const path of ["/api/v1/research", "/api/v1/research/*", "/api/v1/verify", "/api/v1/verify/*", "/api/v1/translate", "/api/v1/translate/*", "/api/v1/assistant/*"]) {
    app.use(path, async (_context, next) => { await next(); _context.header("cache-control", "private, no-store"); });
    app.use(path, auth);
    app.use(path, async (context, next) => {
      if (!services) return next();
      try {
        if (!await services.authorize(context.get("actor").id, null)) return err(context, 403, "ACCESS_DENIED", "The requested personal workspace is not available to this account.");
        await next();
      } catch { return serviceFailure(context); }
    });
  }
  for (const path of ["/api/v1/research", "/api/v1/verify", "/api/v1/translate", "/api/v1/assistant/*"]) {
    app.use(path, bodyLimit({ maxSize: 524_288, onError: (context) => err(context, 413, "BODY_TOO_LARGE", "The AI feature request exceeds the configured limit.") }));
  }
  const services = options.services;

  app.get("/api/v1/research/capabilities", (context) => output(context,
    z.object({ data: z.object({ enabled: z.boolean() }).strict() }).strict(),
    { data: { enabled: services?.submissionReadiness?.research === true && Boolean(services.research?.submit) } },
  ));
  app.get("/api/v1/verify/capabilities", (context) => output(context,
    z.object({ data: z.object({ enabled: z.boolean() }).strict() }).strict(),
    { data: { enabled: services?.submissionReadiness?.verify === true && Boolean(services.verify?.submit) } },
  ));

  app.get("/api/v1/research", async (context) => {
    const query = parseQuery(context, researchQuery);
    if (!query) return err(context, 400, "INVALID_QUERY", "The research history query is invalid.");
    const filters: AiFeatureListQuery = {
      ...(query.q ? { q: query.q.slice(0, 200) } : {}), ...(query.status ? { status: ({ searching: "retrieving_sources", analyzing: "analyzing_evidence", synthesizing: "preparing_report" } as Record<string, string>)[query.status] ?? query.status } : {}),
      ...(query.from ? { from: query.from } : {}), ...(query.to ? { to: query.to } : {}), ...(query.cursor ? { cursor: query.cursor } : {}),
    };
    if (!services?.research) return unavailable(context, "research");
    const value = await guarded(context, () => services.research!.list(context.get("actor").id, filters), null);
    return value === null ? serviceFailure(context) : output(context, pageSchema, value);
  });
  app.post("/api/v1/research", async (context) => {
    const key = requiredKey(context);
    if (!key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
    const body = researchBody.safeParse(await context.req.json().catch(() => null));
    if (!body.success) return err(context, 400, "INVALID_REQUEST", "The research request is invalid.");
    if (!services?.research) return unavailable(context, "research");
    const value = await guarded(context, () => services.research!.submit(context.get("actor").id, key, body.data), null);
    return value === null ? serviceFailure(context) : output(context, researchAcceptedSchema, value, 202);
  });
  app.get("/api/v1/research/:taskId", async (context) => {
    const id = context.req.param("taskId");
    if (!researchTaskId.safeParse(id).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
    if (!services?.research) return unavailable(context, "research");
    const value = await guarded(context, () => services.research!.get(context.get("actor").id, id), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The research task was not found.") : output(context, z.object({ data: researchTaskDetail }).strict(), { data: value });
  });
  for (const action of ["retry", "cancel"] as const) {
    app.post(`/api/v1/research/:taskId/${action}`, async (context) => {
      const id = context.req.param("taskId");
      if (!researchTaskId.safeParse(id).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
      const body = z.object(action === "retry" ? {} : { reason: z.literal("user_requested") }).strict().safeParse(await context.req.json().catch(() => null));
      if (!body.success) return err(context, 400, "INVALID_REQUEST", "The research action request is invalid.");
      const key = action === "retry" ? requiredKey(context) : null;
      if (action === "retry" && !key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
      if (!services?.research) return unavailable(context, "research");
      const value = await guarded(context, () => services.research!.action(context.get("actor").id, id, action, key), null);
      return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The research task was not found.") : output(context, z.object({ data: researchTaskDetail }).strict(), { data: value }, action === "retry" ? 202 : 200);
    });
  }

  app.get("/api/v1/verify", async (context) => {
    const query = parseQuery(context, verificationQuery);
    if (!query) return err(context, 400, "INVALID_QUERY", "The verification history query is invalid.");
    if (!services?.verify) return unavailable(context, "verify");
    const value = await guarded(context, () => services.verify!.list(context.get("actor").id, query.cursor), null);
    return value === null ? serviceFailure(context) : output(context, verifyPageSchema, value);
  });
  app.post("/api/v1/verify", async (context) => {
    const key = requiredKey(context);
    if (!key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
    const body = verificationBody.safeParse(await context.req.json().catch(() => null));
    if (!body.success) return err(context, 400, "INVALID_REQUEST", "The verification request is invalid.");
    if (!services?.verify) return unavailable(context, "verify");
    const value = await guarded(context, () => services.verify!.submit(context.get("actor").id, key, body.data), null);
    return value === null ? serviceFailure(context) : output(context, verifyAcceptedSchema, value, 202);
  });
  app.get("/api/v1/verify/:taskId", async (context) => {
    const id = context.req.param("taskId");
    if (!verificationTaskId.safeParse(id).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
    if (!services?.verify) return unavailable(context, "verify");
    const value = await guarded(context, () => services.verify!.get(context.get("actor").id, id), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The verification task was not found.") : output(context, z.object({ data: verificationTaskDetail }).strict(), { data: value });
  });

  app.get("/api/v1/translate/capabilities", (context) => {
    const capabilities = services?.translate?.capabilities ?? { enabled: false as const, languages: [], autoDetect: false, simplificationStyles: [], maxInputCharacters: 7_000 };
    return output(context, z.object({ data: z.object({ enabled: z.boolean(), languages: z.array(z.object({ code: z.string(), label: z.string() }).strict()), autoDetect: z.boolean(), simplificationStyles: z.array(z.object({ code: z.string(), label: z.string() }).strict()), maxInputCharacters: z.number().int().positive() }).strict() }).strict(), { data: capabilities });
  });
  app.get("/api/v1/translate", async (context) => {
    const query = parseQuery(context, translationQuery);
    if (!query) return err(context, 400, "INVALID_QUERY", "The translation history query is invalid.");
    if (!services?.translate) return unavailable(context, "translation");
    const value = await guarded(context, () => services.translate!.list(context.get("actor").id, query.q ?? "", query.cursor), null);
    return value === null ? serviceFailure(context) : output(context, translationHistorySchema, value);
  });
  app.post("/api/v1/translate", async (context) => {
    const key = requiredKey(context);
    if (!key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
    const body = translationBody.safeParse(await context.req.json().catch(() => null));
    if (!body.success) return err(context, 400, "INVALID_REQUEST", "The translation request is invalid.");
    const capabilities = services?.translate?.capabilities;
    if (!capabilities || !services?.translate) return unavailable(context, "translation");
    const caps = capabilities;
    if (body.data.text.length > caps.maxInputCharacters || !caps.languages.some((item) => item.code === body.data.targetLanguage)
      || (body.data.sourceLanguage === "auto" ? !caps.autoDetect : !caps.languages.some((item) => item.code === body.data.sourceLanguage))
      || (body.data.mode === "translate" && body.data.sourceLanguage !== "auto" && body.data.sourceLanguage === body.data.targetLanguage)
      || (body.data.mode === "simplify" && !caps.simplificationStyles.some((item) => item.code === body.data.style))) return err(context, 400, "UNSUPPORTED_TRANSLATION_OPTIONS", "The requested languages or style are not supported.");
    const value = await guarded(context, () => services.translate!.execute(context.get("actor").id, key, body.data), null);
    if (value === null) return serviceFailure(context);
    const responseSchema = translationResultSchema.or(translationAcceptedSchema);
    const parsed = responseSchema.safeParse(value);
    if (!parsed.success) return serviceFailure(context);
    if ("id" in parsed.data.data) return output(context, translationAcceptedSchema, parsed.data, 202);
    return output(context, translationResultSchema, parsed.data, 200);
  });
  app.get("/api/v1/translate/:taskId", async (context) => {
    const id = context.req.param("taskId");
    if (!researchTaskId.safeParse(id).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
    if (!services?.translate) return unavailable(context, "translation");
    const value = await guarded(context, () => services.translate!.get(context.get("actor").id, id), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The translation task was not found.") : output(context, translationAcceptedSchema, { data: value });
  });
  app.post("/api/v1/translate/:taskId/cancel", async (context) => {
    const id = context.req.param("taskId");
    if (!featureResourceId.safeParse(id).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
    const body = z.object({ reason: z.literal("user_requested") }).strict().safeParse(await context.req.json().catch(() => null));
    if (!body.success) return err(context, 400, "INVALID_REQUEST", "The translation cancellation request is invalid.");
    if (!services?.translate) return unavailable(context, "translation");
    const value = await guarded(context, () => services.translate!.cancel(context.get("actor").id, id), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The translation task was not found.") : output(context, translationAcceptedSchema, { data: value });
  });

  app.get("/api/v1/assistant/capabilities", (context) => {
    const capabilities = services?.assistant?.capabilities ?? { enabled: false, streaming: false as const, contexts: contextTypes.map((type) => ({ type, label: type })) };
    return output(context, assistantCapabilitiesSchema, { data: { capabilities: { enabled: capabilities.enabled, streaming: false }, contexts: capabilities.contexts } });
  });
  app.get("/api/v1/assistant/conversations", async (context) => {
    const query = parseQuery(context, assistantConversationsQuery);
    if (!query) return err(context, 400, "INVALID_QUERY", "The conversation query is invalid.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.list(context.get("actor").id, query.q ?? "", query.cursor), null);
    return value === null ? serviceFailure(context) : output(context, assistantListSchema, value);
  });
  app.post("/api/v1/assistant/conversations", async (context) => {
    const key = requiredKey(context);
    if (!key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
    const body = assistantConversationBody.safeParse(await context.req.json().catch(() => null));
    if (!body.success) return err(context, 400, "INVALID_REQUEST", "The conversation request is invalid.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.create(context.get("actor").id, key, body.data), null);
    return value === null ? serviceFailure(context) : output(context, z.object({ data: assistantConversation }).strict(), { data: value }, 201);
  });
  app.get("/api/v1/assistant/conversations/:conversationId", async (context) => {
    const id = context.req.param("conversationId");
    if (!featureResourceId.safeParse(id).success) return err(context, 400, "INVALID_CONVERSATION_ID", "The conversation identifier is invalid.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.get(context.get("actor").id, id), null);
    return value === null ? notFoundOrFailure(context, "CONVERSATION_NOT_FOUND", "The conversation was not found.") : output(context, z.object({ data: assistantConversation }).strict(), { data: value });
  });
  app.post("/api/v1/assistant/conversations/:conversationId/messages", async (context) => {
    const conversationId = context.req.param("conversationId");
    if (!featureResourceId.safeParse(conversationId).success) return err(context, 400, "INVALID_CONVERSATION_ID", "The conversation identifier is invalid.");
    const key = requiredKey(context);
    if (!key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
    const body = assistantMessageBody.safeParse(await context.req.json().catch(() => null));
    if (!body.success || body.data.clientRequestId !== key) return err(context, 400, "INVALID_REQUEST", "The assistant message request is invalid.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.send(context.get("actor").id, conversationId, key, body.data), null);
    if (value === null) return serviceFailure(context);
    const accepted = typeof value === "object" && value !== null && "data" in value && typeof (value as { data?: { taskId?: unknown } }).data?.taskId === "string";
    return output(context, accepted ? assistantTaskAcceptedSchema : assistantMessageResponseSchema, value, accepted ? 202 : 200);
  });
  app.get("/api/v1/assistant/tasks/:taskId", async (context) => {
    const taskId = context.req.param("taskId");
    if (!featureResourceId.safeParse(taskId).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
    const query = parseQuery(context, assistantTaskQuery);
    if (!query) return err(context, 400, "INVALID_QUERY", "A conversationId query parameter is required.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.task(context.get("actor").id, taskId, query.conversationId!), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The assistant task was not found.") : output(context, z.object({ data: assistantTaskDetail }).strict(), { data: value });
  });
  app.post("/api/v1/assistant/tasks/:taskId/retry", async (context) => {
    const taskId = context.req.param("taskId");
    if (!featureResourceId.safeParse(taskId).success) return err(context, 400, "INVALID_TASK_ID", "The task identifier is invalid.");
    const key = requiredKey(context);
    if (!key) return err(context, 400, "INVALID_IDEMPOTENCY_KEY", "A UUID Idempotency-Key header is required.");
    const body = retryBody.safeParse(await context.req.json().catch(() => null));
    if (!body.success || body.data.clientRequestId !== key) return err(context, 400, "INVALID_REQUEST", "The assistant retry request is invalid.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.retry(context.get("actor").id, taskId, key, body.data), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The assistant task was not found.") : output(context, assistantTaskAcceptedSchema, value, 202);
  });
  app.post("/api/v1/assistant/tasks/:taskId/cancel", async (context) => {
    const taskId = context.req.param("taskId");
    if (!featureResourceId.safeParse(taskId).success) return err(context, 400, "INVALID_TASK_ID", "The assistant task identifier is invalid.");
    const body = z.object({ reason: z.literal("user_requested"), conversationId: featureResourceId }).strict().safeParse(await context.req.json().catch(() => null));
    if (!body.success) return err(context, 400, "INVALID_REQUEST", "The assistant cancellation request is invalid.");
    if (!services?.assistant) return unavailable(context, "assistant");
    const value = await guarded(context, () => services.assistant!.cancel(context.get("actor").id, taskId, body.data.conversationId), null);
    return value === null ? notFoundOrFailure(context, "TASK_NOT_FOUND", "The assistant task was not found.") : output(context, z.object({ data: assistantTaskDetail }).strict(), { data: value });
  });

}
