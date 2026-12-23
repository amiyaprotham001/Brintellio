import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { routePath } from "hono/route";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { Logger } from "pino";
import { loadConfig, type AppConfig } from "./config.js";
import { AppError, type ErrorResponse } from "./errors.js";
import { createLogger } from "./logger.js";
import type { AppEnv } from "./types.js";
import { registerWorkspaceRoutes } from "./workspaces.js";
import { registerAiRoutes } from "./ai-routes.js";
import type { AiGateway } from "./ai-gateway.js";
import type { ByokService } from "./byok.js";
import { createSupabaseTokenVerifier } from "./auth.js";
import { registerStorageRoutes } from "./storage/routes.js";
import type { StorageService } from "./storage/service.js";
import { registerJobRoutes } from "./jobs/routes.js";
import { registerBillingRoutes } from "./billing/routes.js";
import { registerAiFeatureRoutes, type AiFeatureServices, type VerifiedTranslationCapabilities } from "./ai-feature-routes.js";
import { registerContentFeatureRoutes, type ContentFeatureDependencies } from "./content-feature-routes.js";
import type { BillingRepository } from "./billing/repository.js";
import type { PolarGateway } from "./billing/polar.js";
import type { JobType } from "./jobs/contracts.js";
import { registerAccountDeletionRoutes, type AccountDeletionRequester } from "./account-deletion-routes.js";

const emptyQuery = z.object({}).strict();
const requestIdHeader = z.string().uuid();
const healthResponse = z.object({ status: z.literal("ok") }).strict();
const versionedHealthResponse = z.object({
  status: z.literal("ok"),
  apiVersion: z.literal("v1"),
}).strict();

const liveRoute = createRoute({
  method: "get",
  path: "/health/live",
  request: { query: emptyQuery },
  responses: {
    200: {
      description: "The process is running.",
      content: { "application/json": { schema: healthResponse } },
    },
  },
});

const readyRoute = createRoute({
  method: "get",
  path: "/health/ready",
  request: { query: emptyQuery },
  responses: {
    200: {
      description: "The process can accept requests.",
      content: { "application/json": { schema: healthResponse } },
    },
  },
});

const apiHealthRoute = createRoute({
  method: "get",
  path: "/api/v1/health",
  request: { query: emptyQuery },
  responses: {
    200: {
      description: "The versioned API is available.",
      content: { "application/json": { schema: versionedHealthResponse } },
    },
  },
});

export type CreateAppOptions = {
  logger?: Logger;
  config?: AppConfig;
  fetcher?: typeof fetch;
  verifyAccessToken?: import("./auth.js").TokenVerifier;
  aiGateway?: AiGateway;
  byokService?: ByokService;
  storageService?: StorageService;
  billingRepository?: BillingRepository | null;
  polarGateway?: PolarGateway | null;
  enabledJobTypes?: readonly JobType[];
  aiFeatureServices?: AiFeatureServices;
  translateCapabilities?: VerifiedTranslationCapabilities;
  contentFeatureDependencies?: ContentFeatureDependencies;
  accountDeletionService?: AccountDeletionRequester | null;
};

export function createApp(options: CreateAppOptions = {}) {
  const logger = options.logger ?? createLogger("silent");
  const config = options.config ?? loadConfig({ NODE_ENV: "test" });
  const fetcher = options.fetcher ?? fetch;
  const verifier = options.verifyAccessToken ?? createSupabaseTokenVerifier(config, fetcher);
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result) => {
      if (!result.success) {
        throw new AppError();
      }
    },
  });
  let activeRequests = 0;

  app.use("*", cors({
    origin: (origin) => config.FRONTEND_ORIGINS.includes(origin) ? origin : undefined,
    allowMethods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type", "X-Request-ID"],
    exposeHeaders: ["X-Request-ID"],
    maxAge: 600,
  }));

  app.use("*", async (context, next) => {
    const candidate = context.req.header("x-request-id");
    const parsedRequestId = requestIdHeader.safeParse(candidate);
    const requestId = parsedRequestId.success ? parsedRequestId.data : randomUUID();
    const startedAt = performance.now();
    activeRequests += 1;
    context.set("requestId", requestId);
    context.header("x-request-id", requestId);

    try {
      await next();
    } finally {
      activeRequests -= 1;
      logger.info({
        requestId,
        method: context.req.method,
        path: routePath(context, -1) || "unmatched",
        statusCode: context.res.status,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        activeRequests,
        processRssBytes: process.memoryUsage.rss(),
      }, "request completed");
    }
  });

  app.onError((error, context) => {
    const requestId = context.get("requestId");
    const isExpected = error instanceof AppError;
    const statusCode = isExpected ? error.statusCode : 500;
    const code = isExpected ? error.code : "INTERNAL_ERROR";
    const message = isExpected ? error.message : "An unexpected error occurred";

    if (isExpected) {
      logger.warn({ requestId, code }, "request rejected");
    } else {
      logger.error({ requestId, errorName: error.name }, "request failed");
    }

    const body: ErrorResponse = { error: { code, message, requestId } };
    return context.json(body, statusCode);
  });

  app.notFound((context) => {
    const requestId = context.get("requestId");
    const body: ErrorResponse = {
      error: { code: "NOT_FOUND", message: "The requested resource was not found", requestId },
    };
    return context.json(body, 404);
  });

  app.openapi(liveRoute, (context) => context.json({ status: "ok" }, 200));
  app.openapi(readyRoute, (context) => context.json({ status: "ok" }, 200));
  app.openapi(apiHealthRoute, (context) => context.json({ status: "ok", apiVersion: "v1" }, 200));

  app.use("/api/v1/workspaces/*", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/jobs", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/jobs/*", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/account/deletion", bodyLimit({
    maxSize: 1_024,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/job-schedules", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/job-schedules/*", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/billing/*", bodyLimit({
    maxSize: 262_144,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/admin/billing/*", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  app.use("/api/v1/monetag/*", bodyLimit({
    maxSize: 16_384,
    onError: (context) => context.json({
      error: { code: "BODY_TOO_LARGE", message: "Request body exceeds the configured limit", requestId: context.get("requestId") },
    }, 413),
  }));
  registerWorkspaceRoutes(app, config, fetcher, verifier ?? undefined);
  registerJobRoutes(app, config, fetcher, verifier ?? undefined, options.enabledJobTypes ?? []);
  registerAiRoutes(app, {
    config,
    ...(options.aiGateway ? { gateway: options.aiGateway } : {}),
    ...(options.byokService ? { byok: options.byokService } : {}),
    ...(verifier ? { verifier } : {}),
  });
  registerStorageRoutes(app, config, options.storageService ?? null, verifier ?? undefined);
  registerBillingRoutes(app, config, verifier ?? undefined, options.billingRepository ?? null, options.polarGateway ?? null);
  registerAiFeatureRoutes(app, {
    config,
    ...(verifier ? { verifier } : {}),
    ...(options.aiFeatureServices ? { services: options.aiFeatureServices } : {}),
    ...(options.aiGateway ? { gateway: options.aiGateway } : {}),
    ...(options.translateCapabilities ? { translateCapabilities: options.translateCapabilities } : {}),
  });
  registerContentFeatureRoutes(app, config, fetcher, options.contentFeatureDependencies, verifier ?? undefined);
  registerAccountDeletionRoutes(app, config, options.accountDeletionService ?? null, verifier ?? undefined);

  app.doc31("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Brintellio Backend API",
      version: "1.0.0",
      description: "Versioned backend API contract.",
    },
  });
  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", { type: "http", scheme: "bearer" });

  return app;
}
