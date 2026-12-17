import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { updateSupabaseSession } from "./middleware";

const supabase = vi.hoisted(() => ({ createServerClient: vi.fn(), getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: supabase.createServerClient }));

const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const originalPublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

beforeEach(() => {
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
  if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
  if (originalPublishableKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
});

describe("Supabase route middleware", () => {
  it.each(["/app/settings?tab=security", "/app/workspace/projects/project%2F1?workspaceId=space%252F1", "/app/research?taskId=task%2F1"])("retains %s in the unauthenticated redirect", async (destination) => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const response = await updateSupabaseSession(new NextRequest(`https://brintellio.example${destination}`));
    expect(new URL(response.headers.get("location") as string).searchParams.get("next")).toBe(destination);
  });

  it("rejects malformed path escapes in the same way as the layout", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const response = await updateSupabaseSession(new NextRequest("https://brintellio.example/app/documents/%zz?tab=versions"));
    expect(new URL(response.headers.get("location") as string).searchParams.get("next")).toBe("/app");
  });

  it("preserves a protected deep link and its query when auth is not configured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const request = new NextRequest("https://brintellio.example/app/documents/report-7?tab=versions&page=2");

    const response = await updateSupabaseSession(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const location = new URL(response.headers.get("location") as string);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/app/documents/report-7?tab=versions&page=2");
    expect(supabase.createServerClient).not.toHaveBeenCalled();
  });

  it("preserves a protected deep link for an unauthenticated Supabase session", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
    supabase.getUser.mockResolvedValue({ data: { user: null }, error: null });
    supabase.createServerClient.mockImplementation((_url, _key, options) => ({
      auth: { getUser: supabase.getUser },
      cookies: options.cookies,
    }));
    const request = new NextRequest("https://brintellio.example/app/library?collection=reading");

    const response = await updateSupabaseSession(request);

    expect(supabase.getUser).toHaveBeenCalledOnce();
    expect(new URL(response.headers.get("location") as string).searchParams.get("next")).toBe("/app/library?collection=reading");
    const options = supabase.createServerClient.mock.calls[0][2];
    expect(supabase.createServerClient.mock.calls[0][1]).toBe("test-publishable-key");
    expect(options.cookieOptions).toMatchObject({ httpOnly: true, sameSite: "lax", secure: true });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("does not redirect public auth routes when there is no authenticated user", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const response = await updateSupabaseSession(new NextRequest("https://brintellio.example/login?next=%2Fapp"));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("fails closed with a safe unavailable notice when session lookup throws", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    supabase.getUser.mockRejectedValue(new Error("provider details"));
    supabase.createServerClient.mockReturnValue({ auth: { getUser: supabase.getUser } });
    const response = await updateSupabaseSession(new NextRequest("https://brintellio.example/app/library?type=document&page=2"));
    const location = new URL(response.headers.get("location") as string);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("notice")).toBe("auth-unavailable");
    expect(location.searchParams.get("next")).toBe("/app/library?type=document&page=2");
    expect(location.toString()).not.toContain("provider details");
    const publicResponse = await updateSupabaseSession(new NextRequest("https://brintellio.example/login"));
    expect(publicResponse.status).toBe(200);
  });

  it("distinguishes service errors from an expired or missing session", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    supabase.createServerClient.mockReturnValue({ auth: { getUser: supabase.getUser } });
    supabase.getUser.mockResolvedValueOnce({ data: { user: null }, error: { status: 503 } })
      .mockResolvedValueOnce({ data: { user: null }, error: { status: 429 } })
      .mockResolvedValueOnce({ data: { user: null }, error: { status: 401 } });
    const unavailable = await updateSupabaseSession(new NextRequest("https://brintellio.example/app"));
    const limited = await updateSupabaseSession(new NextRequest("https://brintellio.example/app"));
    const expired = await updateSupabaseSession(new NextRequest("https://brintellio.example/app"));
    expect(new URL(unavailable.headers.get("location") as string).searchParams.get("notice")).toBe("auth-unavailable");
    expect(new URL(limited.headers.get("location") as string).searchParams.get("notice")).toBe("auth-unavailable");
    expect(new URL(expired.headers.get("location") as string).searchParams.get("notice")).toBeNull();
  });

  it("overwrites the internal return header for authenticated protected routes", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://supabase.example.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
    supabase.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    supabase.createServerClient.mockReturnValue({ auth: { getUser: supabase.getUser } });
    const request = new NextRequest("https://brintellio.example/app/library?type=document&page=2", { headers: { "x-brintellio-return-path": "//attacker.example" } });
    const response = await updateSupabaseSession(request);
    expect(response.headers.get("x-middleware-request-x-brintellio-return-path")).toBe("/app/library?type=document&page=2");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
