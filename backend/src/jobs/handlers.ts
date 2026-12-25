import { z } from "zod";
import { JobExecutionError, type JobHandler, type JobType } from "./contracts.js";
import type { PolarBillingService } from "../billing/service.js";

export type JobHandlerServices = {
  billing?: Pick<PolarBillingService, "reconcileCustomer">;
  research?: JobHandler;
  verification?: JobHandler;
  assistant?: JobHandler;
  translation?: JobHandler;
};

const ownerInput = z.object({ ownerId: z.string().uuid() }).strict();

export function createJobHandlers(services: JobHandlerServices = {}): Partial<Record<JobType, JobHandler>> {
  const handlers: Partial<Record<JobType, JobHandler>> = {};

  if (services.billing) {
    handlers.billing_reconciliation = async ({ job, signal, reportProgress }) => {
      const input = ownerInput.safeParse(job.inputRef);
      if (!input.success || !job.ownerId || !job.workspaceId) {
        throw new JobExecutionError({ category: "invalid_input", retryable: false });
      }
      if (input.data.ownerId !== job.ownerId) {
        throw new JobExecutionError({ category: "unauthorized", retryable: false });
      }
      signal.throwIfAborted();
      await reportProgress({ phase: "reconciling_customer", completed: 0, total: 1 });

      let result: Awaited<ReturnType<PolarBillingService["reconcileCustomer"]>>;
      try {
        result = await services.billing!.reconcileCustomer(input.data.ownerId, {
          signal,
          idempotencyKey: job.id,
        });
      } catch {
        if (signal.aborted) throw signal.reason;
        throw new JobExecutionError({ category: "transient_provider", retryable: true });
      }

      signal.throwIfAborted();
      await reportProgress({ phase: "reconciled", completed: 1, total: 1 });
      return {
        outcome: result?.outcome ?? "unknown",
        orders: result.orders,
        refunds: result.refunds,
      };
    };
  }

  if (services.research) handlers.research = services.research;
  if (services.verification) handlers.verification = services.verification;
  if (services.assistant) handlers.assistant = services.assistant;
  if (services.translation) handlers.translation = services.translation;

  return handlers;
}
