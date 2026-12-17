import { describe, expect, it, vi } from "vitest";
import type { BackgroundJob, JobFailure, JobRepository } from "../../src/jobs/contracts.js";
import { JobExecutionError } from "../../src/jobs/contracts.js";
import { computeBackoffSeconds, BackgroundWorker } from "../../src/jobs/runner.js";
import { createLogger } from "../../src/logger.js";

const jobId = "30000000-0000-4000-8000-000000000003";
const job: BackgroundJob = {
  id: jobId,
  ownerId: "10000000-0000-4000-8000-000000000001",
  workspaceId: "20000000-0000-4000-8000-000000000002",
  jobType: "research",
  inputRef: { taskId: "task-1" },
  status: "running",
  progress: { completed: 0, total: 2 },
  idempotencyKey: "research:task-1",
  retryCount: 0,
  attempts: 1,
  maxRetries: 3,
  timeoutSeconds: 1,
  resultRef: null,
  errorCategory: null,
  cancellationRequested: false,
  createdAt: "2026-12-16T00:00:00Z",
  updatedAt: "2026-12-16T00:00:00Z",
};

function repository(options: {
  cancelRequested?: boolean;
  heartbeatFailure?: boolean;
  onFail?: (failure: JobFailure, backoff: number) => void;
} = {}) {
  let claimed = false;
  const repo: JobRepository = {
    dispatchDueSchedules: vi.fn(async () => 0),
    metrics: vi.fn(async () => ({ queued: 0, running: 0, expiredLeases: 0, deadLetter: 0, oldestQueuedSeconds: null })),
    claim: vi.fn(async () => {
      if (claimed) return null;
      claimed = true;
      return { ...job };
    }),
    heartbeat: vi.fn(async () => {
      if (options.heartbeatFailure) throw new Error("database offline");
      return { cancelRequested: options.cancelRequested ?? false };
    }),
    complete: vi.fn(async () => true),
    fail: vi.fn(async (_jobId: string, _workerId: string, failure: JobFailure, backoff: number) => {
      options.onFail?.(failure, backoff);
      const status = failure.retryable && job.retryCount < job.maxRetries ? "queued" as const : "dead_letter" as const;
      return { ...job, status };
    }),
  };
  return repo;
}

const logger = createLogger("silent");

describe("bounded background worker", () => {
  it("does not run concurrent jobs in one worker instance", async () => {
    const repo = repository();
    let release: (() => void) | undefined;
    const blocked = new Promise<Record<string, unknown>>((resolve) => { release = () => resolve({ resultId: "r1" }); });
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: { research: async () => blocked },
      logger,
      workerId: "70000000-0000-4000-8000-000000000007",
    });
    const active = worker.runOnce();
    await Promise.resolve();
    await expect(worker.runOnce()).resolves.toBe(false);
    release?.();
    await expect(active).resolves.toBe(true);
    expect(repo.claim).toHaveBeenCalledTimes(1);
    expect(repo.complete).toHaveBeenCalledWith(jobId, "70000000-0000-4000-8000-000000000007", { resultId: "r1" });
  });

  it("bounds execution by timeout and records a retryable timeout", async () => {
    let observed: JobFailure | undefined;
    const repo = repository({ onFail: (failure) => { observed = failure; } });
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: { research: () => new Promise(() => {}) },
      logger,
      heartbeatIntervalMs: 10_000,
    });
    await expect(worker.runOnce()).resolves.toBe(true);
    expect(observed).toEqual({ category: "timeout", retryable: true });
    expect(repo.complete).not.toHaveBeenCalled();
  });

  it("aborts work when cancellation is reported by the durable lease", async () => {
    let observed: JobFailure | undefined;
    const repo = repository({ cancelRequested: true, onFail: (failure) => { observed = failure; } });
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: {
        research: ({ signal }) => new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        }),
      },
      logger,
      heartbeatIntervalMs: 10,
    });
    await worker.runOnce();
    expect(observed).toEqual({ category: "cancelled", retryable: false });
  });

  it("turns lost heartbeats into a retryable worker failure", async () => {
    let observed: JobFailure | undefined;
    const repo = repository({ heartbeatFailure: true, onFail: (failure) => { observed = failure; } });
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: { research: async () => ({ resultId: "unsafe-to-commit" }) },
      logger,
    });
    await worker.runOnce();
    expect(observed).toEqual({ category: "worker_crash", retryable: true });
    expect(repo.complete).not.toHaveBeenCalled();
  });

  it("persists progress before continuing and computes bounded exponential backoff", async () => {
    const repo = repository();
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: { research: async ({ reportProgress }) => {
        await reportProgress({ phase: "sources", completed: 1, total: 2 });
        return { reportId: "report-1" };
      } },
      logger,
    });
    await worker.runOnce();
    expect(repo.heartbeat).toHaveBeenCalledWith(jobId, expect.any(String), { phase: "sources", completed: 1, total: 2 });
    expect(computeBackoffSeconds(0, () => 0)).toBe(1);
    expect(computeBackoffSeconds(4, () => 0.99)).toBeLessThanOrEqual(3600);
  });

  it("treats declared permanent failures as non-retryable", async () => {
    let observed: JobFailure | undefined;
    const repo = repository({ onFail: (failure) => { observed = failure; } });
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: { research: async () => { throw new JobExecutionError({ category: "invalid_input", retryable: false }); } },
      logger,
    });
    await worker.runOnce();
    expect(observed).toEqual({ category: "invalid_input", retryable: false });
    expect(repo.fail).toHaveBeenCalledWith(jobId, expect.any(String), observed, 0);
  });
});
