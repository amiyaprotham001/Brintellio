import { describe, expect, it, vi } from "vitest";
import type { AiGateway } from "../../src/ai-gateway.js";
import { JobExecutionError, type BackgroundJob } from "../../src/jobs/contracts.js";
import type { SupabaseVerificationRepository } from "../../src/verify/repository.js";
import { createVerificationJobHandler } from "../../src/verify/worker.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const workflowId = "30000000-0000-4000-8000-000000000003";
const jobId = "40000000-0000-4000-8000-000000000004";
const claim = "The figure was 10, but it was 12.";
const job: BackgroundJob = {
  id: jobId, ownerId, workspaceId, jobType: "verification", inputRef: { workflowId }, status: "running", progress: {},
  idempotencyKey: `verify:${workflowId}`, retryCount: 0, attempts: 1, maxRetries: 2, timeoutSeconds: 300,
  resultRef: null, errorCategory: null, cancellationRequested: false, createdAt: "2026-12-25T10:00:00.000Z", updatedAt: "2026-12-25T10:00:00.000Z",
};

function json(value: unknown) { return new Response(JSON.stringify(value), { status: 200 }); }

function createFetcher() {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(input.toString());
    const query = url.searchParams.get("search") ?? url.searchParams.get("query.bibliographic") ?? url.searchParams.get("gsrsearch") ?? "";
    const newer = /Assertion: it was 12/i.test(query);
    if (url.hostname === "en.wikipedia.org") return json({ query: { pages: [{
      title: "Historical figures", fullurl: "https://en.wikipedia.org/wiki/Historical_figures", extract: "A secondary source reports historical context for the figures.",
    }] } });
    if (url.hostname === "api.openalex.org") return json({ results: [{
      id: `https://openalex.org/${newer ? "W202" : "W101"}`, doi: `https://doi.org/10.5555/${newer ? "newer" : "older"}`,
      title: `Scholarly record ${newer ? "12" : "10"}`, publication_year: 2025, type: "article", type_crossref: "journal-article",
      abstract_inverted_index: { The: [0], measured: [1], figure: [2], is: [3], [newer ? "12" : "10"]: [4], units: [5] }, authorships: [],
    }] });
    return json({ message: { items: [{
      DOI: `10.5556/${newer ? "newer" : "older"}`, title: [`Crossref record ${newer ? "12" : "10"}`],
      abstract: `<jats:p>The indexed abstract describes the figure ${newer ? "12" : "10"}.</jats:p>`,
      publisher: "Example Journal", type: "journal-article", published: { "date-parts": [[2025]] },
    }] } });
  });
}

function repository() {
  const row = { id: workflowId, owner_id: ownerId, workspace_id: workspaceId, status: "queued", input: { claim } };
  return {
    api: {
      getWorkflow: vi.fn(async () => row),
      updateState: vi.fn(async () => true),
    } as unknown as SupabaseVerificationRepository,
  };
}

