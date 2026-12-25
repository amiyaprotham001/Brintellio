import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";

const app = createApp();
const actorA = "10000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";
const workspaceA = "30000000-0000-4000-8000-000000000003";
const workspaceB = "40000000-0000-4000-8000-000000000004";
const projectA = "50000000-0000-4000-8000-000000000005";
const projectB = "60000000-0000-4000-8000-000000000006";

function createWorkspaceApp() {
  const workspace = { id: workspaceA, name: "Personal workspace", description: null };
  let project = {
    id: projectA,
    name: "Research",
    description: null as string | null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
  const requestFetcher: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? "GET";
    if (url.pathname.endsWith("/personal_workspaces")) {
      return Response.json(url.searchParams.get("id") === `eq.${workspaceB}` ? [] : [workspace]);
    }

    const requestedProject = url.searchParams.get("id");
    if (method === "GET") {
      return Response.json(requestedProject === `eq.${projectB}` ? [] : [{ ...project }]);
    }
    if (method === "POST") {
      const body = JSON.parse(String(init?.body)) as { name: string; description: string | null };
      project = { ...project, ...body };
      return Response.json([{ ...project }]);
    }
    if (method === "PATCH") {
      const body = JSON.parse(String(init?.body)) as Partial<typeof project>;
      project = { ...project, ...body, updated_at: "2026-01-02T00:00:00Z" };
      return Response.json([{ ...project }]);
    }
    if (method === "DELETE") return Response.json([{ id: project.id }]);
    return new Response(null, { status: 405 });
  };

  const verifier = vi.fn(async (token: string) => token === "valid-token"
    ? { authenticated: true as const, actorId: actorA }
    : { authenticated: false as const, unavailable: false });

  const configured = loadConfig({
    NODE_ENV: "test",
    SUPABASE_URL: "https://project-ref.supabase.co",
    SUPABASE_ANON_KEY: "public-test-anon-key",
  });
  const fetcher = vi.fn(requestFetcher);
  const workspaceApp = createApp({ config: configured, fetcher, verifyAccessToken: verifier });
  return { workspaceApp, fetcher, verifier };
}

