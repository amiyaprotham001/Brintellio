import { describe, expect, it, vi } from "vitest";
import { createSupabaseTokenVerifier } from "../../src/auth.js";
import { loadConfig } from "../../src/config.js";

const userId = "10000000-0000-4000-8000-000000000001";
const config = loadConfig({
  NODE_ENV: "test",
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_ANON_KEY: "public-test-anon-key",
});

function responseFetcher(status: number, body: unknown) {
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  }));
  return fetcher;
}

describe("Supabase access token verification", () => {
  it("uses the publishable key for server-side user-token verification", async () => {
    const publishableConfig = loadConfig({
      NODE_ENV: "test",
      SUPABASE_URL: "https://project-ref.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "public-test-publishable-key",
    });
    const fetcher = responseFetcher(200, { id: userId });
    const verifier = createSupabaseTokenVerifier(publishableConfig, fetcher);

    await verifier?.("opaque-test-access-token");

    const [, init] = fetcher.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get("apikey")).toBe("public-test-publishable-key");
  });

  it("delegates signature, expiry and project-key validation to Supabase Auth", async () => {
    const fetcher = responseFetcher(200, {
      id: userId,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: { role: "admin" },
      user_metadata: { role: "admin" },
    });
    const verifier = createSupabaseTokenVerifier(config, fetcher);
    const result = await verifier?.("opaque-test-access-token");

    expect(result).toEqual({ authenticated: true, actorId: userId });
    const [input, init] = fetcher.mock.calls[0] ?? [];
    expect(new URL(input instanceof Request ? input.url : String(input)).pathname).toBe("/auth/v1/user");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer opaque-test-access-token");
    expect(new Headers(init?.headers).get("apikey")).toBe("public-test-anon-key");
  });

  it("rejects users whose account deletion has been requested", async () => {
    const verifier = createSupabaseTokenVerifier(config, responseFetcher(200, {
      id: userId,
      app_metadata: { account_deletion_pending: true },
    }));
    await expect(verifier?.("active-token")).resolves.toEqual({ authenticated: false, unavailable: false });
  });

  it("rejects Auth-banned users even when their access token has not expired", async () => {
    const verifier = createSupabaseTokenVerifier(config, responseFetcher(200, {
      id: userId,
      banned_until: new Date(Date.now() + 60_000).toISOString(),
    }));
    await expect(verifier?.("active-token")).resolves.toEqual({ authenticated: false, unavailable: false });
  });

  it.each([
    [401, { code: "bad_jwt", message: "invalid token" }],
    [401, { code: "bad_jwt", message: "expired token" }],
  ])("rejects invalid/expired credentials using the Auth service result (%i)", async (status, body) => {
    const verifier = createSupabaseTokenVerifier(config, responseFetcher(status, body));
    await expect(verifier?.("untrusted-token")).resolves.toEqual({ authenticated: false, unavailable: false });
  });

  it("distinguishes Auth service outages from invalid credentials", async () => {
    const verifier = createSupabaseTokenVerifier(config, responseFetcher(503, { message: "maintenance" }));
    await expect(verifier?.("some-token")).resolves.toEqual({ authenticated: false, unavailable: true });
  });

  it("fails closed when project configuration is absent", () => {
    expect(createSupabaseTokenVerifier(loadConfig({ NODE_ENV: "test" }))).toBeNull();
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow("SUPABASE_URL");
  });
});