describe("trusted Verify worker pipeline", () => {
  it("decomposes a compound claim, searches independent providers, records contradictions, and calibrates confidence", async () => {
    const repo = repository();
    const fetcher = createFetcher();
    const gateway = {
      run: vi.fn(async ({ input }: { input: { text: string } }) => {
        const payload = JSON.parse(input.text) as { assertions: Array<{ index: number; sourceIds: string[] }> };
        return { output: { claims: payload.assertions.map((assertion) => ({
          index: assertion.index,
          status: assertion.index === 0 ? "supported" : "contradicted",
          supportingSourceIds: assertion.index === 0 ? assertion.sourceIds.slice(0, 2) : [],
          conflictingSourceIds: assertion.index === 1 ? assertion.sourceIds.slice(0, 2) : [],
          contextSourceIds: [], insufficientSourceIds: [], uncertainty: [], confidence: "moderate",
        })) } };
      }),
    } as unknown as AiGateway;
    const progress = vi.fn(async () => {});
    const handler = createVerificationJobHandler({ repository: repo.api, gateway, fetcher, openAlexApiKey: "openalex-test-key-1234567890" });

    const result = await handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: progress });

    expect(result).toMatchObject({ workflowId, assessment: "mixed", confidence: "low" });
    expect(fetcher).toHaveBeenCalledTimes(6);
    expect(gateway.run).toHaveBeenCalledOnce();
    const persisted = vi.mocked(repo.api.updateState).mock.calls.at(-1)?.[0].result;
    expect(persisted).toMatchObject({
      claim, assessment: "mixed", confidence: "low",
      evidence: expect.arrayContaining([
        expect.objectContaining({ kind: "supporting", sourceIds: [expect.stringMatching(/^(?:wikipedia|openalex):/)] }),
        expect.objectContaining({ kind: "conflicting", sourceIds: [expect.stringMatching(/^(?:wikipedia|openalex):/)] }),
      ]),
      sources: expect.arrayContaining([
        expect.objectContaining({ role: "secondary", quality: "Secondary source" }),
        expect.objectContaining({ role: "unclassified", quality: "Primary/secondary role unclassified" }),
      ]),
      confidenceMethod: expect.stringContaining("not a probability"),
      limitations: expect.arrayContaining([expect.stringContaining("Primary/secondary role")]),
    });
    const output = vi.mocked(gateway.run).mock.calls[0]?.[0].input as { sources: Array<{ id: string; version: string }> };
    expect(output.sources.length).toBeGreaterThan(0);
    expect(output.sources.every((source) => source.id.startsWith(`verify:${workflowId}:`))).toBe(true);
    expect(progress).toHaveBeenCalledTimes(4);
  });

  it("fails closed when assessment citations cross assertion scope", async () => {
    const repo = repository();
    const gateway = {
      run: vi.fn(async ({ input }: { input: { text: string } }) => {
        const payload = JSON.parse(input.text) as { assertions: Array<{ index: number; sourceIds: string[] }> };
        return { output: { claims: payload.assertions.map((assertion) => ({
      index: assertion.index, status: "supported", supportingSourceIds: [payload.assertions[1]?.sourceIds.find((id) => !payload.assertions[0]?.sourceIds.includes(id)) ?? assertion.sourceIds[0]],
          conflictingSourceIds: [], contextSourceIds: [], insufficientSourceIds: [], uncertainty: [], confidence: "moderate",
        })) } };
      }),
    } as unknown as AiGateway;
    const handler = createVerificationJobHandler({ repository: repo.api, gateway, fetcher: createFetcher(), openAlexApiKey: "openalex-test-key-1234567890" });
    await handler({ job, workerId: "60000000-0000-4000-8000-000000000006", signal: new AbortController().signal, reportProgress: async () => {} });
    const persisted = vi.mocked(repo.api.updateState).mock.calls.at(-1)?.[0].result;
    expect(persisted).toMatchObject({
      assessment: "insufficient_information", confidence: "not_assessed",
      limitations: expect.arrayContaining([expect.stringContaining("assessment was incomplete")]),
    });
    expect(persisted?.evidence).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "context" })]));
  });

  it("marks the workflow failed when the final leased attempt times out", async () => {
    const repo = repository();
    const handler = createVerificationJobHandler({
      repository: repo.api,
      gateway: {} as AiGateway,
      fetcher: createFetcher(),
    });
    const timeout = new JobExecutionError({ category: "timeout", retryable: true });
    await expect(handler({
      job: { ...job, retryCount: job.maxRetries },
      workerId: "60000000-0000-4000-8000-000000000006",
      signal: AbortSignal.abort(timeout),
      reportProgress: async () => {},
    })).rejects.toBe(timeout);
    const statuses = vi.mocked(repo.api.updateState).mock.calls.map(([value]) => value.status);
    expect(statuses).toEqual(["running", "failed"]);
    expect(vi.mocked(repo.api.updateState).mock.calls[1]?.[0].errorCode).toBe("VERIFY_EXECUTION_FAILED");
  });
});
