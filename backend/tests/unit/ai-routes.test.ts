import { describe, expect, it, vi } from "vitest";
import { AiGateway, type AiStoredResult, type AiUsageStore } from "../../src/ai-gateway.js";
import { ByokService, type ByokRepository, type StoredCredential } from "../../src/byok.js";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import type { ModelRegistration } from "../../src/model-registry.js";

const userA = "10000000-0000-4000-8000-000000000001";
const userB = "20000000-0000-4000-8000-000000000002";
const workspaceA = "30000000-0000-4000-8000-000000000003";
const model: ModelRegistration = {
  providerId: "test-provider", modelId: "test-model", modelVersion: "1",
  inputLimit: 1_000, outputLimit: 1_000, modalities: ["text"],
  capabilities: {
    text: "verified_supported", structured_output: "verified_supported", audio_output: "verified_unsupported",
    embeddings: "verified_unsupported", streaming: "verified_unsupported", prompt_caching: "verified_unsupported", batch: "verified_unsupported",
  },
  inputPriceMicrosPerMillion: 1_000_000, cachedInputPriceMicrosPerMillion: null, outputPriceMicrosPerMillion: 1_000_000,
  officialDocumentation: "https://example.test/docs", priceSource: "https://example.test/pricing",
  verifiedAt: new Date().toISOString(), availability: "enabled",
};

class Repository implements ByokRepository {
  private readonly records = new Map<string, StoredCredential>();
  private key(ownerId: string, providerId: string) { return `${ownerId}:${providerId}`; }
  async get(ownerId: string, providerId: string) { return this.records.get(this.key(ownerId, providerId)) ?? null; }
  async put(record: StoredCredential) { this.records.set(this.key(record.ownerId, record.providerId), structuredClone(record)); }
  async revoke(ownerId: string, providerId: string, updatedAt: string) {
    const record = await this.get(ownerId, providerId);
    if (record) await this.put({ ...record, status: "revoked", ciphertext: null, updatedAt });
  }
  async delete(ownerId: string, providerId: string) { this.records.delete(this.key(ownerId, providerId)); }
}

function createTestApp(plan: "free" | "paid" | "pro" = "pro") {
  const events: Parameters<AiUsageStore["record"]>[0][] = [];
  const results = new Map<string, AiStoredResult>();
  const usage: AiUsageStore = {
    reserve: async ({ requestId }) => ({ id: requestId, duplicate: false }),
    settle: async () => {},
    record: async (event) => { events.push(event); },
    saveResult: async ({ result }) => { results.set(result.event.requestId, structuredClone(result)); },
    getResult: async (_actorId, requestId) => structuredClone(results.get(requestId) ?? null),
  };
  const gateway = new AiGateway({
    entitlements: {
      allowsFeature: async (_actorId, featureKey) => featureKey !== "byok" || plan === "pro",
      allowsModel: async () => true,
    },
    planUsage: {
      reserve: vi.fn(async () => ({ id: "plan-reservation", duplicate: false })),
      settle: vi.fn(async () => {}),
    },
    authorize: async (actorId, workspaceId) => {
      if (actorId !== userA || workspaceId !== workspaceA) return null;
      return { permissionVersion: "permissions-v1" };
    },
    usage,
    executor: {
      countInputTokens: async () => 2,
      execute: async ({ apiKey }) => ({ output: { labels: [apiKey ? "byok" : "platform"] }, usage: { inputTokens: 2, cachedInputTokens: null, outputTokens: 1, actualCostMicrosUsd: null } }),
    },
    registry: { version: 1, models: [model] },
    promptVersion: "prompt-v1",
  });
  const byok = new ByokService(new Repository(), async (_actorId, featureKey) => featureKey === "byok" && plan === "pro", new Map([["test-provider", { validate: async () => true }]]), {
    currentVersion: 1,
    keys: new Map([[1, Buffer.alloc(32, 7)]]),
  });
  const app = createApp({
    config: loadConfig({ NODE_ENV: "test" }),
    verifyAccessToken: async (token) => token === "token-a"
      ? { authenticated: true, actorId: userA }
      : token === "token-b" ? { authenticated: true, actorId: userB } : { authenticated: false, unavailable: false },
    aiGateway: gateway,
    byokService: byok,
  });
  return { app, events };
}

function request(path: string, token: string, init: RequestInit = {}) {
  return new Request(`https://backend.test${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
}

describe("authenticated centralized AI endpoints", () => {
  it("requires a verified bearer token and invokes the centralized gateway using the verified actor", async () => {
    const { app, events } = createTestApp();
    const missing = await app.request("https://backend.test/api/v1/ai/tasks", { method: "POST" });
    expect(missing.status).toBe(401);

    const response = await app.request(request("/api/v1/ai/tasks", "token-a", {
      method: "POST",
      headers: { "content-type": "application/json", "x-user-id": userB, "x-provider": "other" },
      body: JSON.stringify({
        idempotencyKey: "40000000-0000-4000-8000-000000000004",
        workspaceId: workspaceA,
        task: "classify",
        input: { text: "Classify this" },
      }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { task: "classify", output: { labels: ["platform"] }, cacheStatus: "miss" } });
    expect(events[0]?.actorId).toBe(userA);
    expect(events[0]?.workspaceId).toBe(workspaceA);

    const foreign = await app.request(request("/api/v1/ai/tasks", "token-b", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "40000000-0000-4000-8000-000000000007", workspaceId: workspaceA, task: "classify", input: { text: "private" } }),
    }));
    expect(foreign.status).toBe(403);
    expect(events).toHaveLength(1);
  });

  it("rejects arbitrary provider/model input and disallows a Free user's BYOK request", async () => {
    const { app } = createTestApp("free");
    const arbitrary = await app.request(request("/api/v1/ai/tasks", "token-a", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "40000000-0000-4000-8000-000000000005", task: "classify", input: {}, model: "attacker-model" }),
    }));
    expect(arbitrary.status).toBe(400);

    const byok = await app.request(request("/api/v1/ai/tasks", "token-a", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "40000000-0000-4000-8000-000000000006", task: "classify", input: { text: "x" }, keyMode: "byok" }),
    }));
    expect(byok.status).toBe(403);
    expect(await byok.json()).toMatchObject({ error: { code: "BYOK_NOT_AVAILABLE" } });
  });

  it("returns BYOK metadata only and enforces per-owner status isolation", async () => {
    const { app } = createTestApp();
    const registered = await app.request(request("/api/v1/ai/keys", "token-a", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ providerId: "test-provider", key: "personal-provider-key-123" }),
    }));
    expect(registered.status).toBe(201);
    const responseText = await registered.text();
    expect(responseText).not.toContain("personal-provider-key-123");
    expect(responseText).toContain("credentialVersion");

    const status = await app.request(request("/api/v1/ai/keys/test-provider", "token-a"));
    expect(await status.json()).toMatchObject({ data: { credential: { status: "active", credentialVersion: 1 } } });
    const foreign = await app.request(request("/api/v1/ai/keys/test-provider", "token-b"));
    expect(await foreign.json()).toMatchObject({ data: { credential: null } });
  });
});
