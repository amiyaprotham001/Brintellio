import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { BackgroundJob, JobFailure, JobProgress, JobQueueMetrics, JobRepository, JobType } from "./contracts.js";

const rowSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid().nullable(),
  workspace_id: z.string().uuid().nullable(),
  job_type: z.enum(["news_ingestion", "academic_ingestion", "research", "verification", "assistant", "translation", "document_extraction", "ocr", "ai_processing", "embeddings", "audio_generation", "speech_recognition", "digest_generation", "alerts", "notifications", "billing_reconciliation", "maintenance"]),
  input_ref: z.record(z.string(), z.unknown()),
  status: z.enum(["queued", "running", "succeeded", "failed", "cancelled", "dead_letter"]),
  progress: z.record(z.string(), z.unknown()),
  idempotency_key: z.string(),
  retry_count: z.number().int(),
  attempts: z.number().int(),
  max_retries: z.number().int(),
  timeout_seconds: z.number().int(),
  result_ref: z.record(z.string(), z.unknown()).nullable(),
  error_category: z.enum(["timeout", "transient_provider", "permanent_provider", "invalid_input", "unauthorized", "resource_limit", "worker_crash", "cancelled", "internal"]).nullable(),
  cancellation_requested: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
}).passthrough();

export class SupabaseJobRepository implements JobRepository {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("BACKGROUND_JOBS_NOT_CONFIGURED");
  }

  async dispatchDueSchedules(batchSize: number, jobTypes: readonly JobType[]): Promise<number> {
    const result = await this.rpc("enqueue_due_background_schedules", { p_batch_size: batchSize, p_job_types: jobTypes });
    const count = typeof result === "number" ? result : Number(result);
    if (!Number.isInteger(count) || count < 0) throw new Error("JOB_SCHEDULE_DISPATCH_FAILED");
    return count;
  }

  async metrics(jobTypes: readonly JobType[]): Promise<JobQueueMetrics> {
    if (jobTypes.length === 0) return { queued: 0, running: 0, expiredLeases: 0, deadLetter: 0, oldestQueuedSeconds: null };
    const result = await this.rpc("background_job_queue_metrics", { p_job_types: jobTypes });
    const row = Array.isArray(result) ? result[0] : result;
    if (!row || typeof row !== "object") throw new Error("JOB_METRICS_UNAVAILABLE");
    const item = row as Record<string, unknown>;
    const queued = Number(item.queued_count);
    const running = Number(item.running_count);
    const expiredLeases = Number(item.expired_lease_count);
    const deadLetter = Number(item.dead_letter_count);
    const age = item.oldest_queued_seconds === null ? null : Number(item.oldest_queued_seconds);
    if (![queued, running, expiredLeases, deadLetter].every(Number.isFinite) || (age !== null && !Number.isFinite(age))) {
      throw new Error("JOB_METRICS_INVALID");
    }
    return { queued, running, expiredLeases, deadLetter, oldestQueuedSeconds: age };
  }

  async claim(workerId: string, jobTypes: readonly JobType[]): Promise<BackgroundJob | null> {
    if (jobTypes.length === 0) return null;
    const rows = await this.rpc("claim_background_job", { p_worker_id: workerId, p_job_types: jobTypes });
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return toJob(rows[0]);
  }

  async heartbeat(jobId: string, workerId: string, progress: JobProgress): Promise<{ cancelRequested: boolean }> {
    const result = await this.rpc("heartbeat_background_job", { p_job_id: jobId, p_worker_id: workerId, p_progress: progress });
    const row = Array.isArray(result) ? result[0] : result;
    if (!row || typeof row !== "object" || !("cancel_requested" in row)) throw new Error("JOB_LEASE_LOST");
    return { cancelRequested: row.cancel_requested === true };
  }

  async complete(jobId: string, workerId: string, resultRef: Record<string, unknown> | null): Promise<boolean> {
    const result = await this.rpc("complete_background_job", { p_job_id: jobId, p_worker_id: workerId, p_result_ref: resultRef });
    const row = Array.isArray(result) ? result[0] : result;
    return rowSchema.safeParse(row).success;
  }

  async fail(jobId: string, workerId: string, failure: JobFailure, backoffSeconds: number): Promise<BackgroundJob | null> {
    const result = await this.rpc("fail_background_job", {
      p_job_id: jobId,
      p_worker_id: workerId,
      p_error_category: failure.category,
      p_retryable: failure.retryable,
      p_backoff_seconds: backoffSeconds,
    });
    const row = Array.isArray(result) ? result[0] : result;
    return row === null || row === undefined ? null : toJob(row);
  }

  private async rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
    const url = new URL(`/rest/v1/rpc/${name}`, this.config.SUPABASE_URL);
    const response = await this.fetcher(url, {
      method: "POST",
      headers: {
        apikey: this.config.SUPABASE_SERVICE_ROLE_KEY!,
        authorization: `Bearer ${this.config.SUPABASE_SERVICE_ROLE_KEY!}`,
        "content-type": "application/json",
        accept: "application/json",
        "accept-profile": "public",
        "content-profile": "public",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error("JOB_DATABASE_OPERATION_FAILED");
    if (response.status === 204) return null;
    return response.json() as Promise<unknown>;
  }
}

function toJob(value: unknown): BackgroundJob {
  const parsed = rowSchema.safeParse(value);
  if (!parsed.success) throw new Error("JOB_DATABASE_RESPONSE_INVALID");
  const row = parsed.data;
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    jobType: row.job_type,
    inputRef: row.input_ref,
    status: row.status,
    progress: row.progress,
    idempotencyKey: row.idempotency_key,
    retryCount: row.retry_count,
    attempts: row.attempts,
    maxRetries: row.max_retries,
    timeoutSeconds: row.timeout_seconds,
    resultRef: row.result_ref,
    errorCategory: row.error_category,
    cancellationRequested: row.cancellation_requested,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
