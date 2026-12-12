import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestPasswordReset, resendVerification, signIn, signOut, signUp, updateAccountPassword, updateAccountProfile, updatePassword } from "./actions";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  redirect: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  signUp: vi.fn(),
  resend: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  getAuthCallbackUrl: (next: string) => `https://brintellio.example/auth/callback?next=${encodeURIComponent(next)}`,
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

function mockSupabase() {
  mocks.createSupabaseServerClient.mockResolvedValue({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.signOut,
      signUp: mocks.signUp,
      resend: mocks.resend,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
      getUser: mocks.getUser,
      updateUser: mocks.updateUser,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Supabase authentication actions", () => {
  it("uses Supabase password sign-in and validates the return destination", async () => {
    mockSupabase();
    mocks.signInWithPassword.mockResolvedValue({ error: null });

    await signIn({ email: "person@example.test", password: "valid-password" }, "//attacker.example");

    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: "person@example.test", password: "valid-password" });
    expect(mocks.redirect).toHaveBeenCalledWith("/app");
  });

  it("uses a generic sign-in error for unconfirmed and unknown accounts", async () => {
    mockSupabase();
    mocks.signInWithPassword.mockResolvedValueOnce({ error: { code: "email_not_confirmed" } }).mockResolvedValueOnce({ error: { code: "invalid_credentials" } });

    const unconfirmed = await signIn({ email: "person@example.test", password: "valid-password" });
    const unknown = await signIn({ email: "nobody@example.test", password: "valid-password" });

    expect(unconfirmed.error).toBe(unknown.error);
    expect(unconfirmed.error).not.toMatch(/verify|confirm/i);
  });

  it("revokes the current Supabase session before redirecting after sign-out", async () => {
    mockSupabase();
    mocks.signOut.mockResolvedValue({ error: null });

    await signOut();

    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledWith("/login?notice=signed-out");
  });

  it("keeps the session visible when Supabase cannot sign out", async () => {
    mockSupabase();
    mocks.signOut.mockResolvedValue({ error: new Error("network failure") });

    const result = await signOut();

    expect(result.error).toMatch(/could not be signed out/);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("registers through Supabase and sends verification to the auth callback", async () => {
    mockSupabase();
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: null });

    const result = await signUp({ name: "Avery Example", email: "avery@example.test", password: "a-safe-passphrase" }, "/app?tab=library");

    expect(mocks.signUp).toHaveBeenCalledWith({
      email: "avery@example.test",
      password: "a-safe-passphrase",
      options: {
        emailRedirectTo: "https://brintellio.example/auth/callback?next=%2Fapp%3Ftab%3Dlibrary",
        data: { full_name: "Avery Example" },
      },
    });
    expect(result.success).toMatch(/verification link will arrive/);
  });

  it("requests recovery without exposing whether the address has an account", async () => {
    mockSupabase();
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });

    const result = await requestPasswordReset({ email: "person@example.test" });

    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("person@example.test", {
      redirectTo: "https://brintellio.example/auth/callback?next=%2Freset-password",
    });
    expect(result.success).toMatch(/If an account matches this address/);
  });

  it("resends email verification and requires an authenticated recovery session to change passwords", async () => {
    mockSupabase();
    mocks.resend.mockResolvedValue({ error: null });
    expect((await resendVerification({ email: "person@example.test" })).success).toMatch(/pending account/);
    expect(mocks.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "person@example.test",
      options: { emailRedirectTo: "https://brintellio.example/auth/callback?next=%2Fapp" },
    });

    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await updatePassword({ password: "new-safe-password" })).error).toMatch(/invalid or expired/);
    expect(mocks.updateUser).not.toHaveBeenCalled();

    mocks.getUser.mockResolvedValue({ data: { user: { id: "auth-user" } }, error: null });
    mocks.updateUser.mockResolvedValue({ error: null });
    expect((await updatePassword({ password: "new-safe-password" })).success).toMatch(/password has been updated/);
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: "new-safe-password" });
  });

  it("updates profile metadata and password only for the authenticated account", async () => {
    mockSupabase();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "auth-user" } }, error: null });
    mocks.updateUser.mockResolvedValue({ error: null });

    expect((await updateAccountProfile({ fullName: "  Avery Example  " })).success).toMatch(/profile was updated/);
    expect(mocks.updateUser).toHaveBeenCalledWith({ data: { full_name: "Avery Example" } });
    expect((await updateAccountProfile({ fullName: " " })).error).toMatch(/name between 2 and 100/);
    expect((await updateAccountPassword({ password: "short" })).error).toMatch(/password between 8 and 128/);
    expect((await updateAccountPassword({ password: "a-safe-password" })).success).toMatch(/password was changed/);
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: "a-safe-password" });
  });

  it("does not update profile or password without an authenticated user", async () => {
    mockSupabase();
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });

    expect((await updateAccountProfile({ fullName: "Avery Example" })).error).toMatch(/Sign in again/);
    expect((await updateAccountPassword({ password: "a-safe-password" })).error).toMatch(/Sign in again/);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("fails closed when Supabase is not configured", async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(null);
    const result = await requestPasswordReset({ email: "person@example.test" });
    expect(result.error).toMatch(/not configured/);
  });
});
