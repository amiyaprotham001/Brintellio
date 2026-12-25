import { describe, expect, it, vi } from "vitest";
import type { AiGateway } from "../../src/ai-gateway.js";
import type { BackgroundJob } from "../../src/jobs/contracts.js";
import type { SupabaseAssistantRepository } from "../../src/assistant/repository.js";
import { createAssistantJobHandler } from "../../src/assistant/worker.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const workflowId = "30000000-0000-4000-8000-000000000003";
const conversationId = "40000000-0000-4000-8000-000000000004";
const taskId = "50000000-0000-4000-8000-000000000005";

function makeJob(): BackgroundJob {
  return {
    id: taskId, ownerId, workspaceId, jobType: "assistant", inputRef: { workflowId }, status: "running",
    progress: { completed: 0 }, idempotencyKey: "assistant:task", retryCount: 0, attempts: 1, maxRetries: 2,
    timeoutSeconds: 180, resultRef: null, errorCategory: null, cancellationRequested: false,
    createdAt: "2026-12-25T00:00:00Z", updatedAt: "2026-12-25T00:00:00Z",
  };
}

function setup(contextType: "general" | "documents" = "general", sections: Array<Record<string, unknown>> = []) {
  const workflow = {
    id: workflowId, owner_id: ownerId, workspace_id: workspaceId, feature: "assistant", idempotency_key: "60000000-0000-4000-8000-000000000006",
    request_hash: "a".repeat(64), status: "queued", input: { conversationId, content: "Explain the selected material." },
    result: null, error_code: null, created_at: "2026-12-25T00:00:00Z", updated_at: "2026-12-25T00:00:00Z",
  };
  const conversation = {
    id: conversationId, owner_id: ownerId, workspace_id: workspaceId, creation_key: "70000000-0000-4000-8000-000000000007",
    creation_hash: "b".repeat(64), context_type: contextType,
    context_refs: contextType === "documents" ? [{ type: "document", id: "80000000-0000-4000-8000-000000000008", title: "Report.pdf" }] : [],
    title: "Conversation", updated_at: "2026-12-25T00:00:00Z",
  };
  const calls: unknown[] = [];
  const repository = {
    getWorkflow: vi.fn(async () => workflow),
    getConversationRow: vi.fn(async () => conversation),
    conversationMessages: vi.fn(async () => [{ role: "user", content: "Explain the selected material." }]),
    searchContext: vi.fn(async () => sections),
    updateState: vi.fn(async (state: unknown) => { calls.push(state); }),
  } as unknown as SupabaseAssistantRepository;
  const gateway = { run: vi.fn(async ({ task }: { task: string }) => ({ output: task === "assistant_reply"
    ? { text: "A careful response.", citations: [sections[0]?.id] }
    : { text: "A careful response." } })) } as unknown as AiGateway;
  return { handler: createAssistantJobHandler({ repository, gateway }), repository, gateway, calls, workflow, conversation };
}

describe("general assistant durable worker", () => {
  it("runs uncited general conversation, then atomically persists the assistant message with its task", async () => {
    const { handler, gateway, repository } = setup();
    const result = await handler({ job: makeJob(), workerId: "90000000-0000-4000-8000-000000000009", signal: new AbortController().signal, reportProgress: async () => {} });
    expect(gateway.run).toHaveBeenCalledWith(expect.objectContaining({ task: "assistant_chat", input: { text: expect.stringContaining("Explain the selected material.") } }));
    expect(repository.updateState).toHaveBeenLastCalledWith(expect.objectContaining({
      status: "completed", assistantRequestKey: expect.any(String), result: { assistantMessage: expect.objectContaining({ role: "assistant", content: "A careful response.", citations: [] }) },
    }));
    expect(result).toEqual({ workflowId, messageId: workflowId });
  });

  it("rechecks selected document ownership and persists only cited retrieved sections", async () => {
    const section = {
      id: "a0000000-0000-4000-8000-00000000000a", asset_id: "80000000-0000-4000-8000-000000000008",
      content_hash: "c".repeat(64), processing_version: "extract-v1", section_number: 2,
      page_start: 3, page_end: 3, text_content: "Evidence from the selected report.",
    };
    const { handler, gateway, repository } = setup("documents", [section]);
    await handler({ job: makeJob(), workerId: "90000000-0000-4000-8000-000000000009", signal: new AbortController().signal, reportProgress: async () => {} });
    expect(repository.searchContext).toHaveBeenCalledWith(ownerId, workspaceId, expect.objectContaining({ context_type: "documents" }), "Explain the selected material.");
    expect(gateway.run).toHaveBeenCalledWith(expect.objectContaining({ task: "assistant_reply", input: expect.objectContaining({ sources: [{ id: section.id, version: "extract-v1:" + "c".repeat(64) + ":2" }] }) }));
    expect(repository.updateState).toHaveBeenLastCalledWith(expect.objectContaining({
      result: { assistantMessage: expect.objectContaining({ citations: [expect.objectContaining({ resourceId: section.asset_id, pageNumber: 3 })] }) },
    }));
  });

  it("does not call the model for an invalid cross-owner job reference", async () => {
    const { handler, gateway } = setup();
    const badJob = { ...makeJob(), ownerId: "20000000-0000-4000-8000-000000000002" };
    await expect(handler({ job: badJob, workerId: "90000000-0000-4000-8000-000000000009", signal: new AbortController().signal, reportProgress: async () => {} }))
      .rejects.toMatchObject({ failure: { category: "unauthorized", retryable: false } });
    expect(gateway.run).not.toHaveBeenCalled();
  });
});
