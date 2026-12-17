import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxyBackendRequest } from "./proxy";

const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn(), getUser: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));

const actorId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "30000000-0000-4000-8000-000000000003";
const requestId = "70000000-0000-4000-8000-000000000007";

function authenticatedClient(sessionUserId = actorId) {
  mocks.getUser.mockResolvedValue({ data: { user: { id: actorId } }, error: null });
  mocks.getSession.mockResolvedValue({
    data: { session: { access_token: "short-lived-access-token", user: { id: sessionUserId } } },
    error: null,
  });
  return { auth: { getUser: mocks.getUser, getSession: mocks.getSession } };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("same-origin backend session BFF", () => {
  it("verifies the SSR user, forwards only its access token over HTTPS, and disables caching", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BACKEND_API_ORIGIN", "https://api.brintellio.example");
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: { project: { id: "p1" } } }), {
      status: 201,
      headers: { "content-type": "application/json", "x-request-id": "request-123" },
    }));
    vi.stubGlobal("fetch", backendFetch);

    const request = new NextRequest(`https://brintellio.example/api/backend/v1/workspaces/${workspaceId}/projects`, {
      method: "POST",
      headers: { origin: "https://brintellio.example", "content-type": "application/json", cookie: "sb-project-auth-token=browser-cookie", "x-request-id": requestId },
      body: JSON.stringify({ name: "Research" }),
    });
    const response = await proxyBackendRequest(request, ["workspaces", workspaceId, "projects"]);

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-request-id")).toBe(requestId);
    expect(await response.json()).toMatchObject({ data: { project: { id: "p1" } } });
    expect(mocks.getUser.mock.invocationCallOrder[0]).toBeLessThan(mocks.getSession.mock.invocationCallOrder[0] ?? Infinity);

    const [input, init] = backendFetch.mock.calls[0] ?? [];
    expect(String(input)).toBe(`https://api.brintellio.example/api/v1/workspaces/${workspaceId}/projects`);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer short-lived-access-token");
    expect(new Headers(init?.headers).get("x-request-id")).toBe(requestId);
    expect(new Headers(init?.headers).get("cookie")).toBeNull();
    expect(new Headers(init?.headers).get("x-user-id")).toBeNull();
    expect(init?.cache).toBe("no-store");
    expect(init?.redirect).toBe("manual");
  });

  it("rejects missing and mismatched verified sessions without forwarding", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BACKEND_API_ORIGIN", "https://api.brintellio.example");
    const backendFetch = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", backendFetch);
    mocks.createSupabaseServerClient.mockResolvedValue({ auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: { status: 401 } }),
      getSession: mocks.getSession,
    } });

    const request = new NextRequest("https://brintellio.example/api/backend/v1/workspaces/personal");
    expect((await proxyBackendRequest(request, ["workspaces", "personal"])).status).toBe(401);

    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient("20000000-0000-4000-8000-000000000002"));
    expect((await proxyBackendRequest(request, ["workspaces", "personal"])).status).toBe(401);
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("blocks cross-origin mutations, unapproved paths, oversized bodies, and insecure backend origins", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BACKEND_API_ORIGIN", "https://api.brintellio.example");
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", backendFetch);

    const url = `https://brintellio.example/api/backend/v1/workspaces/${workspaceId}/projects`;
    const foreignOrigin = new NextRequest(url, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
    expect((await proxyBackendRequest(foreignOrigin, ["workspaces", workspaceId, "projects"])).status).toBe(403);
    expect((await proxyBackendRequest(new NextRequest("https://brintellio.example/api/backend/v1/admin"), ["admin"])).status).toBe(404);

    const tooLarge = new NextRequest(url, {
      method: "POST",
      headers: { origin: "https://brintellio.example", "content-type": "application/json" },
      body: JSON.stringify({ name: "x".repeat(20_000) }),
    });
    expect((await proxyBackendRequest(tooLarge, ["workspaces", workspaceId, "projects"])).status).toBe(413);
    expect(backendFetch).not.toHaveBeenCalled();

    vi.stubEnv("BACKEND_API_ORIGIN", "http://api.brintellio.example");
    const unconfigured = await proxyBackendRequest(new NextRequest("https://brintellio.example/api/backend/v1/workspaces/personal"), ["workspaces", "personal"]);
    expect(unconfigured.status).toBe(503);
    expect(unconfigured.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await unconfigured.json()).toMatchObject({ error: { requestId: unconfigured.headers.get("x-request-id") } });
  });

  it("forwards approved billing query strings and private binary uploads", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BACKEND_API_ORIGIN", "https://api.brintellio.example");
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", backendFetch);

    const placement = new NextRequest("https://brintellio.example/api/backend/v1/monetag/placement?path=%2Fdiscover");
    expect((await proxyBackendRequest(placement, ["monetag", "placement"])).status).toBe(204);
    expect(String(backendFetch.mock.calls[0]?.[0])).toBe("https://api.brintellio.example/api/v1/monetag/placement?path=%2Fdiscover");

    const upload = new NextRequest("https://brintellio.example/api/backend/v1/storage/uploads/50000000-0000-4000-8000-000000000005", {
      method: "PUT",
      headers: {
        origin: "https://brintellio.example",
        "content-type": "text/plain",
        "x-storage-upload-grant": "signed-upload-grant",
      },
      body: "private upload bytes",
    });
    expect((await proxyBackendRequest(upload, ["storage", "uploads", "50000000-0000-4000-8000-000000000005"])).status).toBe(204);
    const [, init] = backendFetch.mock.calls[1] ?? [];
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("content-type")).toBe("text/plain");
    expect(new Headers(init?.headers).get("x-storage-upload-grant")).toBe("signed-upload-grant");
  });
});
