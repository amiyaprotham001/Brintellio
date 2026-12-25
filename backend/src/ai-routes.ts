import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import type { Context } from "hono";
import { ByokService } from "./byok.js";
import { AiGateway, AiGatewayError } from "./ai-gateway.js";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "./auth.js";
import type { AppConfig } from "./config.js";
import type { AppEnv } from "./types.js";

const emptyQuery = z.object({}).strict();
const aiError = z.object({ error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }) }).strict();
const providerId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/);
const taskNames = ["classify", "extract", "summarize", "explain", "research_plan", "research_synthesis", "compare_sources", "extract_claims", "verify_claims", "verification_assessment", "translate", "assistant_reply", "assistant_chat", "document_qa", "generate_audio", "embeddings"] as const;

function errorResponse(context: Context<AppEnv>, status: number, code: string, message: string) {
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status as 400);
}

function gatewayStatus(error: AiGatewayError): number {
  if (error.code === "INVALID_REQUEST" || error.code === "INVALID_TASK_INPUT" || error.code === "SOURCE_REQUIRED") return 400;
  if (error.code === "CONTEXT_LIMIT") return 413;
  if (error.code === "BYOK_NOT_AVAILABLE" || error.code === "FORBIDDEN") return 403;
  if (error.code === "DUPLICATE_REQUEST" || error.code === "IDEMPOTENCY_CONFLICT") return 409;
  if (error.code === "PROVIDER_TIMEOUT") return 504;
  if (["PROVIDER_FAILURE", "INVALID_MODEL_OUTPUT", "INVALID_MODEL_CITATION", "INVALID_PROVIDER_USAGE"].includes(error.code)) return 502;
  if (error.code === "REQUEST_CANCELLED") return 400;
  return 503;
}

function byokError(context: Context<AppEnv>, error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "BYOK entitlement is unavailable") return errorResponse(context, 403, "BYOK_NOT_AVAILABLE", "Personal provider keys are not available for this account.");
  if (message === "Provider credential is invalid") return errorResponse(context, 400, "INVALID_PROVIDER_CREDENTIAL", message);
  if (message === "Provider credential is unavailable") return errorResponse(context, 404, "PROVIDER_CREDENTIAL_NOT_FOUND", message);
  return errorResponse(context, 503, "BYOK_UNAVAILABLE", "Personal provider key management is temporarily unavailable.");
}

