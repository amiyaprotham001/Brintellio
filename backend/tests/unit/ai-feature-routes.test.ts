import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../../src/config.js";
import { AiFeatureServiceError, registerAiFeatureRoutes, type AiFeatureServices } from "../../src/ai-feature-routes.js";
import type { AppEnv } from "../../src/types.js";

const ownerA = "10000000-0000-4000-8000-000000000001";
const ownerB = "20000000-0000-4000-8000-000000000002";
const key = "30000000-0000-4000-8000-000000000003";
const config = { SUPABASE_URL: undefined, SUPABASE_ANON_KEY: undefined } as unknown as AppConfig;

function setup(services?: AiFeatureServices) {
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (context, next) => {
    context.set("requestId", "request-test");
    await next();
  });
  registerAiFeatureRoutes(app, {
    config,
    verifier: async (token) => token === "a" ? { authenticated: true, actorId: ownerA } : token === "b" ? { authenticated: true, actorId: ownerB } : { authenticated: false, unavailable: false },
    ...(services ? { services } : {}),
  });
  return app;
}

function request(path: string, token: string, init: RequestInit = {}) {
  return new Request(`https://api.example.test${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
}

class FeatureFake {
  readonly calls: unknown[] = [];
  readonly outputs = new Map<string, { hash: string; response: unknown }>();
  readonly tasks = new Map<string, { ownerId: string; claim: string }>([["task-a", { ownerId: ownerA, claim: "A claim owned by A." }]]);
  services(): AiFeatureServices {
    return {
      authorize: async (ownerId, workspaceId) => { this.calls.push(["authorize", ownerId, workspaceId]); return workspaceId === null; },
      submissionReadiness: { research: true, verify: false },
      research: {
        list: async (ownerId, query) => { this.calls.push(["research-list", ownerId, query]); return { data: [], page: { nextCursor: null } }; },
        get: async (_ownerId, taskId) => taskId === " task/one " ? { id: taskId, status: "running" } : null,
        submit: async (_ownerId, requestId) => ({ data: { taskId: requestId, status: "queued" } }),
        action: async () => null,
      },
      verify: {
        list: async (ownerId) => ({ data: { items: [...this.tasks.entries()].filter(([, task]) => task.ownerId === ownerId).map(([id, task]) => ({ id, claim: task.claim, status: "queued", createdAt: "2026-12-17T12:00:00Z" })) }, page: { nextCursor: null } }),
        get: async (ownerId, taskId) => { const task = this.tasks.get(taskId); return task?.ownerId === ownerId ? { id: taskId, claim: task.claim, status: "queued" } : null; },
        submit: async (ownerId, requestId, input) => { this.calls.push(["verify", ownerId, requestId, input]); return { data: { taskId: "verify-task", status: "queued" } }; },
      },
      translate: {
        capabilities: { enabled: true, languages: [{ code: "en", label: "English" }, { code: "fr", label: "French" }], autoDetect: true, simplificationStyles: [{ code: "plain", label: "Plain language" }], maxInputCharacters: 1000 },
        list: async () => ({ data: [], page: { nextCursor: null } }),
        execute: async (ownerId, requestId, input) => {
          const hash = JSON.stringify(input);
          const scopedKey = `${ownerId}:${requestId}`;
          const prior = this.outputs.get(scopedKey);
          if (prior && prior.hash !== hash) throw new AiFeatureServiceError("IDEMPOTENCY_CONFLICT", "idempotency conflict with sensitive internals");
          if (prior) return structuredClone(prior.response);
          this.calls.push(["translate", ownerId, requestId, input]);
          const response = { data: { mode: input.mode, output: "Bonjour.", sourceLanguage: "en", targetLanguage: input.targetLanguage, style: null } };
          this.outputs.set(scopedKey, { hash, response });
          return response;
        },
        get: async () => null,
        cancel: async () => null,
      },
    };
  }
}

describe("independent AI feature routes", () => {
  it("requires verified auth and never trusts a client-supplied actor", async () => {
    const fake = new FeatureFake();
    const app = setup(fake.services());
    expect((await app.request("/api/v1/verify")).status).toBe(401);
    const response = await app.request(request("/api/v1/verify", "b", { headers: { "x-user-id": ownerA } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { items: [] }, page: { nextCursor: null } });
    expect(fake.calls).toContainEqual(["authorize", ownerB, null]);
  });

  it("rejects invalid and extra request properties before calling workflow services", async () => {
    const fake = new FeatureFake();
    const app = setup(fake.services());
    const missingKey = await app.request(request("/api/v1/verify", "a", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ claim: "This claim is long enough." }) }));
    expect(missingKey.status).toBe(400);
    const extra = await app.request(request("/api/v1/verify", "a", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ claim: "This claim is long enough.", ownerId: ownerB }) }));
    expect(extra.status).toBe(400);
    expect(fake.calls.some((call) => Array.isArray(call) && call[0] === "verify")).toBe(false);
  });

  it("returns durable queued contract only from a configured workflow and forwards verified owner plus idempotency key", async () => {
    const fake = new FeatureFake();
    const app = setup(fake.services());
    const response = await app.request(request("/api/v1/verify", "a", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ claim: "This claim is sufficiently long." }),
    }));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ data: { taskId: "verify-task", status: "queued" } });
    expect(fake.calls).toContainEqual(["verify", ownerA, key, { claim: "This claim is sufficiently long." }]);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("keeps verification task reads owner-scoped and returns indistinguishable not-found for another owner", async () => {
    const app = setup(new FeatureFake().services());
    const owner = await app.request(request("/api/v1/verify/task-a", "a"));
    expect(owner.status).toBe(200);
    expect(await owner.json()).toMatchObject({ data: { id: "task-a", claim: "A claim owned by A." } });
    const foreign = await app.request(request("/api/v1/verify/task-a", "b"));
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toMatchObject({ error: { code: "TASK_NOT_FOUND", message: "The verification task was not found." } });
  });

  it("preserves navigable opaque research task IDs without trimming them", async () => {
    const app = setup(new FeatureFake().services());
    const id = " task/one ";
    const response = await app.request(request(`/api/v1/research/${encodeURIComponent(id)}`, "a"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { id, status: "running" } });
  });

  it("enables submission only for a ready durable service and normalizes legacy history status filters", async () => {
    const fake = new FeatureFake();
    const services = fake.services();
    services.submissionReadiness!.verify = true;
    const app = setup(services);
    const capabilities = await app.request(request("/api/v1/research/capabilities", "a"));
    expect(await capabilities.json()).toEqual({ data: { enabled: true } });
    const verificationCapabilities = await app.request(request("/api/v1/verify/capabilities", "a"));
    expect(await verificationCapabilities.json()).toEqual({ data: { enabled: true } });
    const history = await app.request(request("/api/v1/research?status=searching", "a"));
    expect(history.status).toBe(200);
    expect(fake.calls).toContainEqual(["research-list", ownerA, { status: "retrieving_sources" }]);
  });

  it("replays an idempotent translation and does not invent unsupported languages", async () => {
    const fake = new FeatureFake();
    const app = setup(fake.services());
    const body = { text: "Hello", sourceLanguage: "en", targetLanguage: "fr", mode: "translate" };
    const send = () => app.request(request("/api/v1/translate", "a", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body) }));
    const first = await send();
    const second = await send();
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ data: { mode: "translate", output: "Bonjour.", sourceLanguage: "en", targetLanguage: "fr", style: null } });
    expect(await second.json()).toEqual({ data: { mode: "translate", output: "Bonjour.", sourceLanguage: "en", targetLanguage: "fr", style: null } });
    expect(fake.calls.filter((call) => Array.isArray(call) && call[0] === "translate")).toHaveLength(1);
    const conflict = await app.request(request("/api/v1/translate", "a", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ ...body, text: "Different input" }) }));
    expect(conflict.status).toBe(409);
    const conflictPayload = await conflict.json();
    expect(conflictPayload).toMatchObject({ error: { code: "IDEMPOTENCY_CONFLICT" } });
    expect(JSON.stringify(conflictPayload)).not.toContain("sensitive internals");
    const unsupported = await app.request(request("/api/v1/translate", "a", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": "40000000-0000-4000-8000-000000000004" }, body: JSON.stringify({ ...body, targetLanguage: "xx" }) }));
    expect(unsupported.status).toBe(400);
  });

  it("reports disabled capability and unavailable execution truthfully when no gateway or worker exists", async () => {
    const app = setup();
    const researchCaps = await app.request(request("/api/v1/research/capabilities", "a"));
    const verifyCaps = await app.request(request("/api/v1/verify/capabilities", "a"));
    expect(await researchCaps.json()).toMatchObject({ data: { enabled: false } });
    expect(await verifyCaps.json()).toMatchObject({ data: { enabled: false } });
    const caps = await app.request(request("/api/v1/translate/capabilities", "a"));
    expect(await caps.json()).toMatchObject({ data: { enabled: false, languages: [], autoDetect: false, simplificationStyles: [] } });
    const invalid = await app.request(request("/api/v1/verify?cursor=one&cursor=two", "a"));
    expect(invalid.status).toBe(400);
    const submit = await app.request(request("/api/v1/research", "a", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ question: "What does current evidence establish?", depth: "standard" }) }));
    expect(submit.status).toBe(503);
    expect(await submit.json()).toMatchObject({ error: { code: "RESEARCH_UNAVAILABLE" } });
    expect(submit.headers.get("cache-control")).toBe("private, no-store");
    const invalidWrite = await app.request(request("/api/v1/verify", "a", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ claim: "x" }) }));
    expect(invalidWrite.status).toBe(400);
  });

  it("routes general assistant conversations, durable messages, task reads, retries, and cancellation through the owner-scoped service", async () => {
    const fake = new FeatureFake();
    const services = fake.services();
    const conversation = {
      id: "50000000-0000-4000-8000-000000000005", title: "A private conversation", updatedAt: "2026-12-17T12:00:00Z",
      contextType: "general", contextRefs: [], messages: [],
    };
    services.assistant = {
      capabilities: { enabled: true, streaming: false, contexts: [{ type: "general", label: "General" }, { type: "documents", label: "Documents" }] },
      list: async (ownerId) => ({ data: ownerId === ownerA ? [{ id: conversation.id, title: conversation.title, updatedAt: conversation.updatedAt }] : [], page: { nextCursor: null } }),
      get: async (ownerId, id) => ownerId === ownerA && id === conversation.id ? conversation : null,
      create: async (_ownerId, requestId) => ({ ...conversation, id: requestId }),
      send: async (ownerId, conversationId) => ownerId === ownerA && conversationId === conversation.id
        ? { data: { taskId: "60000000-0000-4000-8000-000000000006", conversationId, status: "queued" } }
        : null,
      task: async (ownerId, taskId, conversationId) => ownerId === ownerA && taskId === "60000000-0000-4000-8000-000000000006" && conversationId === conversation.id
        ? { taskId, conversationId, status: "running", actions: { retry: false, cancel: true } }
        : null,
      retry: async () => ({ data: { taskId: "60000000-0000-4000-8000-000000000006", conversationId: conversation.id, status: "queued" } }),
      cancel: async (ownerId, taskId, conversationId) => ownerId === ownerA && taskId === "60000000-0000-4000-8000-000000000006" && conversationId === conversation.id
        ? { taskId, conversationId, status: "cancelled", actions: { retry: false, cancel: false } }
        : null,
    };
    const app = setup(services);
    const history = await app.request(request("/api/v1/assistant/conversations", "a"));
    expect(history.status).toBe(200);
    expect(await history.json()).toMatchObject({ data: [{ id: conversation.id, title: conversation.title }] });
    const created = await app.request(request("/api/v1/assistant/conversations", "a", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ contextType: "general", contextRefs: [] }),
    }));
    expect(created.status).toBe(201);
    const sent = await app.request(request(`/api/v1/assistant/conversations/${conversation.id}/messages`, "a", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify({ content: "Explain this concept.", contextType: "general", contextRefs: [], clientRequestId: key }),
    }));
    expect(sent.status).toBe(202);
    const taskId = "60000000-0000-4000-8000-000000000006";
    const task = await app.request(request(`/api/v1/assistant/tasks/${taskId}?conversationId=${conversation.id}`, "a"));
    expect(task.status).toBe(200);
    expect(await task.json()).toMatchObject({ data: { status: "running", actions: { cancel: true } } });
    const cancelled = await app.request(request(`/api/v1/assistant/tasks/${taskId}/cancel`, "a", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "user_requested", conversationId: conversation.id }),
    }));
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({ data: { status: "cancelled" } });
    const foreignTask = await app.request(request(`/api/v1/assistant/tasks/${taskId}?conversationId=${conversation.id}`, "b"));
    expect(foreignTask.status).toBe(404);
  });

  it("serves persisted translation task history only from a configured translation service", async () => {
    const fake = new FeatureFake();
    const app = setup(fake.services());
    const history = await app.request(request("/api/v1/translate", "a"));
    expect(history.status).toBe(200);
    expect(await history.json()).toEqual({ data: [], page: { nextCursor: null } });
    const filtered = await app.request(request("/api/v1/translate?status=queued", "a"));
    expect(filtered.status).toBe(400);
  });

  it("registers every AI feature request path and never returns a false accepted response", async () => {
    const app = setup();
    const conversationId = "50000000-0000-4000-8000-000000000005";
    const taskId = "60000000-0000-4000-8000-000000000006";
    const cases: Array<{ method: string; path: string; body?: unknown; key?: string; expected: number }> = [
      { method: "GET", path: "/api/v1/research", expected: 503 },
      { method: "POST", path: "/api/v1/research", key, body: { question: "What does the available evidence show?", depth: "standard" }, expected: 503 },
      { method: "GET", path: `/api/v1/research/${taskId}`, expected: 503 },
      { method: "POST", path: `/api/v1/research/${taskId}/retry`, key, body: {}, expected: 503 },
      { method: "POST", path: `/api/v1/research/${taskId}/cancel`, body: { reason: "user_requested" }, expected: 503 },
      { method: "GET", path: "/api/v1/verify", expected: 503 },
      { method: "POST", path: "/api/v1/verify", key, body: { claim: "This is a sufficiently long claim." }, expected: 503 },
      { method: "GET", path: `/api/v1/verify/${taskId}`, expected: 503 },
      { method: "GET", path: "/api/v1/translate/capabilities", expected: 200 },
      { method: "POST", path: "/api/v1/translate", key, body: { text: "Hello", sourceLanguage: "en", targetLanguage: "fr", mode: "translate" }, expected: 503 },
      { method: "GET", path: `/api/v1/translate/${taskId}`, expected: 503 },
      { method: "GET", path: "/api/v1/assistant/capabilities", expected: 200 },
      { method: "GET", path: "/api/v1/assistant/conversations", expected: 503 },
      { method: "POST", path: "/api/v1/assistant/conversations", key, body: { contextType: "general" }, expected: 503 },
      { method: "GET", path: `/api/v1/assistant/conversations/${conversationId}`, expected: 503 },
      { method: "POST", path: `/api/v1/assistant/conversations/${conversationId}/messages`, key, body: { content: "Summarize this.", contextType: "general", contextRefs: [], clientRequestId: key }, expected: 503 },
      { method: "GET", path: `/api/v1/assistant/tasks/${taskId}?conversationId=${conversationId}`, expected: 503 },
      { method: "POST", path: `/api/v1/assistant/tasks/${taskId}/retry`, key, body: { clientRequestId: key }, expected: 503 },
      { method: "POST", path: `/api/v1/assistant/tasks/${taskId}/cancel`, body: { reason: "user_requested", conversationId }, expected: 503 },
    ];
    for (const item of cases) {
      const response = await app.request(request(item.path, "a", {
        method: item.method,
        ...(item.body === undefined ? {} : { headers: { "content-type": "application/json", ...(item.key ? { "idempotency-key": item.key } : {}) }, body: JSON.stringify(item.body) }),
      }));
      expect(response.status, `${item.method} ${item.path}`).toBe(item.expected);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      if (item.expected === 503) expect(await response.json()).toHaveProperty("error.code");
    }
  });

  it("sanitizes service failures rather than returning internal error details", async () => {
    const fake = new FeatureFake();
    const services = fake.services();
    services.verify!.submit = async () => { throw new Error("provider token and database password"); };
    const response = await setup(services).request(request("/api/v1/verify", "a", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ claim: "A sufficiently long claim." }) }));
    expect(response.status).toBe(503);
    const payload = await response.json();
    expect(JSON.stringify(payload)).not.toMatch(/provider token|database password/);
    expect(payload).toMatchObject({ error: { code: "FEATURE_SERVICE_UNAVAILABLE", message: "The requested service is temporarily unavailable." } });

    const failingRead = fake.services();
    failingRead.verify!.get = async () => { throw new Error("database password"); };
    const readResponse = await setup(failingRead).request(request("/api/v1/verify/task-a", "a"));
    expect(readResponse.status).toBe(503);
    expect(await readResponse.json()).toMatchObject({ error: { code: "FEATURE_SERVICE_UNAVAILABLE" } });
  });
});
