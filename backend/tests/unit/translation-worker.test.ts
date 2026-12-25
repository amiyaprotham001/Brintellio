import { describe, expect, it, vi } from "vitest";
import type { AiGateway } from "../../src/ai-gateway.js";
import type { BackgroundJob } from "../../src/jobs/contracts.js";
import { SupabaseTranslationRepository, approvedTranslationCapabilities } from "../../src/translation/repository.js";
import { createTranslationJobHandler } from "../../src/translation/worker.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const workflowId = "30000000-0000-4000-8000-000000000003";
const taskId = "40000000-0000-4000-8000-000000000004";

function makeJob(retryCount = 0): BackgroundJob {
  return {
    id: taskId, ownerId, workspaceId, jobType: "translation", inputRef: { workflowId }, status: "running",
    progress: { completed: 0 }, idempotencyKey: "translation:task", retryCount, attempts: retryCount + 1, maxRetries: 2,
    timeoutSeconds: 180, resultRef: null, errorCategory: null, cancellationRequested: false,
    createdAt: "2026-12-25T00:00:00Z", updatedAt: "2026-12-25T00:00:00Z",
  };
}

function setup(output: unknown, retryCount = 0) {
  const workflow = {
    id: workflowId, owner_id: ownerId, workspace_id: workspaceId, feature: "translate", idempotency_key: "50000000-0000-4000-8000-000000000005",
    request_hash: "a".repeat(64), status: "queued", input: { text: "Hello world", sourceLanguage: "auto", targetLanguage: "fr", mode: "translate" },
    result: null, error_code: null, created_at: "2026-12-25T00:00:00Z", updated_at: "2026-12-25T00:00:00Z",
  };
  const repository = {
    getWorkflow: vi.fn(async () => workflow),
    updateState: vi.fn(async () => {}),
  } as unknown as SupabaseTranslationRepository;
  const gateway = { run: vi.fn(async () => ({ output })) } as unknown as AiGateway;
  const handler = createTranslationJobHandler({ repository, gateway });
  return { handler, repository, gateway, workflow, job: makeJob(retryCount) };
}

describe("durable translation worker", () => {
  it("uses the translation task, approved language options, and stores validated detected output", async () => {
    const { handler, repository, gateway, job } = setup({ translatedText: "Bonjour le monde", sourceLanguage: "en", targetLanguage: "FR" });
    await handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} });
    expect(gateway.run).toHaveBeenCalledWith(expect.objectContaining({
      task: "translate", input: expect.objectContaining({ options: expect.objectContaining({ approvedLanguages: expect.arrayContaining(["en", "bn", "fr"]) }) }),
    }));
    expect(repository.updateState).toHaveBeenLastCalledWith(expect.objectContaining({
      status: "completed", result: { result: { mode: "translate", output: "Bonjour le monde", sourceLanguage: "en", targetLanguage: "fr", style: null } },
    }));
  });

  it("fails closed when a provider returns an unapproved target or malformed text", async () => {
    const { handler, repository } = setup({ translatedText: "Hallo", sourceLanguage: "en", targetLanguage: "de-AT" }, 2);
    await expect(handler({ job: makeJob(2), workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} }))
      .rejects.toMatchObject({ failure: { category: "transient_provider", retryable: true } });
    expect(repository.updateState).toHaveBeenLastCalledWith(expect.objectContaining({ status: "failed", errorCode: "TRANSLATION_EXECUTION_FAILED" }));
    expect(approvedTranslationCapabilities.maxInputCharacters).toBe(7000);
  });
});
