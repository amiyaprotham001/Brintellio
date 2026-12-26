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
import { combineAiSourceResolvers, createConfiguredAiGateway } from "./ai-runtime.js";
import { createDocumentChatAdapters, SupabaseDocumentRagRepository } from "./document-rag.js";
import { createDocumentApiAdapters, SupabaseDocumentApiRepository } from "./document-api.js";
import { createSupabaseDocumentProcessingWorker } from "./storage/document-worker.js";
import { SupabaseResearchRepository, createResearchApplicationService } from "./research/repository.js";
import { createResearchJobHandler } from "./research/worker.js";
import { researchSourcesReady } from "./research/sources.js";
import { SupabaseVerificationRepository, createVerificationApplicationService } from "./verify/repository.js";
import { createVerificationJobHandler } from "./verify/worker.js";
import { SupabaseAssistantRepository, createAssistantApplicationService } from "./assistant/repository.js";
import { createAssistantJobHandler } from "./assistant/worker.js";
import { SupabaseTranslationRepository, createTranslationApplicationService } from "./translation/repository.js";
import { createTranslationJobHandler } from "./translation/worker.js";
import { createDiscoverIngestionWorker, SupabaseDiscoverContentService } from "./discover-content.js";
import { createContentAlertWorker, SupabaseContentAlertMonitor } from "./content-alert-monitor.js";

const config = loadConfig(process.env);
const logger = createLogger(config.LOG_LEVEL);
const billingRepository = config.SUPABASE_SERVICE_ROLE_KEY ? new BillingRepository(config) : null;
const polarGateway = config.POLAR_BILLING_ENABLED ? new PolarGateway(config) : null;
const polarBillingService = billingRepository && polarGateway
  ? new PolarBillingService(config, billingRepository, polarGateway)
  : undefined;
const researchRepository = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseResearchRepository(config)
  : undefined;
const verificationRepository = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseVerificationRepository(config)
  : undefined;
const assistantRepository = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseAssistantRepository(config, new SupabaseDocumentRagRepository(config))
  : undefined;
const translationRepository = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseTranslationRepository(config)
  : undefined;
const researchProvidersReady = researchSourcesReady(config.NODE_ENV, Date.now(), Boolean(config.OPENALEX_API_KEY));
if (config.NODE_ENV === "production" && !researchProvidersReady) {
  logger.warn("Research and verification remain disabled until the selected source providers pass current license and quota verification");
}
const sourceResolvers = [researchRepository?.createSourceResolver(), verificationRepository?.createSourceResolver()].filter((resolver) => resolver !== undefined);
const aiGateway = createConfiguredAiGateway(config, fetch, sourceResolvers.length ? combineAiSourceResolvers(...sourceResolvers) : undefined);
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
const discoverContentService = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseDiscoverContentService(config)
  : undefined;
const discoverIngestionWorker = discoverContentService
  ? createDiscoverIngestionWorker(discoverContentService, config.DISCOVER_INGESTION_ENABLED)
  : undefined;
const discoverIngestionTask = discoverIngestionWorker?.start();
const contentAlertMonitor = config.ALERT_MONITORING_ENABLED
  ? new SupabaseContentAlertMonitor(config)
  : undefined;
const contentAlertWorker = contentAlertMonitor
  ? createContentAlertWorker(contentAlertMonitor, config.ALERT_MONITORING_ENABLED, 60_000, (error) => {
    const code = error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : "ALERT_MONITOR_PASS_FAILED";
    logger.error({ code }, "content alert monitor pass failed");
  })
  : undefined;
const contentAlertTask = contentAlertWorker?.start();
const documentRagRepository = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseDocumentRagRepository(config)
  : undefined;
const documentApiRepository = config.SUPABASE_URL && config.SUPABASE_ANON_KEY && config.SUPABASE_SERVICE_ROLE_KEY
  ? new SupabaseDocumentApiRepository(config)
  : undefined;
const accountDeletionService = config.SUPABASE_URL && config.SUPABASE_ANON_KEY && config.SUPABASE_SERVICE_ROLE_KEY
  ? new AccountDeletionService(new SupabaseAccountDeletionRepository(config), new SupabaseAccountDeletionProvider(config), logger)
  : null;
