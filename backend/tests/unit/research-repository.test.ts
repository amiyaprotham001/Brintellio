import { describe, expect, it, vi } from "vitest";
import { AiFeatureServiceError } from "../../src/ai-feature-routes.js";
import { loadConfig } from "../../src/config.js";
import { createResearchApplicationService, SupabaseResearchRepository } from "../../src/research/repository.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const taskId = "30000000-0000-4000-8000-000000000003";
const key = "40000000-0000-4000-8000-000000000004";
const config = loadConfig({
  NODE_ENV: "test", SUPABASE_URL: "https://database.example", SUPABASE_ANON_KEY: "publishable", SUPABASE_SERVICE_ROLE_KEY: "service-secret",
});

function workflow(overrides: Record<string, unknown> = {}) {
  return {
    id: taskId, owner_id: ownerId, workspace_id: workspaceId, feature: "research", idempotency_key: key,
    request_hash: "a".repeat(64), status: "failed", input: { question: "What does the research evidence say about this issue?", depth: "standard" },
    result: { sources: [{
      id: "openalex:source", referenceId: `research:${taskId}:0`, version: "b".repeat(64), title: "Evidence paper", url: "https://doi.org/10.1234/evidence",
      publisher: "Researcher", publishedAt: "2025-01-01", retrievedAt: "2026-12-24T16:00:00.000Z", providerId: "openalex", material: "Private internal source body",
    }], report: { executiveSummary: "Evidence summary" } }, error_code: "RESEARCH_EXECUTION_FAILED",
    created_at: "2026-12-24T16:00:00.000Z", updated_at: "2026-12-24T16:01:00.000Z", ...overrides,
  };
}

describe("Research persistence and application service", () => {
  it("durably submits owner-scoped idempotent work through the atomic enqueue RPC", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("[]", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ workflow_id: taskId, job_id: "50000000-0000-4000-8000-000000000005", status: "queued" }]), { status: 200 }));
    const repository = new SupabaseResearchRepository(config, fetcher);
    const service = createResearchApplicationService(repository);
    const input = { question: "What does the research evidence say about this issue?", depth: "standard" as const, scope: { resourceTypes: ["academic"] as Array<"academic" | "web"> } };

    await expect(service.submit(ownerId, key, input)).resolves.toEqual({ data: { taskId, status: "queued" } });
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("owner_id=eq.");
    expect(fetcher.mock.calls[1]?.[0]).toEqual(new URL("https://database.example/rest/v1/rpc/enqueue_research_workflow"));
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({ method: "POST", headers: { apikey: "service-secret", authorization: "Bearer service-secret" } });
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({
      p_owner_id: ownerId, p_idempotency_key: key, p_input: input, p_request_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it("rejects reuse of an idempotency key for different research input", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([workflow()]), { status: 200 }));
    const service = createResearchApplicationService(new SupabaseResearchRepository(config, fetcher));
    await expect(service.submit(ownerId, key, { question: "A different research question with enough characters?", depth: "quick" }))
      .rejects.toBeInstanceOf(AiFeatureServiceError);
    await expect(service.submit(ownerId, key, { question: "A different research question with enough characters?", depth: "quick" }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("returns durable task history and strips internal evidence text from task details", async () => {
    const requestedUrls: string[] = [];
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input.toString());
      requestedUrls.push(url.toString());
      return new Response(JSON.stringify(url.pathname.endsWith("/ai_feature_workflow_retries") ? [] : [workflow()]), { status: 200 });
    });
    const repository = new SupabaseResearchRepository(config, fetcher);
    const service = createResearchApplicationService(repository);
    await expect(service.get(ownerId, taskId)).resolves.toMatchObject({
      id: taskId, status: "failed", actions: { retry: true, cancel: false },
      sources: [{ id: "openalex:source", title: "Evidence paper" }],
      report: { executiveSummary: "Evidence summary" },
    });
    expect(JSON.stringify(await service.get(ownerId, taskId))).not.toContain("Private internal source body");
    expect(requestedUrls[0]).toContain(`owner_id=eq.${ownerId}`);
    expect(requestedUrls[0]).toContain(`id=eq.${taskId}`);
  });

  it("removes retry after the capped number of durable retry attempts", async () => {
    const retryRows = [0, 1, 2].map((index) => ({
      id: `50000000-0000-4000-8000-00000000000${index + 5}`, owner_id: ownerId, workflow_id: taskId,
    }));
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input.toString());
      return new Response(JSON.stringify(url.pathname.endsWith("/ai_feature_workflow_retries") ? retryRows : [workflow()]), { status: 200 });
    });
    const service = createResearchApplicationService(new SupabaseResearchRepository(config, fetcher));
    await expect(service.get(ownerId, taskId)).resolves.toMatchObject({ status: "failed", actions: { retry: false } });
  });

  it("resolves synthesis evidence only for the owning workflow and exact stored version", async () => {
    const requestedUrls: string[] = [];
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      requestedUrls.push(String(input));
      return new Response(JSON.stringify([workflow({ status: "analyzing_evidence" })]), { status: 200 });
    });
    const repository = new SupabaseResearchRepository(config, fetcher);
    const resolver = repository.createSourceResolver();
    const refs = [{ id: "research:30000000-0000-4000-8000-000000000003:0", version: "b".repeat(64) }];
    await expect(resolver.resolve(ownerId, workspaceId, refs)).resolves.toMatchObject([{ id: refs[0]!.id, text: expect.stringContaining("Private internal source body") }]);
    await expect(resolver.resolve("90000000-0000-4000-8000-000000000009", workspaceId, refs)).resolves.toEqual([]);
    const invalid = await resolver.resolve(ownerId, workspaceId, [{ ...refs[0]!, version: "c".repeat(64) }]);
    expect(invalid).toEqual([]);
    expect(requestedUrls).toHaveLength(3);
  });
});
