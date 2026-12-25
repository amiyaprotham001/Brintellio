import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../../src/config.js";
import { registerContentFeatureRoutes, type ContentFeatureDependencies } from "../../src/content-feature-routes.js";
import type { AppEnv } from "../../src/types.js";

const ownerA = "10000000-0000-4000-8000-000000000001";
const ownerB = "20000000-0000-4000-8000-000000000002";
const assetId = "30000000-0000-4000-8000-000000000003";
const config = { SUPABASE_URL: undefined, SUPABASE_ANON_KEY: undefined } as unknown as AppConfig;

function setup(dependencies: ContentFeatureDependencies = {}) {
  const app = new OpenAPIHono<AppEnv>();
  app.use("*", async (context, next) => {
    context.set("requestId", "request-test");
    await next();
  });
  registerContentFeatureRoutes(app, config, fetch, dependencies, async (token) => token === "a"
    ? { authenticated: true, actorId: ownerA }
    : token === "b" ? { authenticated: true, actorId: ownerB } : { authenticated: false, unavailable: false });
  return app;
}

function request(path: string, token: string, init: RequestInit = {}) {
  return new Request(`https://api.example.test${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
}

describe("content feature routes", () => {
  it("requires a verified owner and returns unavailable instead of fabricating a feed", async () => {
    const app = setup();
    expect((await app.request("/api/v1/discover")).status).toBe(401);
    const response = await app.request(request("/api/v1/discover", "a"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "FEATURE_UNAVAILABLE" } });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("validates filters before invoking a source adapter and forwards owner-scoped filters", async () => {
    const calls: unknown[] = [];
    const app = setup({ adapters: { "discover.list": async (input) => {
      calls.push(input);
      return { body: { data: [], page: { nextCursor: null } } };
    } } });

    const duplicate = await app.request(request("/api/v1/discover?q=one&q=two", "a"));
    expect(duplicate.status).toBe(400);
    expect(calls).toHaveLength(0);

    const response = await app.request(request("/api/v1/discover?q=transit&sort=relevance", "b"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [], page: { nextCursor: null } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ actorId: ownerB, operation: "discover.list", query: { q: "transit", sort: "relevance" } });
  });

  it("registers an authenticated source directory contract without inventing source records", async () => {
    const unavailable = setup();
    expect((await unavailable.request("/api/v1/sources?q=climate")).status).toBe(401);
    const missingAdapter = await unavailable.request(request("/api/v1/sources?q=climate", "a"));
    expect(missingAdapter.status).toBe(503);
    expect(await missingAdapter.json()).toMatchObject({ error: { code: "FEATURE_UNAVAILABLE" } });

    const calls: unknown[] = [];
    const app = setup({ adapters: { "sources.list": async (input) => {
      calls.push(input);
      return { body: { data: [], page: { nextCursor: null } } };
    } } });
    const response = await app.request(request("/api/v1/sources?q=climate&type=government", "b"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: [], page: { nextCursor: null } });
    expect(calls[0]).toMatchObject({ actorId: ownerB, operation: "sources.list", query: { q: "climate", type: "government" } });
  });

  it("forwards validated document upload contracts with a stable idempotency key", async () => {
    const calls: unknown[] = [];
    const app = setup({ adapters: { "documents.upload": async (input) => {
      calls.push(input);
      return { status: 201, body: { data: { id: assetId, status: "awaiting_upload" } } };
    } } });
    const body = { name: "notes.txt", mime: "text/plain", size: 42 };
    const send = () => app.request(request("/api/v1/documents/upload", "a", {
      method: "POST",
      headers: { origin: "https://api.example.test", "content-type": "application/json", "idempotency-key": "upload-key" },
      body: JSON.stringify(body),
    }));
    const response = await send();
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: { id: assetId, status: "awaiting_upload" } });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(calls[0]).toMatchObject({ actorId: ownerA, idempotencyKey: "upload-key", operation: "documents.upload", body });

    const invalid = await app.request(request("/api/v1/documents/upload", "a", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, ownerId: ownerB }),
    }));
    expect(invalid.status).toBe(400);
    expect(calls).toHaveLength(1);
  });

  it("checks private audio ownership and duration before persisting listening progress", async () => {
    const writes: unknown[] = [];
    const app = setup({ persistence: {
      resolveOwnedAudioAsset: async (ownerId, token, id) => ownerId === ownerA && token === "a" && id === assetId
        ? { workspaceId: "40000000-0000-4000-8000-000000000004", kind: "audio", privacy: "private", status: "ready", durationSeconds: 120 }
        : null,
      saveAudioProgress: async (...args) => { writes.push(args); },
    } });
    const body = { positionSeconds: 40, durationSeconds: 120, completed: false };
    const response = await app.request(request(`/api/v1/audio/history/${assetId}`, "a", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { id: assetId, positionSeconds: 40, durationSeconds: 120, completed: false } });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual([ownerA, "a", assetId, "40000000-0000-4000-8000-000000000004", body]);

    const foreign = await app.request(request(`/api/v1/audio/history/${assetId}`, "b", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    expect(foreign.status).toBe(404);
    const invalidProgress = await app.request(request(`/api/v1/audio/history/${assetId}`, "a", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, positionSeconds: 121 }),
    }));
    expect(invalidProgress.status).toBe(400);
    expect(writes).toHaveLength(1);
  });

  it("loads the authenticated owner's persisted audio library from its adapter", async () => {
    const calls: unknown[] = [];
    const app = setup({ persistence: {
      resolveOwnedAudioAsset: async () => null,
      saveAudioProgress: async () => {},
      listAudioLibrary: async (...args) => { calls.push(args); return { data: { items: [], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } }; },
    } });
    const response = await app.request(request("/api/v1/audio/library?q=briefing&cursor=MQ", "b"));
    expect(response.status).toBe(200);
    expect(calls).toEqual([[ownerB, "b", { q: "briefing", cursor: "MQ" }]]);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("does not claim document processing, alerts, schedules, or delivery are enabled by default", async () => {
    const app = setup();
    for (const path of ["/api/v1/documents/capabilities", "/api/v1/alerts", "/api/v1/digests"]) {
      const response = await app.request(request(path, "a"));
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("registers every content feature request path without accepting work that has no adapter", async () => {
    const app = setup();
    const conversationId = "40000000-0000-4000-8000-000000000004";
    const taskId = "50000000-0000-4000-8000-000000000005";
    const cases: Array<{ method: string; path: string; body?: unknown }> = [
      { method: "GET", path: "/api/v1/sources?q=climate" },
      { method: "GET", path: "/api/v1/discover" },
      { method: "GET", path: "/api/v1/topics/topic-a?sort=recent" },
      { method: "POST", path: "/api/v1/topics/topic-a/follow", body: {} },
      { method: "DELETE", path: "/api/v1/topics/topic-a/follow" },
      { method: "GET", path: "/api/v1/articles/article-a" },
      { method: "GET", path: "/api/v1/digests" },
      { method: "GET", path: "/api/v1/documents/capabilities" },
      { method: "GET", path: "/api/v1/documents" },
      { method: "POST", path: "/api/v1/documents/upload", body: { name: "notes.txt", mime: "text/plain", size: 12 } },
      { method: "POST", path: `/api/v1/documents/${assetId}/complete-upload`, body: { uploadToken: "token" } },
      { method: "POST", path: `/api/v1/documents/${assetId}/retry` },
      { method: "DELETE", path: `/api/v1/documents/${assetId}` },
      { method: "GET", path: `/api/v1/documents/${assetId}/viewer?page=1` },
      { method: "GET", path: `/api/v1/documents/${assetId}/search?q=budget` },
      { method: "GET", path: `/api/v1/documents/${assetId}/content` },
      { method: "GET", path: `/api/v1/documents/${assetId}/download` },
      { method: "GET", path: `/api/v1/documents/${assetId}/chat` },
      { method: "POST", path: `/api/v1/documents/${assetId}/chat`, body: { message: "Summarize this.", clientRequestId: "client-request" } },
      { method: "GET", path: `/api/v1/documents/${assetId}/chat/${conversationId}` },
      { method: "GET", path: `/api/v1/documents/${assetId}/chat/tasks/${taskId}?conversationId=${conversationId}` },
      { method: "POST", path: `/api/v1/documents/${assetId}/chat/tasks/${taskId}/retry`, body: { clientRequestId: "client-request" } },
      { method: "GET", path: "/api/v1/audio/library" },
      { method: "PUT", path: `/api/v1/audio/history/${assetId}`, body: { positionSeconds: 10, durationSeconds: 100, completed: false } },
      { method: "GET", path: "/api/v1/alerts" },
      { method: "POST", path: "/api/v1/alerts", body: { name: "Transit", topic: "Transit" } },
      { method: "PATCH", path: `/api/v1/alerts/${taskId}`, body: { status: "paused" } },
      { method: "DELETE", path: `/api/v1/alerts/${taskId}` },
      { method: "PATCH", path: "/api/v1/alerts/preferences", body: { preferences: [] } },
    ];
    for (const item of cases) {
      const response = await app.request(request(item.path, "a", {
        method: item.method,
        ...(item.body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(item.body) }),
      }));
      expect(response.status, `${item.method} ${item.path}`).toBe(503);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toHaveProperty("error.code");
    }
  });
});
