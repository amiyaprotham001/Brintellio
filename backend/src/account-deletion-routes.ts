import { createRoute, z } from "@hono/zod-openapi";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { AccountDeletionError } from "./account-deletion.js";
import { createAuthenticationMiddleware, createSupabaseTokenVerifier, type TokenVerifier } from "./auth.js";
import type { AppConfig } from "./config.js";
import type { AppEnv } from "./types.js";

const requestSchema = z.object({ confirmation: z.literal("DELETE MY ACCOUNT") }).strict();
const resultSchema = z.object({ data: z.object({ requestId: z.string().uuid(), status: z.string() }).strict() }).strict();
const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string(), requestId: z.string() }).strict() }).strict();

const deletionRoute = createRoute({
  method: "post",
  path: "/api/v1/account/deletion",
  request: { body: { content: { "application/json": { schema: requestSchema } } } },
  security: [{ bearerAuth: [] }],
  responses: {
    202: { description: "Account deletion has been queued.", content: { "application/json": { schema: resultSchema } } },
    400: { description: "The destructive action was not confirmed.", content: { "application/json": { schema: errorSchema } } },
    401: { description: "Authentication is required.", content: { "application/json": { schema: errorSchema } } },
    503: { description: "The deletion service is unavailable.", content: { "application/json": { schema: errorSchema } } },
  },
});

export type AccountDeletionRequester = {
  request(ownerId: string, accessToken: string): Promise<{ id: string; status: string }>;
};

function error(context: Context<AppEnv>, status: 400 | 401 | 503, code: string, message: string) {
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status);
}

export function registerAccountDeletionRoutes(
  app: OpenAPIHono<AppEnv>,
  config: AppConfig,
  service: AccountDeletionRequester | null,
  verifier?: TokenVerifier,
) {
  app.use("/api/v1/account/deletion", createAuthenticationMiddleware(verifier ?? createSupabaseTokenVerifier(config)));
  app.openapi(deletionRoute, async (context) => {
    if (!service) return error(context, 503, "ACCOUNT_DELETION_UNAVAILABLE", "Account deletion is temporarily unavailable.");
    const authorization = context.req.header("authorization") ?? "";
    const token = /^Bearer\s+([^\s]+)$/i.exec(authorization)?.[1];
    if (!token) return error(context, 401, "UNAUTHENTICATED", "A valid session is required.");
    try {
      const result = await service.request(context.get("actor").id, token);
      return context.json({ data: { requestId: result.id, status: result.status } }, 202);
    } catch (cause) {
      if (cause instanceof AccountDeletionError && cause.code === "ACCOUNT_DELETION_AUTH_REQUIRED") {
        return error(context, 401, "UNAUTHENTICATED", "A valid session is required.");
      }
      return error(context, 503, "ACCOUNT_DELETION_UNAVAILABLE", "Account deletion could not be queued. Try again later.");
    }
  });
}
