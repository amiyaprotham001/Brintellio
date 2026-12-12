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
});
