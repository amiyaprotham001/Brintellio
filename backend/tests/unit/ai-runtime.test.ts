import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { createConfiguredAiGateway, conservativeInputTokenBound } from "../../src/ai-runtime.js";
import { loadConfig } from "../../src/config.js";
import { parseVerifiedModelRegistry } from "../../src/model-registry.js";

const modelRegistry = (overrides: Record<string, unknown> = {}) => JSON.stringify({
  version: 7,
  models: [{
    providerId: "private-ai-proxy",
    modelId: "approved-chat-model",
    modelVersion: "2026-12",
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
    cachedInputPriceMicrosPerMillion: null,
    outputPriceMicrosPerMillion: 2_000_000,
    officialDocumentation: "https://docs.example.test/models/approved-chat-model",
    priceSource: "https://docs.example.test/pricing",
    verifiedAt: new Date().toISOString(),
    availability: "enabled",
    ...overrides,
  }],
});

function configured(registry?: string) {
  return loadConfig({
    NODE_ENV: "test",
    SUPABASE_URL: "https://project-ref.supabase.co",
    SUPABASE_ANON_KEY: "test-publishable-key",
    SUPABASE_SERVICE_ROLE_KEY: "server-only-test-secret-key",
    AI_PROXY_BASE_URL: "https://myaiprovidor.onrender.com/v1",
    AI_PROXY_API_KEY: "server-only-test-proxy-secret-key",
    ...(registry ? { AI_MODEL_REGISTRY_JSON: registry } : {}),
  });
}

describe("configured AI gateway runtime", () => {
  it("keeps the gateway disabled until an approved model registry is supplied", () => {
    expect(createConfiguredAiGateway(loadConfig({ NODE_ENV: "test" }))).toBeNull();
    expect(createConfiguredAiGateway(configured())).toBeNull();
    expect(loadConfig({ NODE_ENV: "test", AI_MODEL_REGISTRY_JSON: modelRegistry() }).AI_PROXY_BASE_URL)
      .toBe("https://myaiprovidor.onrender.com/v1");
  });

  it("rejects stale, duplicate, and unsupported private-proxy model metadata", () => {
    const stale = JSON.parse(modelRegistry()) as { models: Array<Record<string, unknown>>; version: number };
    stale.models[0]!.verifiedAt = "2020-01-01T00:00:00.000Z";
    expect(() => parseVerifiedModelRegistry(JSON.stringify(stale))).toThrow("invalid or stale");

    const audio = JSON.parse(modelRegistry()) as { models: Array<Record<string, unknown>>; version: number };
    (audio.models[0]!.capabilities as Record<string, unknown>).audio_output = "verified_supported";
    expect(() => parseVerifiedModelRegistry(JSON.stringify(audio))).toThrow("invalid");

    const duplicate = JSON.parse(modelRegistry()) as { models: Array<Record<string, unknown>>; version: number };
    duplicate.models.push({ ...duplicate.models[0] });
    expect(() => parseVerifiedModelRegistry(JSON.stringify(duplicate))).toThrow("invalid");
  });

  it("uses a conservative serialized UTF-8 bound instead of under-counting input", () => {
    expect(conservativeInputTokenBound({ text: "বাংলা and English" }))
      .toBe(new TextEncoder().encode(JSON.stringify({ text: "বাংলা and English" })).length + 128);
  });

  it("injects the configured server-side gateway into the authenticated task API", async () => {
    const calls: Array<{ url: URL; init?: RequestInit }> = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      calls.push({ url, ...(init ? { init } : {}) });
      if (url.pathname.endsWith("/rpc/billing_entitlement")) {
        return Response.json([{ allowed: true, plan_id: "free", plan_version: 1, is_paid: false }]);
      }
      if (url.pathname.endsWith("/rpc/ensure_billing_account")
        || url.pathname.endsWith("/rpc/settle_ai_usage")
        || url.pathname.endsWith("/rpc/settle_billing_usage")
        || url.pathname.endsWith("/rpc/save_ai_usage_result")
        || url.pathname.endsWith("/rpc/record_ai_usage_event")) return new Response(null, { status: 204 });
      if (url.pathname.endsWith("/rpc/reserve_ai_usage")) return Response.json([{ reservation_id: "50000000-0000-4000-8000-000000000005", duplicate: false }]);
      if (url.pathname.endsWith("/rpc/reserve_billing_usage")) return Response.json([{ reservation_id: "60000000-0000-4000-8000-000000000006", duplicate: false }]);
      if (url.pathname.endsWith("/billing_account_state")) return Response.json([{ plan_id: "free", status: "active", current_period_end: null, cancel_at_period_end: false }]);
      if (url.pathname.endsWith("/billing_plan_catalog")) return Response.json([{ plan_id: "free" }]);
      if (url.pathname.endsWith("/billing_plan_models")) return Response.json([{ enabled: true }]);
      if (url.pathname.endsWith("/chat/completions")) {
        return Response.json({
          choices: [{ message: { content: '{"labels":["science"]}' } }],
          usage: { prompt_tokens: 120, completion_tokens: 4 },
        });
      }
      return new Response("not found", { status: 404 });
    });
    const config = configured(modelRegistry());
    const gateway = createConfiguredAiGateway(config, fetcher);
    expect(gateway).not.toBeNull();
    const app = createApp({
      config,
      aiGateway: gateway!,
      verifyAccessToken: async (token) => token === "test-access-token"
        ? { authenticated: true, actorId: "10000000-0000-4000-8000-000000000001" }
        : { authenticated: false, unavailable: false },
    });

    const response = await app.request("/api/v1/ai/tasks", {
      method: "POST",
      headers: { authorization: "Bearer test-access-token", "content-type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: "70000000-0000-4000-8000-000000000007",
        task: "classify",
        input: { text: "A research abstract" },
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { task: "classify", output: { labels: ["science"] }, cacheStatus: "miss" } });
    const providerCall = calls.find(({ url }) => url.pathname.endsWith("/chat/completions"));
    expect(new Headers(providerCall?.init?.headers).get("authorization")).toBe(`Bearer ${config.AI_PROXY_API_KEY}`);
    expect(calls.some(({ url }) => url.pathname.endsWith("/rpc/reserve_ai_usage"))).toBe(true);
    expect(calls.some(({ url }) => url.pathname.endsWith("/rpc/settle_ai_usage"))).toBe(true);
    expect(calls.some(({ url }) => url.pathname.endsWith("/rpc/record_ai_usage_event"))).toBe(true);
  });
});
