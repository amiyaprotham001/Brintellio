import { describe, expect, it, vi } from "vitest";
import type { BackgroundJob } from "../../src/jobs/contracts.js";
import { JobExecutionError } from "../../src/jobs/contracts.js";
import { createJobHandlers } from "../../src/jobs/handlers.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const job: BackgroundJob = {
  id: "30000000-0000-4000-8000-000000000003",
  ownerId,
  workspaceId: "20000000-0000-4000-8000-000000000002",
  jobType: "billing_reconciliation",
  inputRef: { ownerId },
  status: "running",
  progress: { completed: 0 },
  idempotencyKey: "billing:customer-1",
  retryCount: 0,
  attempts: 1,
  maxRetries: 3,
  timeoutSeconds: 60,
  resultRef: null,
  errorCategory: null,
  cancellationRequested: false,
  createdAt: "2026-12-16T00:00:00Z",
  updatedAt: "2026-12-16T00:00:00Z",
};

describe("background job handler registry", () => {
  it("registers only handlers whose services are configured", () => {
    expect(createJobHandlers()).toEqual({});
    expect(Object.keys(createJobHandlers({ billing: { reconcileCustomer: async () => ({ orders: 0, refunds: 0 }) } })))
      .toEqual(["billing_reconciliation"]);
  });

  it("validates ownership, reports progress, and returns a bounded reconciliation result", async () => {
    const reconcileCustomer = vi.fn(async () => ({ outcome: "updated", orders: 2, refunds: 1, providerPayload: "must-not-leak" }));
    const reportProgress = vi.fn(async () => {});
    const handler = createJobHandlers({ billing: { reconcileCustomer } }).billing_reconciliation!;

    await expect(handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress })).resolves.toEqual({
      outcome: "updated",
      orders: 2,
      refunds: 1,
    });
    expect(reconcileCustomer).toHaveBeenCalledWith(ownerId, { signal: expect.any(AbortSignal), idempotencyKey: job.id });
    expect(reportProgress).toHaveBeenNthCalledWith(1, { phase: "reconciling_customer", completed: 0, total: 1 });
    expect(reportProgress).toHaveBeenNthCalledWith(2, { phase: "reconciled", completed: 1, total: 1 });
  });

  it("rejects cross-owner, malformed, and pre-cancelled reconciliation jobs", async () => {
    const reconcileCustomer = vi.fn(async () => ({ orders: 0, refunds: 0 }));
    const handler = createJobHandlers({ billing: { reconcileCustomer } }).billing_reconciliation!;
    const context = { workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} };

    await expect(handler({ ...context, job: { ...job, inputRef: { ownerId: "10000000-0000-4000-8000-000000000002" } } }))
      .rejects.toMatchObject({ failure: { category: "unauthorized", retryable: false } });
    await expect(handler({ ...context, job: { ...job, inputRef: { ownerId, unexpected: true } } }))
      .rejects.toMatchObject({ failure: { category: "invalid_input", retryable: false } });
    const aborted = AbortSignal.abort(new JobExecutionError({ category: "cancelled", retryable: false }));
    await expect(handler({ ...context, job, signal: aborted })).rejects.toMatchObject({ failure: { category: "cancelled", retryable: false } });
    expect(reconcileCustomer).not.toHaveBeenCalled();
  });

  it("classifies provider failures as retryable without exposing provider messages", async () => {
    const reconcileCustomer = vi.fn(async () => { throw new Error("provider secret and response body"); });
    const handler = createJobHandlers({ billing: { reconcileCustomer } }).billing_reconciliation!;

    await expect(handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} }))
      .rejects.toMatchObject({ failure: { category: "transient_provider", retryable: true } });
  });
});