export function registerAiRoutes(
  app: OpenAPIHono<AppEnv>,
  options: { config: AppConfig; gateway?: AiGateway; byok?: ByokService; verifier?: TokenVerifier },
) {
  app.use("/api/v1/ai/*", createAuthenticationMiddleware(options.verifier ?? createSupabaseTokenVerifier(options.config)));

  if (options.gateway) {
    const taskRequest = z.object({
      idempotencyKey: z.string().uuid(),
      workspaceId: z.string().uuid().nullable().default(null),
      task: z.enum(taskNames),
      input: z.unknown(),
      keyMode: z.enum(["platform", "byok"]).default("platform"),
      sourceVersions: z.array(z.string().min(1).max(300)).max(500).optional(),
    }).strict();
    const taskResponse = z.object({ data: z.object({ task: z.enum(taskNames), output: z.unknown(), cacheStatus: z.enum(["hit", "miss"]) }).strict() }).strict();
    const taskRoute = createRoute({
      method: "post",
      path: "/api/v1/ai/tasks",
      request: { query: emptyQuery, body: { content: { "application/json": { schema: taskRequest } }, required: true } },
      security: [{ bearerAuth: [] }],
      responses: {
        200: { description: "Validated AI task output.", content: { "application/json": { schema: taskResponse } } },
        400: { description: "Invalid AI task request.", content: { "application/json": { schema: aiError } } },
        401: { description: "Authentication required.", content: { "application/json": { schema: aiError } } },
        403: { description: "Task or BYOK permission denied.", content: { "application/json": { schema: aiError } } },
        409: { description: "Duplicate idempotency key.", content: { "application/json": { schema: aiError } } },
        413: { description: "Request or context exceeds configured limits.", content: { "application/json": { schema: aiError } } },
        502: { description: "Provider failure or invalid provider output.", content: { "application/json": { schema: aiError } } },
        504: { description: "Provider request timed out.", content: { "application/json": { schema: aiError } } },
        503: { description: "No verified model or AI service is available.", content: { "application/json": { schema: aiError } } },
      },
    });
    app.use("/api/v1/ai/tasks", bodyLimit({ maxSize: 524_288, onError: (context) => errorResponse(context, 413, "BODY_TOO_LARGE", "AI task request exceeds the configured limit.") }));
    app.openapi(taskRoute, async (context) => {
      const body = context.req.valid("json");
      try {
        const result = await options.gateway!.run({
          actorId: context.get("actor").id,
          workspaceId: body.workspaceId,
          requestId: body.idempotencyKey,
          task: body.task,
          input: body.input,
          keyMode: body.keyMode,
          ...(body.sourceVersions === undefined ? {} : { sourceVersions: body.sourceVersions }),
          signal: context.req.raw.signal,
        });
        return context.json({ data: { task: body.task, ...result } }, 200);
      } catch (error) {
        if (error instanceof AiGatewayError) return errorResponse(context, gatewayStatus(error), error.code, error.message);
        return errorResponse(context, 503, "AI_GATEWAY_UNAVAILABLE", "AI service is temporarily unavailable.");
      }
    });
  }

  if (options.byok) {
    const registerRoute = createRoute({
      method: "post",
      path: "/api/v1/ai/keys",
      request: { query: emptyQuery, body: { content: { "application/json": { schema: z.object({ providerId, key: z.string().min(16).max(8_192) }).strict() } }, required: true } },
      security: [{ bearerAuth: [] }],
      responses: {
        201: { description: "Credential metadata only; no secret is returned.", content: { "application/json": { schema: z.object({ data: z.object({ providerId, credentialVersion: z.number().int(), status: z.literal("active") }) }) } } },
        400: { description: "Credential could not be validated.", content: { "application/json": { schema: aiError } } },
        403: { description: "Pro plan required.", content: { "application/json": { schema: aiError } } },
      },
    });
    const keyParams = z.object({ providerId });
    const statusRoute = createRoute({
      method: "get",
      path: "/api/v1/ai/keys/{providerId}",
      request: { params: keyParams, query: emptyQuery },
      security: [{ bearerAuth: [] }],
      responses: { 200: { description: "Credential metadata only.", content: { "application/json": { schema: z.object({ data: z.object({ credential: z.object({ providerId, credentialVersion: z.number().int(), status: z.enum(["active", "revoked"]) }).nullable() }) }) } } } },
    });
    const revokeRoute = createRoute({
      method: "post",
      path: "/api/v1/ai/keys/{providerId}/revoke",
      request: { params: keyParams, query: emptyQuery },
      security: [{ bearerAuth: [] }],
      responses: { 204: { description: "Credential revoked." }, 401: { description: "Authentication required.", content: { "application/json": { schema: aiError } } } },
    });
    const deleteRoute = createRoute({
      method: "delete",
      path: "/api/v1/ai/keys/{providerId}",
      request: { params: keyParams, query: emptyQuery },
      security: [{ bearerAuth: [] }],
      responses: { 204: { description: "Credential deleted." }, 401: { description: "Authentication required.", content: { "application/json": { schema: aiError } } } },
    });
    app.use("/api/v1/ai/keys", bodyLimit({ maxSize: 16_384, onError: (context) => errorResponse(context, 413, "BODY_TOO_LARGE", "Credential request exceeds the configured limit.") }));
    app.openapi(registerRoute, async (context) => {
      const body = context.req.valid("json");
      try {
        const credential = await options.byok!.register(context.get("actor").id, body.providerId, body.key);
        return context.json({ data: credential }, 201);
      } catch (error) { return byokError(context, error); }
    });
    app.openapi(statusRoute, async (context) => {
      const { providerId: id } = context.req.valid("param");
      const credential = await options.byok!.status(context.get("actor").id, id);
      return context.json({ data: { credential } }, 200);
    });
    app.openapi(revokeRoute, async (context) => {
      const { providerId: id } = context.req.valid("param");
      try { await options.byok!.revoke(context.get("actor").id, id); }
      catch { return byokError(context, new Error("credential update failed")); }
      return context.body(null, 204);
    });
    app.openapi(deleteRoute, async (context) => {
      const { providerId: id } = context.req.valid("param");
      try { await options.byok!.delete(context.get("actor").id, id); }
      catch { return byokError(context, new Error("credential deletion failed")); }
      return context.body(null, 204);
    });
  }

  if (!options.gateway) {
    app.post("/api/v1/ai/tasks", (context) => errorResponse(context, 503, "AI_UNAVAILABLE", "AI provider and verified models are not configured."));
  }
  if (!options.byok) {
    app.post("/api/v1/ai/keys", (context) => errorResponse(context, 503, "BYOK_UNAVAILABLE", "Personal provider key management is not configured."));
    app.get("/api/v1/ai/keys/:providerId", (context) => errorResponse(context, 503, "BYOK_UNAVAILABLE", "Personal provider key management is not configured."));
    app.post("/api/v1/ai/keys/:providerId/revoke", (context) => errorResponse(context, 503, "BYOK_UNAVAILABLE", "Personal provider key management is not configured."));
    app.delete("/api/v1/ai/keys/:providerId", (context) => errorResponse(context, 503, "BYOK_UNAVAILABLE", "Personal provider key management is not configured."));
  }
}
