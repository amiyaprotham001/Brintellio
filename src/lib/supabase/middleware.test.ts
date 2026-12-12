import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { updateSupabaseSession } from "./middleware";

const supabase = vi.hoisted(() => ({ createServerClient: vi.fn(), getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: supabase.createServerClient }));

const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
  if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
});

describe("Supabase route middleware", () => {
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
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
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
});
