import { serve } from "@hono/node-server";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { getJobHandlers } from "./jobs/handlers.js";
import { SupabaseJobRepository } from "./jobs/supabase-repository.js";
import { BackgroundWorker } from "./jobs/runner.js";
import type { JobType } from "./jobs/contracts.js";
import { BillingRepository } from "./billing/repository.js";
import { PolarGateway } from "./billing/polar.js";
import { createSupabaseStorageService } from "./storage/supabase-service.js";

const config = loadConfig(process.env);
const logger = createLogger(config.LOG_LEVEL);
const billingRepository = config.SUPABASE_SERVICE_ROLE_KEY ? new BillingRepository(config) : null;
const polarGateway = config.POLAR_BILLING_ENABLED ? new PolarGateway(config) : null;
const storageService = config.SUPABASE_URL && config.SUPABASE_ANON_KEY && config.SUPABASE_SERVICE_ROLE_KEY && config.STORAGE_UPLOAD_SIGNING_SECRET
  ? createSupabaseStorageService(config)
  : undefined;
const handlers = getJobHandlers();
const worker = config.BACKGROUND_JOBS_ENABLED && Object.keys(handlers).length > 0
  ? new BackgroundWorker({ repository: new SupabaseJobRepository(config), handlers, logger })
  : null;
if (config.BACKGROUND_JOBS_ENABLED && !worker) {
  logger.warn("background worker remains disabled because no job handlers are registered");
}
const workerTask = worker?.start();
const server = serve({
  fetch: createApp({
    logger,
    config,
    billingRepository,
    polarGateway,
    enabledJobTypes: config.BACKGROUND_JOBS_ENABLED ? Object.keys(handlers) as JobType[] : [],
    ...(storageService ? { storageService } : {}),
  }).fetch,
  hostname: config.HOST,
  port: config.PORT,
}, ({ address, port }) => {
  logger.info({ host: address, port, nodeEnv: config.NODE_ENV }, "server listening");
}) as Server;

server.on("error", (error: NodeJS.ErrnoException) => {
  logger.fatal({ errorName: error.name, errorCode: error.code }, "server failed");
  process.exitCode = 1;
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "server shutdown started");
  worker?.stop();

  const timeout = setTimeout(() => {
    logger.error({ timeoutMs: config.SHUTDOWN_TIMEOUT_MS }, "server shutdown timed out");
    server.closeAllConnections();
  }, config.SHUTDOWN_TIMEOUT_MS);
  timeout.unref();

  server.close(async (error) => {
    clearTimeout(timeout);
    if (error) {
      logger.error({ errorName: error.name }, "server shutdown failed");
      process.exitCode = 1;
      return;
    }

    await workerTask;
    await polarGateway?.close().catch(() => logger.warn("Polar client shutdown did not complete cleanly"));

    logger.info("server shutdown complete");
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
