import type { JobHandler, JobType } from "./contracts.js";

const handlers = new Map<JobType, JobHandler>();

export function registerJobHandler(type: JobType, handler: JobHandler): void {
  if (handlers.has(type)) throw new Error(`JOB_HANDLER_ALREADY_REGISTERED:${type}`);
  handlers.set(type, handler);
}

export function getJobHandlers(): Partial<Record<JobType, JobHandler>> {
  return Object.fromEntries(handlers) as Partial<Record<JobType, JobHandler>>;
}
