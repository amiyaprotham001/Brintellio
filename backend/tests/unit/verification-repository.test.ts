import { describe, expect, it, vi } from "vitest";
import { AiFeatureServiceError } from "../../src/ai-feature-routes.js";
import { loadConfig } from "../../src/config.js";
import { createVerificationApplicationService, SupabaseVerificationRepository } from "../../src/verify/repository.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const workflowId = "30000000-0000-4000-8000-000000000003";
const requestId = "40000000-0000-4000-8000-000000000004";
const config = loadConfig({
  NODE_ENV: "test", SUPABASE_URL: "https://database.example", SUPABASE_ANON_KEY: "publishable", SUPABASE_SERVICE_ROLE_KEY: "service-secret",
});

function sourceRecord() {
  return {
    id: "openalex:0123456789abcdef0123456789abcdef", referenceId: `verify:${workflowId}:0`, version: "a".repeat(64),
    title: "Indexed research abstract", url: "https://doi.org/10.1234/research", publisher: "Research authors",
    publishedAt: "2025-01-01", retrievedAt: "2026-12-25T10:00:00.000Z", providerId: "openalex", publicationType: "journal-article",
    material: "Private abstract excerpt", relatedAssertions: [0], role: "unclassified", quality: "Primary/secondary role unclassified",
    qualityMethod: "Provider metadata is incomplete.",
  };
}

function workflow(overrides: Record<string, unknown> = {}) {
  return {
    id: workflowId, owner_id: ownerId, workspace_id: workspaceId, feature: "verify", idempotency_key: requestId,
    request_hash: "b".repeat(64), status: "completed_with_limitations", input: { claim: "A factual claim that requires evidence review." },
    result: {
      assessment: "mixed", confidence: "low", confidenceMethod: "Qualitative evidence sufficiency.",
      assertions: [{ index: 0, text: "A claim segment." }],
      summary: "The retrieved evidence is mixed.", sources: [sourceRecord()],
      evidence: [{ kind: "supporting", statement: "A retrieved excerpt", sourceIds: [sourceRecord().id] }],
      uncertainty: ["Coverage is incomplete."], limitations: ["Primary status was not verified."],
    },
    error_code: null, created_at: "2026-12-25T10:00:00.000Z", updated_at: "2026-12-25T10:01:00.000Z", ...overrides,
  };
}

describe("Verify persistence service", () => {
  it("submits an atomic, owner-scoped workflow with a private service key", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("[]", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ workflow_id: workflowId, job_id: "50000000-0000-4000-8000-000000000005", status: "queued" }]), { status: 200 }));
    const service = createVerificationApplicationService(new SupabaseVerificationRepository(config, fetcher));
    const input = { claim: "A factual claim that requires evidence review." };
    await expect(service.submit(ownerId, requestId, input)).resolves.toEqual({ data: { taskId: workflowId, status: "queued" } });
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(`owner_id=eq.${ownerId}`);
    expect(fetcher.mock.calls[1]?.[0]).toEqual(new URL("https://database.example/rest/v1/rpc/enqueue_verification_workflow"));
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({ headers: { apikey: "service-secret", authorization: "Bearer service-secret" } });
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({ p_owner_id: ownerId, p_input: input, p_request_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
  });

  it("rejects idempotency-key reuse with a different claim", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([workflow()]), { status: 200 }));
    const service = createVerificationApplicationService(new SupabaseVerificationRepository(config, fetcher));
    await expect(service.submit(ownerId, requestId, { claim: "A different factual claim needing review." }))
      .rejects.toBeInstanceOf(AiFeatureServiceError);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("returns durable history and public evidence without exposing stored working excerpts", async () => {
    const requested: string[] = [];
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input.toString());
      requested.push(url.toString());
      return new Response(JSON.stringify(url.pathname.endsWith("/personal_workspaces") ? [{ id: workspaceId }] : [workflow()]), { status: 200 });
    });
    const repository = new SupabaseVerificationRepository(config, fetcher);
    const service = createVerificationApplicationService(repository);
    expect(await repository.authorize(ownerId, workspaceId)).toBe(true);
    await expect(service.list(ownerId)).resolves.toMatchObject({
      data: { items: [{ id: workflowId, claim: "A factual claim that requires evidence review.", status: "completed_with_limitations" }] },
      page: { nextCursor: null },
    });
    const detail = await service.get(ownerId, workflowId);
    expect(detail).toMatchObject({
      id: workflowId, status: "completed_with_limitations",
      result: {
        assessment: "mixed", confidence: "low", uncertainty: ["Coverage is incomplete."],
        evidence: [{ kind: "supporting", sourceIds: [sourceRecord().id] }],
        sources: [{ id: sourceRecord().id, quality: "Primary/secondary role unclassified" }],
      },
    });
    expect(JSON.stringify(detail)).not.toContain("Private abstract excerpt");
    expect(requested.every((url) => url.includes(`owner_id=eq.${ownerId}`))).toBe(true);
  });

  it("resolves only the exact evidence version for the owner and active verification workflow", async () => {
    const requested: string[] = [];
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      requested.push(String(input));
      return new Response(JSON.stringify([workflow({ status: "running" })]), { status: 200 });
    });
    const repository = new SupabaseVerificationRepository(config, fetcher);
    const resolver = repository.createSourceResolver();
    const reference = { id: `verify:${workflowId}:0`, version: "a".repeat(64) };
    await expect(resolver.resolve(ownerId, workspaceId, [reference])).resolves.toMatchObject([{
      id: reference.id, version: reference.version, text: expect.stringContaining("Private abstract excerpt"),
    }]);
    await expect(resolver.resolve("90000000-0000-4000-8000-000000000009", workspaceId, [reference])).resolves.toEqual([]);
    await expect(resolver.resolve(ownerId, "90000000-0000-4000-8000-000000000009", [reference])).resolves.toEqual([]);
    await expect(resolver.resolve(ownerId, workspaceId, [{ ...reference, version: "c".repeat(64) }])).resolves.toEqual([]);
    expect(requested).toHaveLength(4);
  });
});