function authenticatedRequest(path: string, token = "valid-token", init: RequestInit = {}) {
  return new Request(`https://backend.test${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
}

describe("health and API contract", () => {
  it("registers every feature endpoint exposed by the frontend BFF contract", () => {
    const registered = new Set(app.routes.map(({ method, path }) => `${method} ${path}`));
    const frontendEndpoints = [
      "GET /api/v1/documents",
      "GET /api/v1/documents/capabilities",
      "POST /api/v1/documents/upload",
      "POST /api/v1/documents/:documentId/complete-upload",
      "GET /api/v1/documents/:documentId/viewer",
      "GET /api/v1/documents/:documentId/search",
      "GET /api/v1/documents/:documentId/content",
      "GET /api/v1/documents/:documentId/download",
      "GET /api/v1/documents/:documentId/chat",
      "POST /api/v1/documents/:documentId/chat",
      "GET /api/v1/documents/:documentId/chat/tasks/:taskId",
      "GET /api/v1/assistant/capabilities",
      "GET /api/v1/assistant/conversations",
      "POST /api/v1/assistant/conversations",
      "GET /api/v1/assistant/conversations/:conversationId",
      "POST /api/v1/assistant/conversations/:conversationId/messages",
      "GET /api/v1/assistant/tasks/:taskId",
      "POST /api/v1/assistant/tasks/:taskId/retry",
      "POST /api/v1/assistant/tasks/:taskId/cancel",
      "GET /api/v1/research",
      "POST /api/v1/research",
      "GET /api/v1/research/:taskId",
      "GET /api/v1/verify",
      "POST /api/v1/verify",
      "GET /api/v1/verify/:taskId",
      "POST /api/v1/translate",
      "GET /api/v1/translate",
      "GET /api/v1/translate/:taskId",
      "POST /api/v1/translate/:taskId/cancel",
      "GET /api/v1/sources",
      "GET /api/v1/discover",
      "GET /api/v1/digests",
      "GET /api/v1/topics/:topicId",
      "POST /api/v1/topics/:topicId/follow",
      "DELETE /api/v1/topics/:topicId/follow",
      "GET /api/v1/articles/:articleId",
      "GET /api/v1/audio/library",
      "PUT /api/v1/audio/history/:audioId",
      "GET /api/v1/alerts",
      "POST /api/v1/alerts",
      "PATCH /api/v1/alerts/preferences",
      "PATCH /api/v1/alerts/:alertId",
      "DELETE /api/v1/alerts/:alertId",
      "GET /api/v1/billing/state",
      "GET /api/v1/billing/plans",
      "POST /api/v1/billing/checkout",
      "POST /api/v1/billing/portal",
    ];

    expect(frontendEndpoints.filter((endpoint) => !registered.has(endpoint))).toEqual([]);
  });

  it.each([
    ["/health/live", { status: "ok" }],
    ["/health/ready", { status: "ok" }],
    ["/api/v1/health", { status: "ok", apiVersion: "v1" }],
  ])("returns a bounded health response for %s", async (path, expected) => {
    const response = await app.request(path);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expected);
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("registers feature APIs behind verified bearer authentication", async () => {
    const config = loadConfig({ NODE_ENV: "test" });
    const featureApp = createApp({
      config,
      verifyAccessToken: async (token) => token === "valid-token"
        ? { authenticated: true, actorId: actorA }
        : { authenticated: false, unavailable: false },
    });

    const unauthenticated = await featureApp.request("/api/v1/research");
    expect(unauthenticated.status).toBe(401);
    const research = await featureApp.request(authenticatedRequest("/api/v1/research"));
    const discover = await featureApp.request(authenticatedRequest("/api/v1/discover"));
    expect(research.status).toBe(503);
    expect(discover.status).toBe(503);
    expect(await research.json()).toMatchObject({ error: { code: "RESEARCH_UNAVAILABLE" } });
    expect(await discover.json()).toMatchObject({ error: { code: "FEATURE_UNAVAILABLE" } });
    expect(research.headers.get("cache-control")).toBe("private, no-store");
  });

  it("allows CORS only for explicitly configured origins without cross-origin credentials", async () => {
    const corsApp = createApp({ config: loadConfig({ NODE_ENV: "test", FRONTEND_ORIGINS: "https://app.example.test" }) });
    const allowed = await corsApp.request("/api/v1/health", {
      method: "OPTIONS",
      headers: {
        origin: "https://app.example.test",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(allowed.headers.get("access-control-allow-origin")).toBe("https://app.example.test");
    expect(allowed.headers.get("access-control-allow-credentials")).toBeNull();
    expect(allowed.headers.get("access-control-allow-headers")).toContain("Authorization");

    const denied = await corsApp.request("/api/v1/health", { headers: { origin: "https://untrusted.example" } });
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("rejects undeclared query parameters with a sanitized validation error", async () => {
    const response = await app.request("/api/v1/health?access_token=secret");
    const body = await response.json() as { error: Record<string, string> };

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      requestId: response.headers.get("x-request-id"),
    });
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("preserves a valid client request ID across the backend boundary", async () => {
    const requestId = "70000000-0000-4000-8000-000000000007";
    const response = await app.request("/api/v1/health", { headers: { "x-request-id": requestId } });
    const body = await response.json() as { error?: { requestId?: string } };

    expect(response.headers.get("x-request-id")).toBe(requestId);
    expect(body.error).toBeUndefined();
  });

  it("publishes an OpenAPI 3.1 document for the versioned routes", async () => {
    const response = await app.request("/api/v1/openapi.json");
    const document = await response.json() as {
      openapi?: string;
      paths?: Record<string, unknown>;
      components?: { securitySchemes?: Record<string, unknown> };
    };

    expect(response.status).toBe(200);
    expect(document.openapi).toBe("3.1.0");
    expect(document.paths?.["/api/v1/health"]).toBeDefined();
    expect(document.paths?.["/health/live"]).toBeDefined();
    expect(document.paths?.["/health/ready"]).toBeDefined();
    expect(document.components?.securitySchemes?.bearerAuth).toMatchObject({ type: "http", scheme: "bearer" });
    expect(document.paths?.[`/api/v1/workspaces/{workspaceId}/projects`]).toBeDefined();
  });

  it("does not disclose details for unknown paths", async () => {
    const response = await app.request("/internal/config");
    const body = await response.json() as { error: { code: string } };

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(JSON.stringify(body)).not.toMatch(/secret|environment|stack/i);
  });

  it("sanitizes unexpected server errors", async () => {
    const errorApp = createApp();
    errorApp.get("/internal/failure", () => {
      throw new Error("private provider details");
    });

    const response = await errorApp.request("/internal/failure");
    const body = await response.json() as { error: { code: string; message: string } };

    expect(response.status).toBe(500);
    expect(body.error).toEqual({
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred",
      requestId: response.headers.get("x-request-id"),
    });
    expect(JSON.stringify(body)).not.toContain("private provider details");
  });

  it("requires a verified token and maps invalid, expired, and unavailable auth results safely", async () => {
    const { workspaceApp, verifier } = createWorkspaceApp();

    const missing = await workspaceApp.request("https://backend.test/api/v1/workspaces/personal");
    expect(missing.status).toBe(401);
    expect(verifier).not.toHaveBeenCalled();

    const invalid = await workspaceApp.request(authenticatedRequest("/api/v1/workspaces/personal", "invalid-token"));
    expect(invalid.status).toBe(401);

    const expired = await workspaceApp.request(authenticatedRequest("/api/v1/workspaces/personal", "expired-token"));
    expect(expired.status).toBe(401);
    expect(await expired.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });

    const unavailableApp = createApp({
      config: loadConfig({ NODE_ENV: "test" }),
      verifyAccessToken: async () => ({ authenticated: false, unavailable: true }),
    });
    const unavailable = await unavailableApp.request(authenticatedRequest("/api/v1/workspaces/personal"));
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toMatchObject({ error: { code: "AUTH_UNAVAILABLE" } });
  });

  it("authenticates billing routes with the shared Supabase token verifier", async () => {
    const { workspaceApp, verifier } = createWorkspaceApp();
    const response = await workspaceApp.request(authenticatedRequest("/api/v1/billing/state"));

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "BILLING_UNAVAILABLE" } });
    expect(verifier).toHaveBeenCalledWith("valid-token");
  });

  it("returns explicit unavailable responses instead of hiding unwired AI routes as not found", async () => {
    const { workspaceApp, verifier } = createWorkspaceApp();
    const task = await workspaceApp.request(authenticatedRequest("/api/v1/ai/tasks", "valid-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }));
    expect(task.status).toBe(503);
    expect(await task.json()).toMatchObject({ error: { code: "AI_UNAVAILABLE" } });

    const byok = await workspaceApp.request(authenticatedRequest("/api/v1/ai/keys/test-provider"));
    expect(byok.status).toBe(503);
    expect(await byok.json()).toMatchObject({ error: { code: "BYOK_UNAVAILABLE" } });
    expect(verifier).toHaveBeenCalledWith("valid-token");
  });

  it("uses only the verified actor and preserves the existing personal/project CRUD contract", async () => {
    const { workspaceApp, fetcher } = createWorkspaceApp();
    const personal = await workspaceApp.request(authenticatedRequest("/api/v1/workspaces/personal", "valid-token", {
      headers: { "x-user-id": actorB, "x-role": "admin" },
    }));
    const personalBody = await personal.json();
    expect(personal.status).toBe(200);
    expect(personalBody).toMatchObject({ data: { workspace: { id: workspaceA, type: "personal" } } });
    expect(new URL(String(fetcher.mock.calls[0]?.[0])).searchParams.get("owner_id")).toBe(`eq.${actorA}`);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("authorization")).toBe("Bearer valid-token");
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("apikey")).toBe("public-test-anon-key");

    const base = `/api/v1/workspaces/${workspaceA}/projects`;
    const created = await workspaceApp.request(authenticatedRequest(base, "valid-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: " New project ", description: " Details " }),
    }));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ data: { project: { id: projectA, name: "New project" } } });

    const detail = await workspaceApp.request(authenticatedRequest(`${base}/${projectA}`));
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({ data: { project: { id: projectA, createdAt: "2026-01-01T00:00:00Z" } } });

    const updated = await workspaceApp.request(authenticatedRequest(`${base}/${projectA}`, "valid-token", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Renamed" }),
    }));
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ data: { project: { name: "Renamed" } } });

    const deleted = await workspaceApp.request(authenticatedRequest(`${base}/${projectA}`, "valid-token", { method: "DELETE" }));
    expect(deleted.status).toBe(204);
  });

  it("denies a valid but foreign workspace/project identifier before returning data", async () => {
    const { workspaceApp, fetcher } = createWorkspaceApp();
    const foreignWorkspacePath = `/api/v1/workspaces/${workspaceB}/projects`;
    const foreignWorkspace = await workspaceApp.request(authenticatedRequest(foreignWorkspacePath));
    expect(foreignWorkspace.status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(1);

    const foreignProjectPath = `/api/v1/workspaces/${workspaceA}/projects/${projectB}`;
    const foreignProject = await workspaceApp.request(authenticatedRequest(foreignProjectPath));
    expect(foreignProject.status).toBe(404);
    expect(await foreignProject.json()).toMatchObject({ error: { code: "PROJECT_NOT_FOUND" } });
  });

  it("rejects client-supplied owner fields and undeclared query input", async () => {
    const { workspaceApp, fetcher } = createWorkspaceApp();
    const base = `/api/v1/workspaces/${workspaceA}/projects`;
    const body = await workspaceApp.request(authenticatedRequest(base, "valid-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Injected", owner_id: actorB }),
    }));
    expect(body.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();

    const query = await workspaceApp.request(authenticatedRequest(`${base}?owner_id=${actorB}`));
    expect(query.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
