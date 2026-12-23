import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestPasswordReset, resendVerification, signIn, signOut, signUp, updateAccountPassword, updateAccountProfile, updatePassword } from "./actions";

const mocks = vi.hoisted(() => ({
  isPublicRegistrationOpen: vi.fn(),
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
vi.mock("@/lib/auth/registration-readiness", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth/registration-readiness")>(),
  isPublicRegistrationOpen: mocks.isPublicRegistrationOpen,
}));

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
  mocks.isPublicRegistrationOpen.mockReturnValue(false);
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

  it("distinguishes service failures without exposing provider details", async () => {
    mockSupabase();
    mocks.signInWithPassword.mockResolvedValue({ error: { code: "unexpected_failure", message: "private provider details" } });
    const result = await signIn({ email: "person@example.test", password: "valid-password" });
    expect(result.error).toMatch(/could not be completed/i);
    expect(result.error).not.toContain("private provider details");
  });

  it("revokes the current Supabase session before redirecting after sign-out", async () => {
    mockSupabase();
    mocks.signOut.mockResolvedValue({ error: null });

    await signOut();

    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledWith("/login?notice=signed-out");
  });

  it("shows the queued deletion state after signing out", async () => {
    mockSupabase();
    mocks.signOut.mockResolvedValue({ error: null });

    await signOut("account-deletion-requested");

    expect(mocks.redirect).toHaveBeenCalledWith("/login?notice=account-deletion-requested");
  });

  it("keeps the session visible when Supabase cannot sign out", async () => {
    mockSupabase();
    mocks.signOut.mockResolvedValue({ error: new Error("network failure") });

    const result = await signOut();

    expect(result.error).toMatch(/could not be signed out/);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("rejects direct signup before contacting the provider while registration is closed", async () => {
    mockSupabase();
    const result = await signUp({ name: "Avery Example", email: "avery@example.test", password: "a-safe-passphrase" });
    expect(result.error).toMatch(/public registration is closed/i);
    expect(mocks.createSupabaseServerClient).not.toHaveBeenCalled();
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("registers through Supabase and sends verification to the auth callback", async () => {
    mocks.isPublicRegistrationOpen.mockReturnValue(true);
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
    expect(result.success).toMatch(/verification link may be sent/);
  });

  it.each(["email_exists", "user_already_exists"])("does not reveal duplicate-account error %s", async (code) => {
    mocks.isPublicRegistrationOpen.mockReturnValue(true);
    mockSupabase();
    mocks.signUp.mockResolvedValueOnce({ data: { session: null }, error: null }).mockResolvedValueOnce({ data: { session: null }, error: { code } });
    const values = { name: "Avery Example", email: "avery@example.test", password: "a-safe-passphrase" };
    const pending = await signUp(values);
    const duplicate = await signUp(values);
    expect(duplicate).toEqual(pending);
  });

  it("reports rejected provider password requirements without raw details", async () => {
    mocks.isPublicRegistrationOpen.mockReturnValue(true);
    mockSupabase();
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: { code: "weak_password", message: "private provider detail" } });
    const result = await signUp({ name: "Avery Example", email: "avery@example.test", password: "a-safe-passphrase" });
    expect(result.error).toMatch(/did not accept this password/);
    expect(result.error).not.toContain("private provider detail");
  });

  it("requests recovery without exposing whether the address has an account", async () => {
    mockSupabase();
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });

    const result = await requestPasswordReset({ email: "person@example.test" });

    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("person@example.test", {
      redirectTo: "https://brintellio.example/auth/callback?next=%2Freset-password",
    });
    expect(result.success).toMatch(/If an eligible account exists/);
  });

  it("retains a safe requested destination in recovery and verification links", async () => {
    mockSupabase();
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    mocks.resend.mockResolvedValue({ error: null });
    const next = "/app/library?type=document&page=2";
    await requestPasswordReset({ email: "person@example.test" }, next);
    await resendVerification({ email: "person@example.test" }, next);
    const recovery = `/reset-password?next=${encodeURIComponent(next)}`;
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("person@example.test", { redirectTo: `https://brintellio.example/auth/callback?next=${encodeURIComponent(recovery)}` });
    expect(mocks.resend).toHaveBeenCalledWith({ type: "signup", email: "person@example.test", options: { emailRedirectTo: `https://brintellio.example/auth/callback?next=${encodeURIComponent(next)}` } });
    await resendVerification({ email: "person@example.test" }, "//attacker.example");
    expect(mocks.resend).toHaveBeenLastCalledWith({ type: "signup", email: "person@example.test", options: { emailRedirectTo: "https://brintellio.example/auth/callback?next=%2Fapp" } });
  });

  it("resends verification and requires an authenticated session to change passwords", async () => {
    mockSupabase();
    mocks.resend.mockResolvedValue({ error: null });
    expect((await resendVerification({ email: "person@example.test" })).success).toMatch(/pending account/);
    expect(mocks.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "person@example.test",
      options: { emailRedirectTo: "https://brintellio.example/auth/callback?next=%2Fapp" },
    });

    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await updatePassword({ password: "new-safe-password" })).error).toMatch(/session is unavailable/);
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
