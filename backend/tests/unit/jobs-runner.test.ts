import { describe, expect, it, vi } from "vitest";
import type { BackgroundJob, JobFailure, JobRepository } from "../../src/jobs/contracts.js";
import { JobExecutionError } from "../../src/jobs/contracts.js";
import { createJobHandlers } from "../../src/jobs/handlers.js";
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
  claimedJob?: Partial<BackgroundJob>;
  onFail?: (failure: JobFailure, backoff: number) => void;
} = {}) {
  let claimed = false;
  const repo: JobRepository = {
    dispatchDueSchedules: vi.fn(async () => 0),
    metrics: vi.fn(async () => ({ queued: 0, running: 0, expiredLeases: 0, deadLetter: 0, oldestQueuedSeconds: null })),
    claim: vi.fn(async () => {
      if (claimed) return null;
      claimed = true;
      return { ...job, ...options.claimedJob };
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

  it("executes an injected billing reconciliation handler through the durable worker", async () => {
    const billingJob: BackgroundJob = {
      ...job,
      jobType: "billing_reconciliation",
      inputRef: { ownerId: job.ownerId },
    };
    const repo = repository({ claimedJob: billingJob });
    const reconcileCustomer = vi.fn(async () => ({ outcome: "updated", orders: 2, refunds: 1 }));
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: createJobHandlers({ billing: { reconcileCustomer } }),
      logger,
    });

    await expect(worker.runOnce()).resolves.toBe(true);
    expect(reconcileCustomer).toHaveBeenCalledWith(job.ownerId, { signal: expect.any(AbortSignal), idempotencyKey: jobId });
    expect(repo.complete).toHaveBeenCalledWith(jobId, expect.any(String), { outcome: "updated", orders: 2, refunds: 1 });
    expect(repo.fail).not.toHaveBeenCalled();
  });

  it("fails closed when a claimed type has no handler", async () => {
    const repo = repository();
    const worker = new BackgroundWorker({
      repository: repo,
      handlers: { maintenance: async () => null },
      logger,
    });

    await expect(worker.runOnce()).resolves.toBe(true);
    expect(repo.fail).toHaveBeenCalledWith(jobId, expect.any(String), { category: "internal", retryable: false }, 0);
    expect(repo.complete).not.toHaveBeenCalled();
  });

  it("returns a job claimed during shutdown to the retry queue", async () => {
    let finishClaim!: () => void;
    let enteredClaim!: () => void;
    const claimEntered = new Promise<void>((resolve) => { enteredClaim = resolve; });
    const claimGate = new Promise<void>((resolve) => { finishClaim = resolve; });
    const repo = repository();
    vi.mocked(repo.claim).mockImplementation(async () => {
      enteredClaim();
      await claimGate;
      return { ...job };
    });
    const worker = new BackgroundWorker({ repository: repo, handlers: { research: async () => null }, logger });

    const attempt = worker.runOnce();
    await claimEntered;
    worker.stop();
    finishClaim();
    await expect(attempt).resolves.toBe(true);
    expect(repo.fail).toHaveBeenCalledWith(jobId, expect.any(String), { category: "worker_crash", retryable: true }, expect.any(Number));
    expect(repo.complete).not.toHaveBeenCalled();
  });

  it("shares one long-running loop across repeated start calls and stops promptly", async () => {
    const worker = new BackgroundWorker({ repository: repository(), handlers: { research: async () => null }, logger, pollIntervalMs: 60_000 });
    const first = worker.start();
    const second = worker.start();
    expect(second).toBe(first);
    worker.stop();
    await expect(first).resolves.toBeUndefined();
  });
});
