import { describe, expect, it, vi } from "vitest";
import { AiGateway, type AiExecutionRequest, type AiModelResult, type AiSourceResolver, type AiStoredResult, type AiUsageStore } from "../../src/ai-gateway.js";
import { ExactResponseCache } from "../../src/ai-cache.js";
import { estimateCostMicrosUsd } from "../../src/ai-accounting.js";
import type { ModelRegistration } from "../../src/model-registry.js";
import { AiProviderError } from "../../src/ai-provider-errors.js";

const model: ModelRegistration = {
  providerId: "verified-test-provider",
  modelId: "verified-test-model",
  modelVersion: "2026-01",
  inputLimit: 20_000,
  outputLimit: 4_000,
  modalities: ["text"],
  capabilities: {
    text: "verified_supported",
    structured_output: "verified_supported",
    audio_output: "verified_unsupported",
    embeddings: "verified_unsupported",
    streaming: "verified_unsupported",
    prompt_caching: "verified_unsupported",
    batch: "verified_unsupported",
  },
  inputPriceMicrosPerMillion: 1_000_000,
  cachedInputPriceMicrosPerMillion: 500_000,
  outputPriceMicrosPerMillion: 2_000_000,
  officialDocumentation: "https://provider.example/docs/model",
  priceSource: "https://provider.example/pricing",
  verifiedAt: new Date().toISOString(),
  availability: "enabled",
};

function setup(options: {
  byokAllowed?: boolean;
  execute?: (request: AiExecutionRequest) => Promise<AiModelResult>;
  duplicate?: boolean;
  promptVersion?: string;
  timeoutMs?: number;
  featureKeys?: string[];
  sourceResolver?: AiSourceResolver;
  permissionVersion?: string;
  authorized?: boolean;
  cache?: ExactResponseCache<unknown>;
  models?: ModelRegistration[];
} = {}) {
  const events: Parameters<AiUsageStore["record"]>[0][] = [];
  const settlements: Parameters<AiUsageStore["settle"]>[0][] = [];
  const reservations: Parameters<AiUsageStore["reserve"]>[0][] = [];
  const reservationsByRequest = new Map<string, string>();
  const resultsByRequest = new Map<string, AiStoredResult>();
  let nextReservation = 0;
  const record = vi.fn(async (event: Parameters<AiUsageStore["record"]>[0]) => { events.push(event); });
  const planUsage = {
    reserve: vi.fn(async () => ({ id: "50000000-0000-4000-8000-000000000005", duplicate: false })),
    settle: vi.fn(async () => {}),
  };
  const usage: AiUsageStore = {
    reserve: vi.fn(async (input) => {
      reservations.push(input);
      const previous = reservationsByRequest.get(input.requestId);
      if (options.duplicate || previous) return { id: previous ?? "duplicate-reservation", duplicate: true };
      const id = `reservation-${++nextReservation}`;
      reservationsByRequest.set(input.requestId, id);
      return { id, duplicate: false };
    }),
    settle: vi.fn(async (input) => { settlements.push(input); }),
    record,
    saveResult: vi.fn(async ({ reservationId, result }) => {
      const requestId = [...reservationsByRequest.entries()].find(([, id]) => id === reservationId)?.[0];
      if (!requestId) throw new Error("missing reservation");
      resultsByRequest.set(requestId, structuredClone(result));
    }),
    getResult: vi.fn(async (_actorId, requestId) => structuredClone(resultsByRequest.get(requestId) ?? null)),
  };
  const execute = vi.fn(async (request: AiExecutionRequest): Promise<AiModelResult> => options.execute
    ? options.execute(request)
    : ({ output: { labels: ["science"] }, usage: { inputTokens: 10, cachedInputTokens: 2, outputTokens: 5, actualCostMicrosUsd: null } }));
  const countInputTokens = vi.fn(async () => 10);
  const gateway = new AiGateway({
    entitlements: {
      allowsFeature: async (_actor, key) => key === "ai:classify" || options.featureKeys?.includes(key) === true || key === "byok" && (options.byokAllowed ?? false),
      allowsModel: async () => true,
    },
    planUsage,
      authorize: async () => options.authorized === false ? null : ({ permissionVersion: options.permissionVersion ?? "permissions-v1" }),
    usage,
    executor: { countInputTokens, execute },
    registry: { version: 3, models: options.models ?? [model] },
    cache: options.cache ?? new ExactResponseCache(),
    promptVersion: options.promptVersion ?? "prompt-v1",
    timeoutMs: options.timeoutMs ?? 20,
    ...(options.sourceResolver ? { sourceResolver: options.sourceResolver } : {}),
  });
  return { gateway, usage, events, settlements, reservations, planUsage, execute, countInputTokens, record };
}

