import { describe, expect, it, vi } from "vitest";
import type { AiGateway } from "../../src/ai-gateway.js";
import { createResearchJobHandler } from "../../src/research/worker.js";
import type { SupabaseResearchRepository } from "../../src/research/repository.js";
import type { BackgroundJob } from "../../src/jobs/contracts.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const workflowId = "30000000-0000-4000-8000-000000000003";
const jobId = "40000000-0000-4000-8000-000000000004";

const job: BackgroundJob = {
  id: jobId, ownerId, workspaceId, jobType: "research", inputRef: { workflowId }, status: "running", progress: {},
  idempotencyKey: `research:${workflowId}`, retryCount: 0, attempts: 1, maxRetries: 2, timeoutSeconds: 300,
  resultRef: null, errorCategory: null, cancellationRequested: false, createdAt: "2026-12-24T16:00:00.000Z", updatedAt: "2026-12-24T16:00:00.000Z",
};

function response(value: unknown) { return new Response(JSON.stringify(value), { status: 200 }); }

describe("durable Research worker", () => {
  it("retrieves evidence, persists workflow stages, and builds a partial report without an AI provider", async () => {
    const row = {
      id: workflowId, owner_id: ownerId, workspace_id: workspaceId, input: {
        question: "What does the public evidence say about this research topic?", depth: "quick", scope: { resourceTypes: ["web"] },
      },
    };
    const repository = {
      get: vi.fn(async () => row),
      updateState: vi.fn(async () => true),
    } as unknown as SupabaseResearchRepository;
    const fetcher = vi.fn(async () => response({ query: { pages: [{
      title: "Research topic", fullurl: "https://en.wikipedia.org/wiki/Research_topic", extract: "A retrieved source excerpt with relevant context.",
    }] } }));
    const reportProgress = vi.fn(async () => {});
    const handler = createResearchJobHandler({ repository, gateway: null, fetcher });

    const result = await handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress });

    expect(result).toMatchObject({ workflowId, sourceCount: 1, outcome: "completed_with_limitations" });
    const states = vi.mocked(repository.updateState).mock.calls.map(([input]) => input.status);
    expect(states).toEqual(["retrieving_sources", "analyzing_evidence", "preparing_report", "completed_with_limitations"]);
    const terminalResult = vi.mocked(repository.updateState).mock.calls.at(-1)?.[0].result;
    expect(terminalResult?.report).toMatchObject({
      question: row.input.question,
      sources: [{ title: "Research topic", url: "https://en.wikipedia.org/wiki/Research_topic" }],
      evidence: [{ statement: "A retrieved source excerpt with relevant context.", sourceIds: expect.arrayContaining([expect.stringMatching(/^wikipedia:/)]) }],
      limitations: expect.arrayContaining([expect.stringContaining("AI synthesis is not configured")]),
    });
    expect(reportProgress).toHaveBeenCalledTimes(4);
  });

  it("rejects malformed references and refuses to process another workspace's workflow", async () => {
    const repository = {
      get: vi.fn(async () => ({ id: workflowId, owner_id: ownerId, workspace_id: "50000000-0000-4000-8000-000000000005", input: {} })),
      updateState: vi.fn(),
    } as unknown as SupabaseResearchRepository;
    const handler = createResearchJobHandler({ repository, gateway: null });
    await expect(handler({ job: { ...job, inputRef: { prompt: "private request" } }, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} }))
      .rejects.toMatchObject({ failure: { category: "invalid_input", retryable: false } });
    await expect(handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} }))
      .rejects.toMatchObject({ failure: { category: "unauthorized", retryable: false } });
    expect(repository.updateState).not.toHaveBeenCalled();
  });

  it("maps verified AI citation references back to the public source records in the report", async () => {
    const row = { id: workflowId, owner_id: ownerId, workspace_id: workspaceId, input: {
      question: "What does the evidence say about this research topic?", depth: "quick", scope: { resourceTypes: ["web"] },
    } };
    const repository = {
      get: vi.fn(async () => row),
      updateState: vi.fn(async () => true),
    } as unknown as SupabaseResearchRepository;
    const gateway = { run: vi.fn(async ({ input: requestInput }: { input: { sources: Array<{ id: string }> } }) => ({
      output: { text: "The cited source provides context for the question.", citations: [requestInput.sources[0]!.id] },
    })) } as unknown as AiGateway;
    const fetcher = vi.fn(async () => response({ query: { pages: [{
      title: "Research topic", fullurl: "https://en.wikipedia.org/wiki/Research_topic", extract: "A retrieved source excerpt with relevant context.",
    }] } }));
    const handler = createResearchJobHandler({ repository, gateway, fetcher });
    await handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} });
    const calls = vi.mocked(repository.updateState).mock.calls;
    const report = calls.at(-1)?.[0].result?.report as { mainFindings: Array<{ sourceIds: string[] }> };
    expect(gateway.run).toHaveBeenCalledWith(expect.objectContaining({
      task: "research_synthesis", requestId: jobId,
      input: expect.objectContaining({ sources: [{ id: `research:${workflowId}:0`, version: expect.any(String) }] }),
    }));
    expect(report.mainFindings[0]?.sourceIds).toEqual([expect.stringMatching(/^wikipedia:/)]);
  });
});
