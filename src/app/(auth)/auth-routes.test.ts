import { afterEach, describe, expect, it, vi } from "vitest";
import { hasSignedInUser, redirectSignedInUser } from "./auth-routes";
import LoginPage from "./login/page";
import ForgotPasswordPage from "./forgot-password/page";

const auth = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: auth.createSupabaseServerClient }));
vi.mock("@/components/auth/auth-form", () => ({ AuthForm: () => null }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("redirect"), { digest: path });
  },
}));

afterEach(() => vi.clearAllMocks());

describe("authenticated auth-page redirects", () => {
  it("returns signed-in users to a safe requested destination", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } });

    await expect(redirectSignedInUser("/app/library?type=document&page=2")).rejects.toMatchObject({ digest: "/app/library?type=document&page=2" });
  });

  it("uses the default destination when the requested path is unsafe", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } });

    await expect(redirectSignedInUser("//attacker.example/collect")).rejects.toMatchObject({ digest: "/app" });
  });

  it("does not redirect when session verification reports an error", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: new Error("invalid session") }) } });
    await expect(redirectSignedInUser("/app/library")).resolves.toBeUndefined();
  });

  it("handles an unavailable client without exposing its error", async () => {
    auth.createSupabaseServerClient.mockRejectedValue(new Error("private provider details"));
    await expect(redirectSignedInUser("/app/library")).resolves.toBeUndefined();
    await expect(hasSignedInUser()).resolves.toBe(false);
  });

  it("keeps failed-link recovery notices reachable even with an old session", async () => {
    auth.createSupabaseServerClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) } });
    await expect(LoginPage({ searchParams: Promise.resolve({ notice: "verification-failed", next: "/app/library" }) })).resolves.toBeDefined();
    await expect(LoginPage({ searchParams: Promise.resolve({ notice: "account-deletion-requested" }) })).resolves.toBeDefined();
    await expect(ForgotPasswordPage({ searchParams: Promise.resolve({ notice: "reset-link-expired", next: "/app/library" }) })).resolves.toBeDefined();
    await expect(ForgotPasswordPage({ searchParams: Promise.resolve({ notice: "auth-unavailable", next: "/app/library" }) })).resolves.toBeDefined();
    expect(auth.createSupabaseServerClient).not.toHaveBeenCalled();
  });
});