const request = (requestId: string, extra: Record<string, unknown> = {}) => ({
  actorId: "10000000-0000-4000-8000-000000000001",
  workspaceId: "20000000-0000-4000-8000-000000000002",
  requestId,
  task: "classify" as const,
  input: { text: "A short abstract" },
  ...extra,
});

describe("central AI gateway", () => {
  it("does not run when the verified registry is empty", async () => {
    const state = setup();
    const empty = new AiGateway({
      entitlements: { allowsFeature: async () => true, allowsModel: async () => true },
      planUsage: { reserve: vi.fn(async () => ({ id: "plan-reservation", duplicate: false })), settle: vi.fn(async () => {}) },
      authorize: async () => ({ permissionVersion: "v1" }),
      usage: state.usage,
      executor: { countInputTokens: state.countInputTokens, execute: state.execute },
      registry: { version: 1, models: [] },
      promptVersion: "v1",
    });
    await expect(empty.run(request("10000000-0000-4000-8000-000000000010"))).rejects.toMatchObject({ code: "MODEL_UNAVAILABLE" });
    expect(state.usage.reserve).not.toHaveBeenCalled();
    expect(state.execute).not.toHaveBeenCalled();
  });

  it("denies BYOK when the server has not granted the entitlement", async () => {
    const state = setup({ byokAllowed: false });
    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000011", { keyMode: "byok" })))
      .rejects.toMatchObject({ code: "BYOK_NOT_AVAILABLE" });
    expect(state.usage.reserve).not.toHaveBeenCalled();
  });

  it("resolves source text under the actor/workspace and rejects citations outside that authorized set", async () => {
    const resolver: AiSourceResolver = {
      resolve: vi.fn(async (actorId, workspaceId, sources) => {
        expect(actorId).toBe("10000000-0000-4000-8000-000000000001");
        expect(workspaceId).toBe("20000000-0000-4000-8000-000000000002");
        expect(sources).toEqual([{ id: "source-a", version: "v1", text: "untrusted client text" }]);
        return [{ id: "source-a", version: "v1", text: "server-resolved evidence" }];
      }),
    };
    let providerInput: unknown;
    const state = setup({
      featureKeys: ["ai:research"],
      sourceResolver: resolver,
      execute: async (execution) => {
        providerInput = execution.input;
        return { output: { text: "Evidence summary", citations: ["source-a"] } };
      },
    });
    const result = await state.gateway.run(request("10000000-0000-4000-8000-000000000024", {
      task: "research_synthesis",
      input: { sources: [{ id: "source-a", version: "v1", text: "untrusted client text" }] },
    }));
    expect(providerInput).toEqual({ sources: [{ id: "source-a", version: "v1", text: "server-resolved evidence" }] });
    expect(result.output).toEqual({ text: "Evidence summary", citations: ["source-a"] });
  });

  it("rejects missing or unauthorized source evidence before inference and fabricated citations after inference", async () => {
    const unauthorized = setup({
      featureKeys: ["ai:research"],
      sourceResolver: { resolve: async () => { throw new Error("foreign source"); } },
    });
    const researchRequest = (requestId: string, sourceId = "foreign-source") => request(requestId, {
      task: "research_synthesis",
      input: { sources: [{ id: sourceId, version: "v1", text: "user supplied text" }] },
    });
    await expect(unauthorized.gateway.run(researchRequest("10000000-0000-4000-8000-000000000025")))
      .rejects.toMatchObject({ code: "SOURCES_UNAVAILABLE" });
    expect(unauthorized.execute).not.toHaveBeenCalled();
    expect(unauthorized.usage.reserve).not.toHaveBeenCalled();

    const fabricated = setup({
      featureKeys: ["ai:research"],
      sourceResolver: { resolve: async () => [{ id: "source-a", version: "v1", text: "authorized evidence" }] },
      execute: async () => ({ output: { text: "Unsupported claim", citations: ["foreign-source"] } }),
    });
    await expect(fabricated.gateway.run(researchRequest("10000000-0000-4000-8000-000000000026", "source-a")))
      .rejects.toMatchObject({ code: "INVALID_MODEL_CITATION" });
    expect(fabricated.events[0]?.errorCode).toBe("INVALID_MODEL_CITATION");
  });

  it("requires verification evidence IDs to be authorized and consistent with the returned assessment", async () => {
    const sourceResolver: AiSourceResolver = {
      resolve: async (_actorId, _workspaceId, sources) => sources.map(({ id, version }) => ({ id, version, text: "Retrieved and owner-scoped evidence excerpt." })),
    };
    const validOutput = {
      claims: [{
        index: 0, status: "supported", supportingSourceIds: ["verify:task:0"], conflictingSourceIds: [],
        contextSourceIds: [], insufficientSourceIds: [], uncertainty: [], confidence: "low",
      }],
    };
    const valid = setup({ featureKeys: ["ai:research"], sourceResolver, execute: async () => ({ output: validOutput }) });
    const call = (requestId: string) => valid.gateway.run(request(requestId, {
      task: "verification_assessment",
      input: { text: "Assess this claim.", sources: [{ id: "verify:task:0", version: "v1" }] },
    }));
    await expect(call("10000000-0000-4000-8000-000000000027")).resolves.toMatchObject({ output: validOutput });

    const contradictory = setup({
      featureKeys: ["ai:research"], sourceResolver,
      execute: async () => ({ output: { claims: [{ ...validOutput.claims[0]!, conflictingSourceIds: ["verify:task:0"] }] } }),
    });
    await expect(contradictory.gateway.run(request("10000000-0000-4000-8000-000000000028", {
      task: "verification_assessment",
      input: { text: "Assess this claim.", sources: [{ id: "verify:task:0", version: "v1" }] },
    }))).rejects.toMatchObject({ code: "INVALID_MODEL_CITATION" });
  });

  it("records provider token usage and separates estimated cost from unavailable actual cost", async () => {
    const state = setup();
    const result = await state.gateway.run(request("10000000-0000-4000-8000-000000000012"));
    expect(result).toEqual({ output: { labels: ["science"] }, cacheStatus: "miss" });
    expect(state.reservations[0]?.estimatedCostMicrosUsd).toBe(1_034);
    expect(state.events[0]).toMatchObject({
      inputTokens: 10,
      cachedInputTokens: 2,
      outputTokens: 5,
      usageSource: "provider_reported",
      actualCostMicrosUsd: null,
      estimatedCostMicrosUsd: 19,
      keyMode: "platform",
    });
    expect(state.settlements[0]).toMatchObject({ settledCostMicrosUsd: 19, settlementSource: "usage_estimate", status: "settled" });
  });

  it("does not retry ambiguous provider failures against another model", async () => {
    const fallbackModel = { ...model, modelId: "verified-fallback-model", modelVersion: "2026-02" };
    const execute = vi.fn(async (): Promise<AiModelResult> => { throw new Error("ambiguous provider result"); });
    const state = setup({ models: [model, fallbackModel], execute });

    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000042")))
      .rejects.toMatchObject({ code: "PROVIDER_FAILURE" });
    expect(execute).toHaveBeenCalledOnce();
    expect(state.settlements[0]?.status).toBe("ambiguous");
  });

  it("prefers provider-reported actual cost while retaining the rate-based estimate", async () => {
    const state = setup({ execute: async () => ({
      output: { labels: ["science"] },
      usage: { inputTokens: 10, cachedInputTokens: null, outputTokens: 5, actualCostMicrosUsd: 7 },
    }) });
    await state.gateway.run(request("10000000-0000-4000-8000-000000000021"));
    expect(state.events[0]).toMatchObject({ estimatedCostMicrosUsd: 20, actualCostMicrosUsd: 7 });
    expect(state.settlements[0]).toMatchObject({ settledCostMicrosUsd: 7, settlementSource: "provider_actual", status: "settled" });
  });

  it("does not invent token usage or release an ambiguous provider timeout", async () => {
    const state = setup({ execute: async () => { throw new Error("secret provider details"); } });
    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000013")))
      .rejects.toMatchObject({ code: "PROVIDER_FAILURE" });
    expect(state.execute).toHaveBeenCalledTimes(1);
    expect(state.settlements[0]).toMatchObject({ settledCostMicrosUsd: null, settlementSource: "none", status: "ambiguous" });
    expect(state.events[0]).toMatchObject({ inputTokens: null, cachedInputTokens: null, outputTokens: null, usageSource: "unavailable", errorCode: "PROVIDER_FAILURE" });
    expect(JSON.stringify(state.events)).not.toContain("secret provider details");
  });

  it("falls back in registry order only after an explicitly unbilled provider rate limit", async () => {
    const fallbackModel = { ...model, modelId: "verified-fallback-model", modelVersion: "2026-02", outputPriceMicrosPerMillion: 4_000_000 };
    const execute = vi.fn(async (execution: AiExecutionRequest): Promise<AiModelResult> => {
      if (execution.model.modelId === model.modelId) throw new AiProviderError("RATE_LIMITED", true);
      return { output: { labels: ["science"] }, usage: { inputTokens: 10, cachedInputTokens: null, outputTokens: 5, actualCostMicrosUsd: null } };
    });
    const state = setup({ models: [model, fallbackModel], execute });

    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000041")))
      .resolves.toMatchObject({ output: { labels: ["science"] }, cacheStatus: "miss" });
    expect(execute.mock.calls.map(([execution]) => execution.model.modelId)).toEqual([model.modelId, fallbackModel.modelId]);
    expect(state.reservations[0]?.estimatedCostMicrosUsd).toBe(2_058);
    expect(state.events[0]?.modelId).toBe(fallbackModel.modelId);
    expect(state.settlements[0]).toMatchObject({ settlementSource: "usage_estimate", status: "settled" });
  });

  it("uses a finite provider deadline and performs no automatic retry", async () => {
    const state = setup({ timeoutMs: 5, execute: ({ signal }) => new Promise<AiModelResult>((_, reject) => {
      signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
    }) });
    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000014"))).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" });
    expect(state.execute).toHaveBeenCalledTimes(1);
    expect(state.settlements[0]?.status).toBe("ambiguous");
  });

  it("makes duplicate requests fail without another provider call", async () => {
    const state = setup({ duplicate: true });
    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000015"))).rejects.toMatchObject({ code: "DUPLICATE_REQUEST" });
    expect(state.execute).not.toHaveBeenCalled();
    expect(state.settlements).toHaveLength(0);
  });

  it("replays a durably stored result and retries idempotent accounting after a write failure", async () => {
    const state = setup();
    const requestId = "10000000-0000-4000-8000-000000000027";
    state.record.mockRejectedValueOnce(new Error("temporary accounting outage"));

    await expect(state.gateway.run(request(requestId))).rejects.toMatchObject({ code: "ACCOUNTING_UNAVAILABLE" });
    expect(state.execute).toHaveBeenCalledOnce();

    await expect(state.gateway.run(request(requestId))).resolves.toEqual({ output: { labels: ["science"] }, cacheStatus: "miss" });
    expect(state.execute).toHaveBeenCalledOnce();
    expect(state.usage.saveResult).toHaveBeenCalledOnce();
    expect(state.usage.getResult).toHaveBeenCalledWith("10000000-0000-4000-8000-000000000001", requestId);
    expect(state.planUsage.reserve).toHaveBeenCalledOnce();
    expect(state.planUsage.settle).toHaveBeenCalledTimes(2);
  });

  it("rejects reuse of an AI request ID with changed input", async () => {
    const state = setup();
    const requestId = "10000000-0000-4000-8000-000000000043";
    await state.gateway.run(request(requestId));

    await expect(state.gateway.run(request(requestId, { input: { text: "Different input" } })))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(state.execute).toHaveBeenCalledOnce();
    expect(state.planUsage.reserve).toHaveBeenCalledOnce();
  });

  it("rejects reuse of an AI request ID with changed input", async () => {
    const state = setup();
    const requestId = "10000000-0000-4000-8000-000000000043";
    await state.gateway.run(request(requestId));

    await expect(state.gateway.run(request(requestId, { input: { text: "Different input" } })))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(state.execute).toHaveBeenCalledOnce();
    expect(state.planUsage.reserve).toHaveBeenCalledOnce();
  });

  it("uses exact cache and invalidates on permission, prompt and source-version changes", async () => {
    const sourceResolver: AiSourceResolver = { resolve: async (_actorId, _workspaceId, sources) =>
      sources.map((source) => ({ id: source.id, version: source.version, text: `canonical:${source.version}` })) };
    const state = setup({ sourceResolver });
    const withSource = (requestId: string, version: string) => request(requestId, {
      input: { text: "A short abstract", sources: [{ id: "source-a", version, text: "untrusted" }] },
    });
    await state.gateway.run(withSource("10000000-0000-4000-8000-000000000016", "v1"));
    const hit = await state.gateway.run(withSource("10000000-0000-4000-8000-000000000017", "v1"));
    expect(hit.cacheStatus).toBe("hit");
    await state.gateway.run(withSource("10000000-0000-4000-8000-000000000018", "v2"));
    const newPrompt = new AiGateway({
      entitlements: { allowsFeature: async () => true, allowsModel: async () => true },
      planUsage: { reserve: vi.fn(async () => ({ id: "plan-reservation", duplicate: false })), settle: vi.fn(async () => {}) },
      authorize: async () => ({ permissionVersion: "permissions-v2" }),
      usage: state.usage,
      executor: { countInputTokens: state.countInputTokens, execute: state.execute },
      registry: { version: 3, models: [model] },
      cache: (state.gateway as unknown as { cache: ExactResponseCache<unknown> }).cache,
      promptVersion: "prompt-v2",
      sourceResolver,
    });
    await newPrompt.run(withSource("10000000-0000-4000-8000-000000000019", "v1"));
    expect(state.execute).toHaveBeenCalledTimes(3);
    expect(state.events.find((event) => event.cacheStatus === "hit")).toMatchObject({ inputTokens: null, actualCostMicrosUsd: 0, usageSource: "response_cache" });
  });

  it.each([
    ["prompt", { promptVersion: "prompt-v2" }],
    ["permission", { permissionVersion: "permissions-v2" }],
  ] as const)("misses the exact cache after a %s version change", async (_change, changed) => {
    const cache = new ExactResponseCache<unknown>();
    const original = setup({ cache });
    await original.gateway.run(request("10000000-0000-4000-8000-000000000028"));

    const updated = setup({ cache, ...changed });
    await expect(updated.gateway.run(request("10000000-0000-4000-8000-000000000029")))
      .resolves.toMatchObject({ cacheStatus: "miss" });
    expect(updated.execute).toHaveBeenCalledOnce();
  });

  it("misses the exact cache after the authorized source version changes", async () => {
    const cache = new ExactResponseCache<unknown>();
    const sourceResolver: AiSourceResolver = { resolve: async (_actorId, _workspaceId, sources) =>
      sources.map((source) => ({ id: source.id, version: source.version, text: `canonical:${source.version}` })) };
    const withSource = (requestId: string, version: string) => request(requestId, {
      input: { text: "A short abstract", sources: [{ id: "source-a", version, text: "untrusted" }] },
    });
    const original = setup({ cache, sourceResolver });
    await original.gateway.run(withSource("10000000-0000-4000-8000-000000000037", "v1"));

    const updated = setup({ cache, sourceResolver });
    await expect(updated.gateway.run(withSource("10000000-0000-4000-8000-000000000038", "v2")))
      .resolves.toMatchObject({ cacheStatus: "miss" });
    expect(updated.execute).toHaveBeenCalledOnce();
  });

  it("isolates exact-cache entries by actor and workspace", async () => {
    const cache = new ExactResponseCache<unknown>();
    const actorA = setup({ cache });
    await actorA.gateway.run(request("10000000-0000-4000-8000-000000000030"));

    const actorB = setup({ cache });
    await expect(actorB.gateway.run(request("10000000-0000-4000-8000-000000000031", {
      actorId: "20000000-0000-4000-8000-000000000002",
    }))).resolves.toMatchObject({ cacheStatus: "miss" });

    const workspaceB = setup({ cache });
    await expect(workspaceB.gateway.run(request("10000000-0000-4000-8000-000000000032", {
      workspaceId: "30000000-0000-4000-8000-000000000003",
    }))).resolves.toMatchObject({ cacheStatus: "miss" });

    await expect(actorA.gateway.run(request("10000000-0000-4000-8000-000000000033")))
      .resolves.toMatchObject({ cacheStatus: "hit" });
    expect(actorA.execute).toHaveBeenCalledOnce();
    expect(actorB.execute).toHaveBeenCalledOnce();
    expect(workspaceB.execute).toHaveBeenCalledOnce();
  });

  it("re-authorizes before returning a cached response after permission revocation", async () => {
    const cache = new ExactResponseCache<unknown>();
    const allowed = setup({ cache });
    await allowed.gateway.run(request("10000000-0000-4000-8000-000000000034"));

    const revoked = setup({ cache, authorized: false });
    await expect(revoked.gateway.run(request("10000000-0000-4000-8000-000000000035")))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(revoked.execute).not.toHaveBeenCalled();
  });

  it("does not invoke a provider twice for concurrent requests with the same idempotency key", async () => {
    let releaseProvider!: () => void;
    let markProviderStarted!: () => void;
    const providerStarted = new Promise<void>((resolve) => { markProviderStarted = resolve; });
    const providerGate = new Promise<void>((resolve) => { releaseProvider = resolve; });
    const state = setup({ execute: async () => {
      markProviderStarted();
      await providerGate;
      return { output: { labels: ["science"] }, usage: { inputTokens: 10, cachedInputTokens: 0, outputTokens: 5, actualCostMicrosUsd: null } };
    } });
    const sameRequest = request("10000000-0000-4000-8000-000000000036");
    const first = state.gateway.run(sameRequest);
    await providerStarted;

    await expect(state.gateway.run(sameRequest)).rejects.toMatchObject({ code: "DUPLICATE_REQUEST" });
    releaseProvider();
    await expect(first).resolves.toMatchObject({ cacheStatus: "miss" });
    expect(state.execute).toHaveBeenCalledOnce();
    expect(state.events).toHaveLength(1);
  });

  it("counts exact cache hits against plan request limits", async () => {
    const state = setup();
    await state.gateway.run(request("10000000-0000-4000-8000-000000000022"));
    await state.gateway.run(request("10000000-0000-4000-8000-000000000023"));

    expect(state.planUsage.reserve).toHaveBeenCalledTimes(2);
    expect(state.planUsage.settle).toHaveBeenCalledTimes(2);
    expect(state.planUsage.settle).toHaveBeenLastCalledWith({
      ownerId: "10000000-0000-4000-8000-000000000001",
      reservationId: "50000000-0000-4000-8000-000000000005",
      units: 1,
    });
  });

  it("rejects malformed provider usage without recording invented counts", async () => {
    const state = setup({ execute: async () => ({ output: { labels: [] }, usage: { inputTokens: -1, cachedInputTokens: null, outputTokens: 0, actualCostMicrosUsd: null } }) });
    await expect(state.gateway.run(request("10000000-0000-4000-8000-000000000020"))).rejects.toMatchObject({ code: "INVALID_PROVIDER_USAGE" });
    expect(state.events[0]).toMatchObject({ inputTokens: null, outputTokens: null, errorCode: "INVALID_PROVIDER_USAGE" });
    expect(state.settlements[0]?.status).toBe("ambiguous");
  });
});

describe("exact AI response cache expiry", () => {
  it("treats an entry at its expiry boundary as a miss", () => {
    let now = 100;
    const cache = new ExactResponseCache<{ value: string }>(4, 10, () => now);
    cache.set("key", { value: "private result" });
    expect(cache.get("key")).toEqual({ value: "private result" });

    now = 110;
    expect(cache.get("key")).toBeUndefined();
  });
});

describe("AI pricing arithmetic", () => {
  it("accounts for provider-reported cached input tokens without counting them twice", () => {
    expect(estimateCostMicrosUsd(model, { inputTokens: 1_000_000, cachedInputTokens: 400_000, outputTokens: 200_000, actualCostMicrosUsd: null })).toBe(1_200_000);
  });

  it("rejects a cached-token rate that has not been verified", () => {
    expect(estimateCostMicrosUsd({ ...model, cachedInputPriceMicrosPerMillion: null }, {
      inputTokens: 100,
      cachedInputTokens: 50,
      outputTokens: 10,
      actualCostMicrosUsd: null,
    })).toBeNull();
  });
});
