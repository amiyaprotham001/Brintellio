import { serve } from "@hono/node-server";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { createJobHandlers } from "./jobs/handlers.js";
import { SupabaseJobRepository } from "./jobs/supabase-repository.js";
import { BackgroundWorker } from "./jobs/runner.js";
import type { JobType } from "./jobs/contracts.js";
import { BillingRepository } from "./billing/repository.js";
import { PolarGateway } from "./billing/polar.js";
import { createSupabaseStorageService } from "./storage/supabase-service.js";
import { SupabaseContentFeaturePersistence } from "./content-feature-persistence.js";
import { AccountDeletionService } from "./account-deletion.js";
import { SupabaseAccountDeletionProvider, SupabaseAccountDeletionRepository } from "./supabase-account-deletion.js";
import { PolarBillingService } from "./billing/service.js";
import { createConfiguredAiGateway } from "./ai-runtime.js";
import { createDocumentChatAdapters, SupabaseDocumentRagRepository } from "./document-rag.js";
import { createSupabaseDocumentProcessingWorker } from "./storage/document-worker.js";

const config = loadConfig(process.env);
const logger = createLogger(config.LOG_LEVEL);
const billingRepository = config.SUPABASE_SERVICE_ROLE_KEY ? new BillingRepository(config) : null;
const polarGateway = config.POLAR_BILLING_ENABLED ? new PolarGateway(config) : null;
const polarBillingService = billingRepository && polarGateway
  ? new PolarBillingService(config, billingRepository, polarGateway)
  : undefined;
const aiGateway = createConfiguredAiGateway(config);
if (!aiGateway) {
  logger.warn("AI gateway is disabled because server-side Supabase/provider credentials or a current verified model registry is missing");
}
const documentProcessingWorker = createSupabaseDocumentProcessingWorker(config, logger);
if (config.DOCUMENT_PROCESSING_ENABLED && !documentProcessingWorker) {
  logger.error("document processing is enabled but its storage/scanner dependencies could not be constructed");
}
const storageService = config.SUPABASE_URL && config.SUPABASE_ANON_KEY && config.SUPABASE_SERVICE_ROLE_KEY && config.STORAGE_UPLOAD_SIGNING_SECRET
  ? createSupabaseStorageService(config, fetch, () => documentProcessingWorker?.isReady === true, new Set(["document"]))
  : undefined;
const contentFeaturePersistence = config.SUPABASE_URL && config.SUPABASE_ANON_KEY
  ? new SupabaseContentFeaturePersistence(config)
  : undefined;
const documentRagRepository = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseDocumentRagRepository(config)
  : undefined;
const accountDeletionService = config.SUPABASE_URL && config.SUPABASE_ANON_KEY && config.SUPABASE_SERVICE_ROLE_KEY
  ? new AccountDeletionService(new SupabaseAccountDeletionRepository(config), new SupabaseAccountDeletionProvider(config), logger)
  : null;
const handlers = createJobHandlers(polarBillingService ? { billing: polarBillingService } : {});
const worker = config.BACKGROUND_JOBS_ENABLED && Object.keys(handlers).length > 0
  ? new BackgroundWorker({ repository: new SupabaseJobRepository(config), handlers, logger })
  : null;
if (config.BACKGROUND_JOBS_ENABLED && !worker) {
  logger.warn("background worker remains disabled because no job handlers are registered");
}
const workerTask = worker?.start();
const documentProcessingTask = documentProcessingWorker?.start();
const accountDeletionTask = accountDeletionService?.start();
const server = serve({
  fetch: createApp({
    logger,
    config,
    billingRepository,
    polarGateway,
    ...(aiGateway ? { aiGateway } : {}),
    enabledJobTypes: config.BACKGROUND_JOBS_ENABLED ? Object.keys(handlers) as JobType[] : [],
    ...(storageService ? { storageService } : {}),
    ...(contentFeaturePersistence || documentRagRepository ? { contentFeatureDependencies: {
      ...(contentFeaturePersistence ? { persistence: contentFeaturePersistence } : {}),
      ...(documentRagRepository ? { adapters: createDocumentChatAdapters(documentRagRepository, aiGateway) } : {}),
    } } : {}),
    accountDeletionService,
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
  documentProcessingWorker?.stop();
  accountDeletionService?.stop();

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
    await documentProcessingTask;
    await accountDeletionTask;
    await polarGateway?.close().catch(() => logger.warn("Polar client shutdown did not complete cleanly"));

    logger.info("server shutdown complete");
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
