import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxyBackendRequest, proxyBackendStreamRequest } from "./proxy";

const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn(), getUser: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));

const actorId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "30000000-0000-4000-8000-000000000003";
const requestId = "70000000-0000-4000-8000-000000000007";

function useProductionBackend(origin = "https://api.brintellio.example") {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "production");
  vi.stubEnv("BACKEND_API_ORIGIN_PRODUCTION", origin);
}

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
    useProductionBackend();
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

  it("keeps encoded opaque identifiers inside one backend route segment", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>(async () => Response.json({ data: { id: "opaque/task" } }));
    vi.stubGlobal("fetch", backendFetch);

    const path = ["research", "opaque/task"];
    const request = new NextRequest("https://brintellio.example/api/backend/v1/research/opaque%2Ftask");
    const response = await proxyBackendRequest(request, path);

    expect(response.status).toBe(200);
    expect(String(backendFetch.mock.calls[0]?.[0])).toBe("https://api.brintellio.example/api/v1/research/opaque%2Ftask");
  });

  it("rejects missing and mismatched verified sessions without forwarding", async () => {
    useProductionBackend();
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
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", backendFetch);

    const url = `https://brintellio.example/api/backend/v1/workspaces/${workspaceId}/projects`;
    const foreignOrigin = new NextRequest(url, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
    expect((await proxyBackendRequest(foreignOrigin, ["workspaces", workspaceId, "projects"])).status).toBe(403);
    const nonOriginHeader = new NextRequest(url, { method: "POST", headers: { origin: "https://brintellio.example/path", "content-type": "application/json" }, body: "{}" });
    expect((await proxyBackendRequest(nonOriginHeader, ["workspaces", workspaceId, "projects"])).status).toBe(403);
    expect((await proxyBackendRequest(new NextRequest("https://brintellio.example/api/backend/v1/admin"), ["admin"])).status).toBe(404);

    const tooLarge = new NextRequest(url, {
      method: "POST",
      headers: { origin: "https://brintellio.example", "content-type": "application/json" },
      body: JSON.stringify({ name: "x".repeat(20_000) }),
    });
    expect((await proxyBackendRequest(tooLarge, ["workspaces", workspaceId, "projects"])).status).toBe(413);
    expect(backendFetch).not.toHaveBeenCalled();

    vi.stubEnv("BACKEND_API_ORIGIN_PRODUCTION", "http://api.brintellio.example");
    const unconfigured = await proxyBackendRequest(new NextRequest("https://brintellio.example/api/backend/v1/workspaces/personal"), ["workspaces", "personal"]);
    expect(unconfigured.status).toBe(503);
    expect(unconfigured.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
    expect(await unconfigured.json()).toMatchObject({ error: { requestId: unconfigured.headers.get("x-request-id") } });
  });

  it("routes preview traffic only to its separately configured backend", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BRINTELLIO_DEPLOYMENT_ENV", "preview");
    vi.stubEnv("BACKEND_API_ORIGIN_PRODUCTION", "https://api.brintellio.example");
    vi.stubEnv("BACKEND_API_ORIGIN_PREVIEW", "https://api-preview.brintellio.example");
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", backendFetch);

    const request = new NextRequest("https://preview.brintellio.example/api/backend/v1/workspaces/personal");
    expect((await proxyBackendRequest(request, ["workspaces", "personal"])).status).toBe(200);
    expect(String(backendFetch.mock.calls[0]?.[0]))
      .toBe("https://api-preview.brintellio.example/api/v1/workspaces/personal");
  });

  it("maps backend timeout and network failures to a non-sensitive 503", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => {
      throw new DOMException("socket timed out", "TimeoutError");
    }));

    const response = await proxyBackendRequest(
      new NextRequest("https://brintellio.example/api/backend/v1/workspaces/personal"),
      ["workspaces", "personal"],
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "BACKEND_UNAVAILABLE" } });
  });

  it("forwards approved billing query strings and private binary uploads", async () => {
    useProductionBackend();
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
    expect(init?.body).toBeInstanceOf(ArrayBuffer);
    expect((init?.body as ArrayBuffer).byteLength).toBe(new TextEncoder().encode("private upload bytes").byteLength);
    expect(new Headers(init?.headers).get("x-storage-upload-grant")).toBe("signed-upload-grant");
  });

  it("preserves authenticated document content and download responses above the JSON limit", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const bytes = new Uint8Array(1024 * 1024 + 1).fill(37);
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(bytes, {
      status: 200,
      headers: { "content-type": "application/pdf", "content-disposition": "attachment; filename=report.pdf" },
    }));
    vi.stubGlobal("fetch", backendFetch);

    for (const resource of ["content", "download"]) {
      const id = "50000000-0000-4000-8000-000000000005";
      const path = ["documents", id, resource];
      const request = new NextRequest(`https://brintellio.example/api/backend/v1/${path.join("/")}`);
      const response = await proxyBackendRequest(request, path);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/pdf");
      expect(response.headers.get("content-disposition")).toBe("attachment; filename=report.pdf");
      expect((await response.arrayBuffer()).byteLength).toBe(bytes.byteLength);
    }
    expect(backendFetch).toHaveBeenCalledTimes(2);
  }, 15_000);

  it("allows bounded extracted page text above the generic JSON response limit", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const pageText = "x".repeat(1_100_000);
    const backendFetch = vi.fn<typeof fetch>(async () => Response.json({ data: { viewer: { text: pageText } } }));
    vi.stubGlobal("fetch", backendFetch);
    const id = "50000000-0000-4000-8000-000000000005";
    const path = ["documents", id, "viewer"];
    const response = await proxyBackendRequest(
      new NextRequest(`https://brintellio.example/api/backend/v1/${path.join("/")}?page=1`), path,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).data.viewer.text).toHaveLength(pageText.length);
  }, 15_000);

  it("allows only the authenticated feature-contract routes through the same-origin BFF", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", backendFetch);

    const id = "50000000-0000-4000-8000-000000000005";
    const conversationId = "60000000-0000-4000-8000-000000000006";
    const cases: Array<{ method: string; path: string[]; query?: string; body?: string }> = [
      { method: "GET", path: ["sources"], query: "?q=climate&type=government" },
      { method: "GET", path: ["research"] },
      { method: "POST", path: ["research"], body: JSON.stringify({ question: "A sufficiently detailed research question?", depth: "standard" }) },
      { method: "GET", path: ["research", id] },
      { method: "POST", path: ["research", id, "retry"], body: "{}" },
      { method: "POST", path: ["research", id, "cancel"], body: JSON.stringify({ reason: "user_requested" }) },
      { method: "POST", path: ["verify"], body: JSON.stringify({ claim: "A sufficiently detailed claim." }) },
      { method: "GET", path: ["verify", id] },
      { method: "GET", path: ["discover"] },
      { method: "GET", path: ["topics", id], query: "?sort=recent" },
      { method: "POST", path: ["topics", id, "follow"], body: "{}" },
      { method: "DELETE", path: ["topics", id, "follow"] },
      { method: "GET", path: ["digests"] },
      { method: "GET", path: ["documents"] },
      { method: "GET", path: ["documents", "capabilities"] },
      { method: "POST", path: ["documents", "upload"], body: JSON.stringify({ name: "notes.txt", mime: "text/plain", size: 12 }) },
      { method: "POST", path: ["documents", id, "complete-upload"], body: JSON.stringify({ uploadToken: "one-time-token" }) },
      { method: "POST", path: ["documents", id, "retry"], body: "{}" },
      { method: "DELETE", path: ["documents", id] },
      { method: "GET", path: ["documents", id, "viewer"], query: "?page=1" },
      { method: "GET", path: ["documents", id, "search"], query: "?q=budget" },
      { method: "GET", path: ["billing", "plans"] },
      { method: "GET", path: ["documents", id, "chat"] },
      { method: "POST", path: ["documents", id, "chat"], body: JSON.stringify({ message: "Explain this page." }) },
      { method: "GET", path: ["documents", id, "chat", conversationId] },
      { method: "GET", path: ["documents", id, "chat", "tasks", conversationId], query: `?conversationId=${conversationId}` },
      { method: "POST", path: ["documents", id, "chat", "tasks", conversationId, "retry"], body: JSON.stringify({ clientRequestId: id }) },
      { method: "GET", path: ["assistant", "capabilities"] },
      { method: "GET", path: ["assistant", "conversations"], query: "?q=policy&cursor=page" },
      { method: "POST", path: ["assistant", "conversations"], body: JSON.stringify({ contextType: "general" }) },
      { method: "GET", path: ["assistant", "conversations", conversationId] },
      { method: "POST", path: ["assistant", "conversations", conversationId, "messages"], body: JSON.stringify({ content: "Summarize this." }) },
      { method: "GET", path: ["assistant", "tasks", id], query: `?conversationId=${conversationId}` },
      { method: "POST", path: ["assistant", "tasks", id, "retry"], body: JSON.stringify({ clientRequestId: id }) },
      { method: "POST", path: ["assistant", "tasks", id, "cancel"], body: JSON.stringify({ reason: "user_requested", conversationId }) },
      { method: "GET", path: ["translate", "capabilities"] },
      { method: "GET", path: ["translate"] },
      { method: "POST", path: ["translate"], body: JSON.stringify({ text: "Hello", sourceLanguage: "en", targetLanguage: "fr", mode: "translate" }) },
      { method: "GET", path: ["translate", id] },
      { method: "POST", path: ["translate", id, "cancel"], body: JSON.stringify({ reason: "user_requested" }) },
      { method: "GET", path: ["audio", "library"] },
      { method: "PUT", path: ["audio", "history", id], body: JSON.stringify({ positionSeconds: 10, durationSeconds: 100, completed: false }) },
      { method: "GET", path: ["alerts"] },
      { method: "POST", path: ["alerts"], body: JSON.stringify({ name: "Monitor", topic: "Transit" }) },
      { method: "PATCH", path: ["alerts", id], body: JSON.stringify({ status: "paused" }) },
      { method: "DELETE", path: ["alerts", id] },
      { method: "PATCH", path: ["alerts", "preferences"], body: JSON.stringify({ preferences: [] }) },
      { method: "POST", path: ["account", "deletion"], body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }) },
    ];

    for (const item of cases) {
      const url = new URL(`/api/backend/v1/${item.path.join("/")}`, "https://brintellio.example");
      url.search = item.query ?? "";
      const method = item.method;
      const request = new NextRequest(url, {
        method,
        headers: {
          ...(method === "GET" ? {} : { origin: "https://brintellio.example", "content-type": "application/json" }),
        },
        ...(item.body === undefined ? {} : { body: item.body }),
      });
      const response = await proxyBackendRequest(request, item.path);
      expect(response.status, `${method} ${item.path.join("/")}`).toBe(200);
      const forwarded = backendFetch.mock.calls.at(-1)?.[1];
      expect(forwarded?.method).toBe(method);
      expect(new Headers(forwarded?.headers).get("authorization")).toBe("Bearer short-lived-access-token");
    }

    const audioPut = backendFetch.mock.calls.find(([, init]) => init?.method === "PUT")?.[1];
    expect(new Headers(audioPut?.headers).get("content-type")).toBe("application/json");
    expect(new Headers(audioPut?.headers).get("x-storage-upload-grant")).toBeNull();

    const disallowed = await proxyBackendRequest(new NextRequest("https://brintellio.example/api/backend/v1/alerts/admin/extra", {
      method: "PATCH",
      headers: { origin: "https://brintellio.example", "content-type": "application/json" },
      body: "{}",
    }), ["alerts", "admin", "extra"]);
    expect(disallowed.status).toBe(404);
  });

  it("passes private document content as a bounded PDF response", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response(new Uint8Array([37, 80, 68, 70]), {
      status: 200,
      headers: { "content-type": "application/pdf", "content-disposition": "inline; filename=report.pdf", "accept-ranges": "bytes" },
    })));

    const request = new NextRequest("https://brintellio.example/api/backend/v1/documents/50000000-0000-4000-8000-000000000005/content");
    const response = await proxyBackendRequest(request, ["documents", "50000000-0000-4000-8000-000000000005", "content"]);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe("inline; filename=report.pdf");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
  });
});

