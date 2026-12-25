import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { Logger } from "pino";
import type { BackgroundJob, JobFailure, JobHandler, JobProgress, JobRepository, JobType } from "./contracts.js";
import { JobExecutionError } from "./contracts.js";

export type BackgroundWorkerOptions = {
  repository: JobRepository;
  handlers: Partial<Record<JobType, JobHandler>>;
  logger: Logger;
  workerId?: string;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  random?: () => number;
};

export class BackgroundWorker {
  private readonly workerId: string;
  private readonly supportedTypes: JobType[];
  private readonly pollIntervalMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly random: () => number;
  private stopping = false;
  private running = false;
  private startTask: Promise<void> | null = null;
  private currentController: AbortController | null = null;
  private wakePoll: (() => void) | null = null;
  private lastMetricsAt = 0;
  private lastMetricsCpu = process.cpuUsage();
  private readonly workerStartedAt = Date.now();

  constructor(private readonly options: BackgroundWorkerOptions) {
    this.workerId = options.workerId ?? randomUUID();
    this.supportedTypes = Object.keys(options.handlers) as JobType[];
    this.pollIntervalMs = options.pollIntervalMs ?? 15_000;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 5_000;
    this.random = options.random ?? Math.random;
  }

  async runOnce(): Promise<boolean> {
    if (this.stopping || this.running || this.supportedTypes.length === 0) return false;
    this.running = true;
    try {
      await this.emitMetricsIfDue();
      if (this.stopping) return false;
      await this.options.repository.dispatchDueSchedules(10, this.supportedTypes);
      if (this.stopping) return false;
      const job = await this.options.repository.claim(this.workerId, this.supportedTypes);
      if (!job) return false;
      const handler = this.options.handlers[job.jobType];
      if (this.stopping || !handler) {
        const failure = this.stopping
          ? { category: "worker_crash" as const, retryable: true }
          : { category: "internal" as const, retryable: false };
        const backoff = failure.retryable ? computeBackoffSeconds(job.retryCount, this.random) : 0;
        const terminal = await this.options.repository.fail(job.id, this.workerId, failure, backoff);
        this.options.logger.warn({
          jobId: job.id,
          jobType: job.jobType,
          status: terminal?.status ?? "lease_lost",
          errorCategory: failure.category,
        }, this.stopping ? "claimed job returned during worker shutdown" : "claimed job has no registered handler");
        return true;
      }
      await this.execute(job, handler);
      return true;
    } finally {
      this.currentController = null;
      this.running = false;
    }
  }

  start(): Promise<void> {
    if (this.startTask) return this.startTask;
    this.startTask = this.runLoop();
    return this.startTask;
  }

  private async runLoop(): Promise<void> {
    while (!this.stopping) {
      try {
        const processed = await this.runOnce();
        if (!processed && !this.stopping) await this.waitForNextPoll();
      } catch (error) {
        this.options.logger.error({ workerId: this.workerId, errorName: error instanceof Error ? error.name : "UnknownError" }, "job worker iteration failed");
        if (!this.stopping) await this.waitForNextPoll();
      }
    }
  }

  stop(): void {
    this.stopping = true;
    this.wakePoll?.();
    this.currentController?.abort(new JobExecutionError({ category: "worker_crash", retryable: true }));
  }

