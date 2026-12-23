import { describe, expect, it, vi } from "vitest";
import { SupabaseAiPlanUsageStore, SupabaseAiUsageStore, SupabaseByokRepository, createSupabaseAiAuthorizer } from "../../src/ai-repository.js";
import { loadConfig } from "../../src/config.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const requestId = "20000000-0000-4000-8000-000000000002";
const reservationId = "30000000-0000-4000-8000-000000000003";
const planReservationId = "40000000-0000-4000-8000-000000000004";
const config = loadConfig({
  NODE_ENV: "test",
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
});

describe("Supabase AI persistence adapters", () => {
  it("maps durable AI reservation, result, settlement, and idempotent event RPCs", async () => {
    const stored = { output: { text: "result" }, requestFingerprint: "a".repeat(64) };
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/reserve_ai_usage")) return Response.json([{ reservation_id: reservationId, duplicate: false }]);
      if (path.endsWith("/get_ai_usage_result")) return Response.json(stored);
      return new Response(null, { status: 204 });
    });
    const usage = new SupabaseAiUsageStore(config, fetcher);
    await expect(usage.reserve({ actorId: ownerId, workspaceId: null, requestId, estimatedCostMicrosUsd: 21, keyMode: "platform" }))
      .resolves.toEqual({ id: reservationId, duplicate: false });
    await usage.settle({ ownerId, reservationId, settledCostMicrosUsd: 20, settlementSource: "usage_estimate", status: "settled" });
    await usage.saveResult({ reservationId, result: {
      output: { text: "result" }, requestFingerprint: "a".repeat(64), planReservationId,
      settledCostMicrosUsd: 20, settlementSource: "usage_estimate", settlementStatus: "settled",
      event: {
        actorId: ownerId, workspaceId: null, requestId, task: "summarize", providerId: "test", modelId: "model", modelVersion: "v1",
        keyMode: "platform", inputTokens: 1, cachedInputTokens: null, outputTokens: 1, estimatedCostMicrosUsd: 20,
        actualCostMicrosUsd: null, cacheStatus: "miss", durationMs: 4, errorCode: null, usageSource: "estimate",
        registryVersion: 1, promptVersion: "v1",
      },
    } });
    await usage.record({
      actorId: ownerId, workspaceId: null, requestId, task: "summarize", providerId: "test", modelId: "model", modelVersion: "v1",
      keyMode: "platform", inputTokens: 1, cachedInputTokens: null, outputTokens: 1, estimatedCostMicrosUsd: 20,
      actualCostMicrosUsd: null, cacheStatus: "miss", durationMs: 4, errorCode: null, usageSource: "estimate",
      registryVersion: 1, promptVersion: "v1",
    });
    await expect(usage.getResult(ownerId, requestId)).resolves.toEqual(stored);

    const calls = fetcher.mock.calls;
    expect(calls.map(([url]) => new URL(String(url)).pathname.split("/").at(-1))).toEqual([
      "reserve_ai_usage", "settle_ai_usage", "save_ai_usage_result", "record_ai_usage_event", "get_ai_usage_result",
    ]);
    expect(JSON.parse(String(calls[1]?.[1]?.body))).toMatchObject({ p_owner_id: ownerId, p_reservation_id: reservationId });
    expect(new Headers(calls[0]?.[1]?.headers).get("authorization")).toBe("Bearer test-service-role-key");
  });

  it("scopes plan request reservations to the owner or authorized workspace", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([{ reservation_id: planReservationId, duplicate: false }]));
    const plan = new SupabaseAiPlanUsageStore(config, fetcher);
    await plan.reserve({ actorId: ownerId, workspaceId: null, limitKey: "ai:classify", units: 1, idempotencyKey: requestId });
    await plan.reserve({ actorId: ownerId, workspaceId: requestId, limitKey: "ai:classify", units: 1, idempotencyKey: requestId });
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ p_scope_kind: "user", p_scope_id: ownerId });
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({ p_scope_kind: "workspace", p_scope_id: requestId });
  });

  it("loads owner- and provider-scoped credentials without returning them through public APIs", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([{
      owner_id: ownerId, provider_id: "test-provider", ciphertext: "v2.iv.tag.payload", key_version: 1,
      credential_version: 2, status: "active", updated_at: "2026-12-16T00:00:00Z",
    }]));
    const repository = new SupabaseByokRepository(config, fetcher);
    await expect(repository.get(ownerId, "test-provider")).resolves.toMatchObject({
      ownerId, providerId: "test-provider", ciphertext: "v2.iv.tag.payload", keyVersion: 1, credentialVersion: 2, status: "active",
    });
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(`owner_id=eq.${ownerId}`);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("provider_id=eq.test-provider");
  });

  it("authorizes only owner-scoped personal workspaces and versions the permission cache key", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([{ id: requestId, updated_at: "2026-12-16T00:00:00Z" }]));
    const authorize = createSupabaseAiAuthorizer(config, fetcher);
    await expect(authorize(ownerId, requestId)).resolves.toEqual({ permissionVersion: `workspace:${requestId}:2026-12-16T00:00:00Z` });
    expect(String(fetcher.mock.calls[0]?.[0])).toContain(`owner_id=eq.${ownerId}`);
    expect(await authorize(ownerId, null)).toEqual({ permissionVersion: `personal:${ownerId}` });
  });
});
