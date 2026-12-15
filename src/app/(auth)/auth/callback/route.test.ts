import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

const auth = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: auth.createSupabaseServerClient }));

afterEach(() => vi.clearAllMocks());

describe("Supabase auth callback", () => {
  it.each(["/app/settings?tab=security", "/app/workspace/projects/project%2F1?workspaceId=space%252F1"])("returns to %s after a mocked code exchange", async (destination) => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { exchangeCodeForSession: auth.exchangeCodeForSession } });
    const response = await GET(new NextRequest(`https://brintellio.example/auth/callback?code=synthetic-code&next=${encodeURIComponent(destination)}`));
    expect(response.headers.get("location")).toBe(`https://brintellio.example${destination}`);
    expect(response.headers.get("location")).not.toContain("synthetic-code");
  });

  it("exchanges a real authorization code and returns only to a same-origin path", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { exchangeCodeForSession: auth.exchangeCodeForSession, verifyOtp: auth.verifyOtp } });

    const response = await GET(new NextRequest("https://brintellio.example/auth/callback?code=pkce-code&next=%2F%2Fevil.example"));

    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("pkce-code");
    expect(response.headers.get("location")).toBe("https://brintellio.example/app");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("verifies supported email OTP links and sends expired recovery links back to recovery", async () => {
    auth.verifyOtp.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error("expired") });
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { exchangeCodeForSession: auth.exchangeCodeForSession, verifyOtp: auth.verifyOtp } });

    const verified = await GET(new NextRequest("https://brintellio.example/auth/callback?token_hash=signup-token&type=signup&next=%2Fapp"));
    const expired = await GET(new NextRequest("https://brintellio.example/auth/callback?token_hash=expired-token&type=recovery&next=%2Freset-password"));

    expect(auth.verifyOtp).toHaveBeenNthCalledWith(1, { token_hash: "signup-token", type: "signup" });
    expect(verified.headers.get("location")).toBe("https://brintellio.example/app");
    expect(expired.headers.get("location")).toBe("https://brintellio.example/forgot-password?notice=reset-link-expired");
  });

  it("preserves a safe recovery destination when a link expires", async () => {
    auth.verifyOtp.mockResolvedValue({ error: new Error("expired") });
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { exchangeCodeForSession: auth.exchangeCodeForSession, verifyOtp: auth.verifyOtp } });
    const requested = "/app/library?type=document&page=2";
    const reset = `/reset-password?next=${encodeURIComponent(requested)}`;
    const response = await GET(new NextRequest(`https://brintellio.example/auth/callback?token_hash=expired&type=recovery&next=${encodeURIComponent(reset)}`));
    const location = new URL(response.headers.get("location") as string);
    expect(location.pathname).toBe("/forgot-password");
    expect(location.searchParams.get("notice")).toBe("reset-link-expired");
    expect(location.searchParams.get("next")).toBe(requested);
  });

  it("retains the safe requested path when auth configuration is unavailable", async () => {
    auth.createSupabaseServerClient.mockResolvedValue(null);
    const next = "/app/library?type=document&page=2";
    const response = await GET(new NextRequest(`https://brintellio.example/auth/callback?next=${encodeURIComponent(next)}`));
    const location = new URL(response.headers.get("location") as string);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("notice")).toBe("auth-unavailable");
    expect(location.searchParams.get("next")).toBe(next);
  });

  it("sends an unavailable recovery callback to recovery with the original destination", async () => {
    auth.createSupabaseServerClient.mockResolvedValue(null);
    const next = "/app/library?type=document&page=2";
    const reset = `/reset-password?next=${encodeURIComponent(next)}`;
    const response = await GET(new NextRequest(`https://brintellio.example/auth/callback?next=${encodeURIComponent(reset)}`));
    const location = new URL(response.headers.get("location") as string);
    expect(location.pathname).toBe("/forgot-password");
    expect(location.searchParams.get("notice")).toBe("auth-unavailable");
    expect(location.searchParams.get("next")).toBe(next);
  });

  it("handles provider failures without treating them as expired links or leaking details", async () => {
    auth.createSupabaseServerClient.mockRejectedValueOnce(new Error("private provider details"));
    const failedClient = await GET(new NextRequest("https://brintellio.example/auth/callback?next=%2Fapp%2Flibrary"));
    expect(new URL(failedClient.headers.get("location") as string).searchParams.get("notice")).toBe("auth-unavailable");
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { exchangeCodeForSession: auth.exchangeCodeForSession } });
    auth.exchangeCodeForSession.mockResolvedValue({ error: { status: 503, message: "private provider details" } });
    const failedExchange = await GET(new NextRequest("https://brintellio.example/auth/callback?code=example&next=%2Freset-password"));
    expect(failedExchange.headers.get("location")).toBe("https://brintellio.example/forgot-password?notice=auth-unavailable");
    expect(failedExchange.headers.get("location")).not.toContain("private provider details");
  });

  it("treats rate limits as unavailable for both code and recovery OTP callbacks", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { exchangeCodeForSession: auth.exchangeCodeForSession, verifyOtp: auth.verifyOtp } });
    auth.exchangeCodeForSession.mockResolvedValue({ error: { status: 429 } });
    auth.verifyOtp.mockResolvedValue({ error: { status: 429 } });
    const code = await GET(new NextRequest("https://brintellio.example/auth/callback?code=example&next=%2Fapp"));
    const otp = await GET(new NextRequest("https://brintellio.example/auth/callback?token_hash=example&type=recovery&next=%2Freset-password"));
    expect(new URL(code.headers.get("location") as string).searchParams.get("notice")).toBe("auth-unavailable");
    expect(new URL(otp.headers.get("location") as string).searchParams.get("notice")).toBe("auth-unavailable");
  });
});
