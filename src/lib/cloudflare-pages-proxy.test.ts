import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pagesProxy, { type PagesProxyEnvironment } from "../../cloudflare/pages-proxy/worker";

const publicOrigin = "https://brintellio.me";
const nextOrigin = "https://ssr-origin.brintellio.me";
const internalOrigin = "http://127.0.0.1:3001";

function createEnvironment(assetResponse = new Response("Not found", { status: 404 })): PagesProxyEnvironment {
  return {
    ASSETS: { fetch: vi.fn(async () => assetResponse) },
    NEXT_ORIGIN: nextOrigin,
    NEXT_INTERNAL_ORIGIN: internalOrigin,
    CF_ACCESS_CLIENT_ID: "pages-service-client-id",
    CF_ACCESS_CLIENT_SECRET: "pages-service-client-secret",
  };
}

describe("Cloudflare Pages Next.js origin proxy", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let forwardedRequest: Request | undefined;

  beforeEach(() => {
    forwardedRequest = undefined;
    fetchMock = vi.fn(async (request: Request) => {
      forwardedRequest = request;
      return new Response("origin response");
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("serves matching static assets without contacting the Next.js origin", async () => {
    const env = createEnvironment(new Response("asset", { status: 200 }));
    const response = await pagesProxy.fetch(new Request(`${publicOrigin}/_next/static/app.js`), env);

    expect(await response.text()).toBe("asset");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("proxies a dynamic request and preserves URL, cookie, and origin context", async () => {
    const request = new Request(`${publicOrigin}/app?tab=library`, {
      headers: {
        cookie: "sb-access-token=session-value",
        "cf-connecting-ip": "203.0.113.20",
        "x-forwarded-for": "attacker-controlled",
      },
    });

    const response = await pagesProxy.fetch(request, createEnvironment());

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(forwardedRequest?.url).toBe(`${nextOrigin}/app?tab=library`);
    expect(forwardedRequest?.headers.get("cookie")).toBe("sb-access-token=session-value");
    expect(forwardedRequest?.headers.get("x-forwarded-host")).toBe("brintellio.me");
    expect(forwardedRequest?.headers.get("x-forwarded-proto")).toBe("https");
    expect(forwardedRequest?.headers.get("x-brintellio-public-origin")).toBe(publicOrigin);
    expect(forwardedRequest?.headers.get("x-forwarded-for")).toBe("203.0.113.20");
    expect(forwardedRequest?.headers.get("cf-access-client-secret")).toBe("pages-service-client-secret");
  });

  it("streams same-origin Server Action bodies with the validated public origin context", async () => {
    const request = new Request(`${publicOrigin}/app`, {
      method: "POST",
      headers: {
        origin: publicOrigin,
        "next-action": "action-id",
        "content-type": "text/plain",
      },
      body: "server-action-payload",
    });

    const response = await pagesProxy.fetch(request, createEnvironment());

    expect(response.status).toBe(200);
    expect(forwardedRequest?.headers.get("origin")).toBe(publicOrigin);
    expect(forwardedRequest?.headers.get("x-forwarded-host")).toBe("brintellio.me");
    expect(forwardedRequest?.headers.get("x-brintellio-public-origin")).toBe(publicOrigin);
    expect(await forwardedRequest?.text()).toBe("server-action-payload");
  });

  it.each([
    ["cross-origin POST", new Request(`${publicOrigin}/api/v1/profile`, { method: "POST", headers: { origin: "https://attacker.example" } })],
    ["POST without Origin", new Request(`${publicOrigin}/api/v1/profile`, { method: "POST" })],
  ])("rejects %s before contacting the origin", async (_name, request) => {
    const response = await pagesProxy.fetch(request, createEnvironment());

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed when the origin or Access service credentials are missing", async () => {
    const missingOrigin = createEnvironment();
    missingOrigin.NEXT_ORIGIN = undefined;
    const missingAccess = createEnvironment();
    missingAccess.CF_ACCESS_CLIENT_SECRET = undefined;

    expect((await pagesProxy.fetch(new Request(`${publicOrigin}/app`), missingOrigin)).status).toBe(503);
    expect((await pagesProxy.fetch(new Request(`${publicOrigin}/app`), missingAccess)).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rewrites only internal absolute redirects and preserves multiple Set-Cookie headers", async () => {
    fetchMock.mockImplementationOnce(async (request: Request) => {
      forwardedRequest = request;
      const headers = new Headers();
      headers.set("location", `${internalOrigin}/login?notice=auth-unavailable`);
      headers.append("set-cookie", "sb-a=one; Path=/; HttpOnly; Secure");
      headers.append("set-cookie", "sb-b=two; Path=/; HttpOnly; Secure");
      return new Response(null, { status: 307, headers });
    });

    const response = await pagesProxy.fetch(new Request(`${publicOrigin}/auth/callback`), createEnvironment());

    expect(response.headers.get("location")).toBe(`${publicOrigin}/login?notice=auth-unavailable`);
    expect(response.headers.getSetCookie()).toEqual([
      "sb-a=one; Path=/; HttpOnly; Secure",
      "sb-b=two; Path=/; HttpOnly; Secure",
    ]);
  });

  it("does not rewrite redirects to unrelated external authentication hosts", async () => {
    fetchMock.mockImplementationOnce(async (request: Request) => {
      forwardedRequest = request;
      return Response.redirect("https://auth.example.test/callback", 302);
    });

    const response = await pagesProxy.fetch(new Request(`${publicOrigin}/login`), createEnvironment());

    expect(response.headers.get("location")).toBe("https://auth.example.test/callback");
  });
});