const handlers = createJobHandlers({
  ...(polarBillingService ? { billing: polarBillingService } : {}),
  ...(config.BACKGROUND_JOBS_ENABLED && researchRepository && researchProvidersReady ? { research: createResearchJobHandler({ repository: researchRepository, gateway: aiGateway, ...(config.OPENALEX_API_KEY ? { openAlexApiKey: config.OPENALEX_API_KEY } : {}) }) } : {}),
  ...(config.BACKGROUND_JOBS_ENABLED && verificationRepository && aiGateway && researchProvidersReady ? { verification: createVerificationJobHandler({ repository: verificationRepository, gateway: aiGateway, ...(config.OPENALEX_API_KEY ? { openAlexApiKey: config.OPENALEX_API_KEY } : {}) }) } : {}),
  ...(config.BACKGROUND_JOBS_ENABLED && assistantRepository && aiGateway?.supportsTask("assistant_chat") ? { assistant: createAssistantJobHandler({ repository: assistantRepository, gateway: aiGateway }) } : {}),
  ...(config.BACKGROUND_JOBS_ENABLED && translationRepository && aiGateway?.supportsTask("translate") ? { translation: createTranslationJobHandler({ repository: translationRepository, gateway: aiGateway }) } : {}),
});
const worker = config.BACKGROUND_JOBS_ENABLED && Object.keys(handlers).length > 0
  ? new BackgroundWorker({ repository: new SupabaseJobRepository(config), handlers, logger })
  : null;
if (config.BACKGROUND_JOBS_ENABLED && !worker) {
  logger.warn("background worker remains disabled because no job handlers are registered");
}
const workerTask = worker?.start();
const researchService = worker && handlers.research && researchRepository
  ? createResearchApplicationService(researchRepository)
  : undefined;
const verificationService = worker && handlers.verification && verificationRepository
  ? createVerificationApplicationService(verificationRepository)
  : undefined;
const assistantService = worker && handlers.assistant && assistantRepository && aiGateway
  ? createAssistantApplicationService(assistantRepository, aiGateway)
  : undefined;
const translationService = worker && handlers.translation && translationRepository && aiGateway
  ? createTranslationApplicationService(translationRepository, aiGateway)
  : undefined;
const aiWorkspaceRepository = researchRepository ?? verificationRepository ?? assistantRepository ?? translationRepository;
const documentProcessingTask = documentProcessingWorker?.start();
const accountDeletionTask = accountDeletionService?.start();
const server = serve({
  fetch: createApp({
    logger,
    config,
    billingRepository,
    polarGateway,
    ...(aiGateway ? { aiGateway } : {}),
    ...(researchService || verificationService || assistantService || translationService ? { aiFeatureServices: {
      authorize: (actorId, workspaceId) => aiWorkspaceRepository!.authorize(actorId, workspaceId),
      submissionReadiness: { research: Boolean(researchService), verify: Boolean(verificationService) },
      ...(researchService ? { research: researchService } : {}),
      ...(verificationService ? { verify: verificationService } : {}),
      ...(assistantService ? { assistant: assistantService } : {}),
      ...(translationService ? { translate: translationService } : {}),
    } } : {}),
    enabledJobTypes: config.BACKGROUND_JOBS_ENABLED ? Object.keys(handlers) as JobType[] : [],
    ...(storageService ? { storageService } : {}),
    ...(contentFeaturePersistence || documentRagRepository || discoverContentService || (documentApiRepository && documentRagRepository && storageService) ? { contentFeatureDependencies: {
      ...(contentFeaturePersistence ? { persistence: contentFeaturePersistence } : {}),
      ...(documentRagRepository || discoverContentService ? { adapters: {
        ...(discoverContentService?.adapters() ?? {}),
        ...(documentRagRepository ? {
        ...createDocumentChatAdapters(documentRagRepository, aiGateway),
        ...(documentApiRepository && documentRagRepository && storageService ? createDocumentApiAdapters({
          config,
          repository: documentApiRepository,
          ragRepository: documentRagRepository,
          storageService,
        }) : {}),
        } : {}),
      } } : {}),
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
  discoverIngestionWorker?.stop();
  contentAlertWorker?.stop();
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
    await discoverIngestionTask;
    await contentAlertTask;
    await documentProcessingTask;
    await accountDeletionTask;
    await polarGateway?.close().catch(() => logger.warn("Polar client shutdown did not complete cleanly"));

    logger.info("server shutdown complete");
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