describe("same-origin backend SSE transport", () => {
  const conversationId = "60000000-0000-4000-8000-000000000006";
  const streamPath = ["assistant", "conversations", conversationId, "messages"];
  const streamUrl = `https://brintellio.example/api/backend/stream/v1/${streamPath.join("/")}`;

  function streamRequest(url = streamUrl) {
    return new NextRequest(url, {
      method: "POST",
      headers: {
        origin: "https://brintellio.example",
        "content-type": "application/json",
        accept: "text/event-stream",
        "idempotency-key": requestId,
        cookie: "sb-project-auth-token=browser-cookie",
      },
      body: JSON.stringify({ content: "Hello", clientRequestId: requestId }),
    });
  }

  it("passes SSE chunks through without buffering and cancels upstream when the client stops reading", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    let cancelled = false;
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"delta":"hello"}\n\n'));
      },
      cancel() {
        cancelled = true;
      },
    }), { status: 200, headers: { "content-type": "text/event-stream" } }));
    vi.stubGlobal("fetch", backendFetch);

    const response = await proxyBackendStreamRequest(streamRequest(), streamPath);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    const reader = response.body!.getReader();
    const firstChunk = await reader.read();
    expect(new TextDecoder().decode(firstChunk.value)).toContain('"delta":"hello"');
    const [, init] = backendFetch.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer short-lived-access-token");
    expect(new Headers(init?.headers).get("idempotency-key")).toBe(requestId);
    expect(new Headers(init?.headers).get("cookie")).toBeNull();
    expect(init?.redirect).toBe("manual");
    await reader.cancel("user stopped stream");
    expect(cancelled).toBe(true);
  });

  it("rejects unapproved paths and non-SSE backend responses", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    const backendFetch = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ data: {} }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", backendFetch);

    const disallowed = await proxyBackendStreamRequest(streamRequest(), ["assistant", "tasks", conversationId]);
    expect(disallowed.status).toBe(404);
    const notStream = await proxyBackendStreamRequest(streamRequest(), streamPath);
    expect(notStream.status).toBe(502);
    expect(backendFetch).toHaveBeenCalledTimes(1);
  });

  it("enforces the stream byte cap even when the upstream omits content-length", async () => {
    useProductionBackend();
    mocks.createSupabaseServerClient.mockResolvedValue(authenticatedClient());
    let cancelled = false;
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(16 * 1024 * 1024 + 1));
      },
      cancel() {
        cancelled = true;
      },
    }), { status: 200, headers: { "content-type": "text/event-stream" } })));

    const response = await proxyBackendStreamRequest(streamRequest(), streamPath);
    const reader = response.body!.getReader();
    await expect(reader.read()).rejects.toThrow("configured limit");
    expect(cancelled).toBe(true);
  });
});
