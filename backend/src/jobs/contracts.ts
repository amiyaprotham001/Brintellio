export const jobTypes = [
  "news_ingestion",
  "academic_ingestion",
  "research",
  "verification",
  "assistant",
  "translation",
  "document_extraction",
  "ocr",
  "ai_processing",
  "embeddings",
  "audio_generation",
  "speech_recognition",
  "digest_generation",
  "alerts",
  "notifications",
  "billing_reconciliation",
  "maintenance",
] as const;

export type JobType = typeof jobTypes[number];
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "dead_letter";
export type JobErrorCategory =
  | "timeout"
  | "transient_provider"
  | "permanent_provider"
  | "invalid_input"
  | "unauthorized"
  | "resource_limit"
  | "worker_crash"
  | "cancelled"
  | "internal";

export type BackgroundJob = {
  id: string;
  ownerId: string | null;
  workspaceId: string | null;
  jobType: JobType;
  inputRef: Record<string, unknown>;
  status: JobStatus;
  progress: Record<string, unknown>;
  idempotencyKey: string;
  retryCount: number;
  attempts: number;
  maxRetries: number;
  timeoutSeconds: number;
  resultRef: Record<string, unknown> | null;
  errorCategory: JobErrorCategory | null;
  cancellationRequested: boolean;
  createdAt: string;
  updatedAt: string;
};

export type JobProgress = {
  phase?: string;
  completed?: number;
  total?: number | null;
  [key: string]: unknown;
};

export type JobFailure = { category: JobErrorCategory; retryable: boolean };
export type JobQueueMetrics = {
  queued: number;
  running: number;
  expiredLeases: number;
  deadLetter: number;
  oldestQueuedSeconds: number | null;
};

export class JobExecutionError extends Error {
  constructor(readonly failure: JobFailure) {
    super(failure.category);
    this.name = "JobExecutionError";
  }
}

export type JobHandlerContext = {
  job: BackgroundJob;
  workerId: string;
  signal: AbortSignal;
  reportProgress(progress: JobProgress): Promise<void>;
};

export type JobHandler = (context: JobHandlerContext) => Promise<Record<string, unknown> | null>;

export type JobRepository = {
  dispatchDueSchedules(batchSize: number, jobTypes: readonly JobType[]): Promise<number>;
  metrics(jobTypes: readonly JobType[]): Promise<JobQueueMetrics>;
  claim(workerId: string, jobTypes: readonly JobType[]): Promise<BackgroundJob | null>;
  heartbeat(jobId: string, workerId: string, progress: JobProgress): Promise<{ cancelRequested: boolean }>;
  complete(jobId: string, workerId: string, resultRef: Record<string, unknown> | null): Promise<boolean>;
  fail(jobId: string, workerId: string, failure: JobFailure, backoffSeconds: number): Promise<BackgroundJob | null>;
};