  private waitForNextPoll(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.wakePoll = null;
        resolve();
      }, this.pollIntervalMs);
      timer.unref();
      this.wakePoll = () => {
        clearTimeout(timer);
        this.wakePoll = null;
        resolve();
      };
    });
  }

  private async emitMetricsIfDue(): Promise<void> {
    const now = Date.now();
    if (now - this.lastMetricsAt < 60_000) return;
    const elapsedMs = this.lastMetricsAt === 0 ? Math.max(1, now - this.workerStartedAt) : now - this.lastMetricsAt;
    const cpu = process.cpuUsage(this.lastMetricsCpu);
    this.lastMetricsCpu = process.cpuUsage();
    this.lastMetricsAt = now;
    try {
      const queue = await this.options.repository.metrics(this.supportedTypes);
      this.options.logger.info({
        ...queue,
        processRssBytes: process.memoryUsage.rss(),
        cpuUserMicros: cpu.user,
        cpuSystemMicros: cpu.system,
        cpuPercentOfOneCore: Math.round(((cpu.user + cpu.system) / (elapsedMs * 1_000)) * 1_000) / 10,
        activeWorkerJobs: this.running ? 1 : 0,
        concurrencyLimit: 1,
      }, "background worker resource metrics");
    } catch {
      this.options.logger.warn({ processRssBytes: process.memoryUsage.rss(), activeWorkerJobs: this.running ? 1 : 0 }, "background worker queue metrics unavailable");
    }
  }

  private async execute(job: BackgroundJob, handler: JobHandler): Promise<void> {
    const controller = new AbortController();
    this.currentController = controller;
    let progress: JobProgress = job.progress;
    let leaseLost = false;
    let heartbeatInFlight = false;
    const startedAt = performance.now();
    const cpuStart = process.cpuUsage();
    let peakRssBytes = process.memoryUsage.rss();
    const heartbeat = async () => {
      if (heartbeatInFlight || controller.signal.aborted) return;
      heartbeatInFlight = true;
      try {
        const state = await this.options.repository.heartbeat(job.id, this.workerId, progress);
        if (state.cancelRequested) controller.abort(new JobExecutionError({ category: "cancelled", retryable: false }));
      } catch {
        leaseLost = true;
        controller.abort(new JobExecutionError({ category: "worker_crash", retryable: true }));
      } finally {
        heartbeatInFlight = false;
      }
    };

    const interval = setInterval(() => { void heartbeat(); }, this.heartbeatIntervalMs);
    const resourceSampler = setInterval(() => { peakRssBytes = Math.max(peakRssBytes, process.memoryUsage.rss()); }, this.heartbeatIntervalMs);
    const timeout = setTimeout(() => controller.abort(new JobExecutionError({ category: "timeout", retryable: true })), job.timeoutSeconds * 1_000);
    const abortPromise = new Promise<never>((_, reject) => {
      if (controller.signal.aborted) reject(controller.signal.reason);
      else controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
    });
    void abortPromise.catch(() => {});
    try {
      await heartbeat();
      controller.signal.throwIfAborted();
      const resultRef = await Promise.race([
        handler({
          job,
          workerId: this.workerId,
          signal: controller.signal,
          reportProgress: async (next) => {
            progress = next;
            await heartbeat();
            controller.signal.throwIfAborted();
          },
        }),
        abortPromise,
      ]);
      if (controller.signal.aborted || leaseLost) throw controller.signal.reason;
      const completed = await this.options.repository.complete(job.id, this.workerId, resultRef);
      if (!completed) {
        this.options.logger.warn({ jobId: job.id, jobType: job.jobType }, "background job lease lost before completion");
      }
    } catch (error) {
      const failure = classifyFailure(error, controller.signal.reason, leaseLost);
      const backoff = failure.retryable ? computeBackoffSeconds(job.retryCount, this.random) : 0;
      const terminal = await this.options.repository.fail(job.id, this.workerId, failure, backoff);
      this.options.logger.warn({
        jobId: job.id,
        jobType: job.jobType,
        status: terminal?.status ?? "lease_lost",
        errorCategory: failure.category,
      }, "background job attempt ended");
    } finally {
      clearInterval(interval);
      clearInterval(resourceSampler);
      clearTimeout(timeout);
      const cpu = process.cpuUsage(cpuStart);
      this.options.logger.info({
        jobId: job.id,
        jobType: job.jobType,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        cpuUserMicros: cpu.user,
        cpuSystemMicros: cpu.system,
        peakRssBytes,
        activeWorkerJobs: 1,
        concurrencyLimit: 1,
      }, "background job resource usage");
    }
  }
}

export function computeBackoffSeconds(retryCount: number, random: () => number = Math.random): number {
  const base = Math.min(3600, 2 ** Math.min(Math.max(0, retryCount), 10));
  const jitter = Math.floor(Math.max(0, Math.min(0.999_999, random())) * Math.max(1, Math.ceil(base / 4)));
  return Math.min(3600, base + jitter);
}

function classifyFailure(error: unknown, abortReason: unknown, leaseLost: boolean): JobFailure {
  if (leaseLost) return { category: "worker_crash", retryable: true };
  const candidate = error instanceof JobExecutionError ? error : abortReason instanceof JobExecutionError ? abortReason : null;
  if (candidate) return candidate.failure;
  return { category: "internal", retryable: false };
}
