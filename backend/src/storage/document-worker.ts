import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { SupabaseStorageAdapter } from "./supabase-storage.js";
import { DocumentProcessor, type ProcessingJob } from "./document-processing.js";
import { createDocumentExtractors, createDocumentOcr, ClamAvScanner } from "./document-adapters.js";
import { SupabaseDocumentProcessingRepository } from "./supabase-document-processing.js";

const jobRow = z.object({
  id: z.string().uuid(), owner_id: z.string().uuid(), workspace_id: z.string().uuid(), asset_id: z.string().uuid(),
  job_type: z.literal("document_process"), processing_version: z.string().min(1), status: z.literal("leased"),
  lease_owner: z.string().uuid(), lease_expires_at: z.string(),
}).passthrough();
const LEASE_SECONDS = 180;
const RENEW_INTERVAL_MS = 45_000;
const POLL_INTERVAL_MS = 2_000;
const MAX_ERROR_BACKOFF_MS = 30_000;

export class SupabaseDocumentProcessingWorker {
  private readonly workerId = randomUUID();
  private stopRequested = false;
  private ready = false;
  private task: Promise<void> | null = null;
  private activeController: AbortController | null = null;
  private wakePoll: (() => void) | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly processor: DocumentProcessor,
    private readonly logger: Logger,
    private readonly fetcher: typeof fetch = fetch,
    private readonly checkDependencies: () => Promise<void> = async () => {},
  ) {}

  get isReady(): boolean { return this.ready; }

  start(): Promise<void> {
    if (this.task) return this.task;
    this.stopRequested = false;
    this.task = this.runLoop();
    return this.task;
  }

  stop(): void {
    this.stopRequested = true;
    this.ready = false;
    this.activeController?.abort(new Error("DOCUMENT_PROCESSING_CANCELLED"));
    this.wakePoll?.();
  }

  async runOnce(): Promise<boolean> {
    if (this.stopRequested) return false;
    if (!this.ready) await this.checkDependencies();
    if (this.stopRequested) return false;
    const claimed = await this.claim();
    if (!claimed) return false;
    if (this.stopRequested) {
      await this.rpc("release_document_processing_claim", {
        p_job_id: claimed.id, p_lease_owner: claimed.lease_owner, p_owner_id: claimed.owner_id,
        p_workspace_id: claimed.workspace_id, p_asset_id: claimed.asset_id,
      });
      return false;
    }
    const job: ProcessingJob = {
      id: claimed.id,
      leaseOwnerId: claimed.lease_owner,
      ownerId: claimed.owner_id,
      workspaceId: claimed.workspace_id,
      assetId: claimed.asset_id,
      processingVersion: claimed.processing_version,
      requireEmbeddings: false,
    };
    const controller = new AbortController();
    this.activeController = controller;
    const renewal = setInterval(() => {
      void this.renew(job.id).then((active) => {
        if (!active) controller.abort(new Error("DOCUMENT_PROCESSING_LEASE_LOST"));
      }).catch(() => this.logger.warn({ jobId: job.id }, "document processing lease renewal failed transiently"));
    }, RENEW_INTERVAL_MS);
    renewal.unref();
    try {
      await this.processor.process(job, controller.signal);
      this.logger.info({ jobId: job.id, assetId: job.assetId }, "document processing completed");
    } catch (error) {
      this.logger.warn({ jobId: job.id, assetId: job.assetId, errorCode: safeErrorCode(error) }, "document processing did not complete");
    } finally {
      clearInterval(renewal);
      if (this.activeController === controller) this.activeController = null;
    }
    return true;
  }

  private async runLoop(): Promise<void> {
    let errorBackoffMs = POLL_INTERVAL_MS;
    while (!this.stopRequested) {
      try {
        const processed = await this.runOnce();
        errorBackoffMs = POLL_INTERVAL_MS;
        if (!processed && !this.stopRequested) await this.waitForPoll(POLL_INTERVAL_MS);
      } catch (error) {
        this.ready = false;
        this.logger.error({ errorCode: safeErrorCode(error) }, "document worker iteration failed");
        if (!this.stopRequested) {
          await this.waitForPoll(errorBackoffMs);
          errorBackoffMs = Math.min(errorBackoffMs * 2, MAX_ERROR_BACKOFF_MS);
        }
      }
    }
    this.task = null;
  }

  private async claim(): Promise<z.infer<typeof jobRow> | null> {
    try {
      const response = await this.rpc("claim_document_processing_job", { p_worker_id: this.workerId, p_lease_seconds: LEASE_SECONDS });
      const parsed = z.array(jobRow).safeParse(response);
      if (!parsed.success) throw new Error("DOCUMENT_JOB_CLAIM_RESPONSE_INVALID");
      this.ready = true;
      return parsed.data[0] ?? null;
    } catch (error) {
      this.ready = false;
      throw error;
    }
  }

  private async renew(jobId: string): Promise<boolean> {
    const result = await this.rpc("renew_document_processing_job", { p_job_id: jobId, p_worker_id: this.workerId, p_lease_seconds: LEASE_SECONDS });
    return result === true;
  }

  private async rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY;
    const url = new URL(`/rest/v1/rpc/${name}`, this.config.SUPABASE_URL);
    const response = await this.fetcher(url, {
      method: "POST",
      headers: { apikey: key!, authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body), cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error("DOCUMENT_JOB_RPC_FAILED");
    if (response.status === 204) return null;
    return response.json();
  }

  private waitForPoll(delayMs: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.wakePoll = null;
        resolve();
      }, delayMs);
      timer.unref();
      this.wakePoll = () => {
        clearTimeout(timer);
        this.wakePoll = null;
        resolve();
      };
    });
  }
}

export function createSupabaseDocumentProcessingWorker(config: AppConfig, logger: Logger, fetcher: typeof fetch = fetch): SupabaseDocumentProcessingWorker | null {
  if (!config.DOCUMENT_PROCESSING_ENABLED || !config.DOCUMENT_CLAMAV_HOST || !config.DOCUMENT_OCR_URL
    || !config.DOCUMENT_OCR_API_KEY || !config.SUPABASE_SERVICE_ROLE_KEY || !config.SUPABASE_ANON_KEY) return null;
  const repository = new SupabaseDocumentProcessingRepository(config, fetcher);
  const storage = new SupabaseStorageAdapter(config, fetcher);
  const ocr = createDocumentOcr(config, fetcher);
  const scanner = new ClamAvScanner(config.DOCUMENT_CLAMAV_HOST, config.DOCUMENT_CLAMAV_PORT);
  const processor = new DocumentProcessor({
    repository,
    scanners: new Map([["default", scanner]]),
    extractors: createDocumentExtractors(),
    ...(ocr ? { ocr } : {}),
    storageProviders: new Map([[storage.providerId, storage]]),
    workerAccess: async (ownerId) => ({ ownerId, accessToken: config.SUPABASE_SERVICE_ROLE_KEY!, apiKey: config.SUPABASE_ANON_KEY! }),
  });
  return new SupabaseDocumentProcessingWorker(config, processor, logger, fetcher, () => scanner.assertAvailable());
}

function safeErrorCode(error: unknown): string {
  if (error instanceof Error && /^[A-Z0-9_]{1,80}$/.test(error.message)) return error.message;
  return error instanceof Error ? error.name : "UNKNOWN_ERROR";
}
