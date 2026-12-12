import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthForm } from "./auth-form";

const authActions = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  resendVerification: vi.fn(),
  requestPasswordReset: vi.fn(),
  updatePassword: vi.fn(),
}));

vi.mock("@/app/(auth)/actions", () => authActions);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("authentication forms", () => {
  it("validates registration, toggles password visibility, and confirms signup feedback", async () => {
    const user = userEvent.setup();
    authActions.signUp.mockResolvedValue({ success: "If registration is available for this address, a verification link will arrive by email." });
    render(<AuthForm kind="register" />);

    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Enter at least 2 characters.")).toBeDefined();
    expect(screen.getByRole("textbox", { name: "Email address" }).getAttribute("aria-invalid")).toBe("true");

    const password = screen.getByLabelText("Password");
    expect(password.getAttribute("type")).toBe("password");
    await user.click(screen.getAllByRole("button", { name: "Show password" })[0]);
    expect(password.getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" }).getAttribute("aria-pressed")).toBe("true");

    await user.type(screen.getByRole("textbox", { name: "Your name" }), "Avery Example");
    await user.type(screen.getByRole("textbox", { name: "Email address" }), "avery@example.test");
    await user.type(password, "a-safe-example-passphrase");
    await user.type(screen.getByLabelText("Confirm password"), "a-safe-example-passphrase");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("status")).toBeDefined();
    expect(authActions.signUp).toHaveBeenCalledWith({ name: "Avery Example", email: "avery@example.test", password: "a-safe-example-passphrase" }, "/app");
    expect(screen.getByRole("link", { name: "Go to email verification" }).getAttribute("href")).toBe("/verify-email");
  });

  it("shows provider failures inline without claiming successful sign-in", async () => {
    const user = userEvent.setup();
    authActions.signIn.mockResolvedValue({ error: "Email or password is incorrect. Check your details and try again." });
    render(<AuthForm kind="login" nextPath="/app?tab=library" />);

    await user.type(screen.getByRole("textbox", { name: "Email address" }), "avery@example.test");
    await user.type(screen.getByLabelText("Password"), "incorrect-passphrase");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.queryByRole("status")).toBeNull();
    expect(authActions.signIn).toHaveBeenCalledWith({ email: "avery@example.test", password: "incorrect-passphrase" }, "/app?tab=library");
    await user.type(screen.getByRole("textbox", { name: "Email address" }), "x");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("normalizes email with the shared auth schema before submitting", async () => {
    const user = userEvent.setup();
    authActions.signIn.mockResolvedValue({ error: "Email or password is incorrect. Check your details and try again." });
    render(<AuthForm kind="login" />);

    await user.type(screen.getByRole("textbox", { name: "Email address" }), " Avery@Example.Test ");
    await user.type(screen.getByLabelText("Password"), "incorrect-passphrase");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("alert");
    expect(authActions.signIn).toHaveBeenCalledWith({ email: "avery@example.test", password: "incorrect-passphrase" }, "/app");
  });

  it("clears stale reset success feedback when credentials are edited", async () => {
    const user = userEvent.setup();
    authActions.updatePassword.mockResolvedValue({ success: "Your password has been updated. Continue to your workspace or sign out from your account menu." });
    render(<AuthForm kind="reset" />);

    const password = screen.getByLabelText("New password");
    await user.type(password, "a-safe-password");
    await user.type(screen.getByLabelText("Confirm password"), "a-safe-password");
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect((await screen.findByRole("link", { name: "Continue to workspace" })).getAttribute("href")).toBe("/app");
    expect((password as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Confirm password") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("button", { name: "Update password" }) as HTMLButtonElement).disabled).toBe(true);

    await user.type(password, "x");
    expect(screen.queryByRole("link", { name: "Continue to workspace" })).toBeNull();
    expect((screen.getByRole("button", { name: "Update password" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("reports recovery confirmation after the provider accepts a reset request", async () => {
    const user = userEvent.setup();
    authActions.requestPasswordReset.mockResolvedValue({ success: "If an account matches this address, a password reset link will arrive shortly. Check your inbox and spam folder." });
    render(<AuthForm kind="forgot" />);

    await user.type(screen.getByRole("textbox", { name: "Email address" }), "avery@example.test");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByRole("status")).toBeDefined();
    expect(authActions.requestPasswordReset).toHaveBeenCalledWith({ email: "avery@example.test" });
  });
});
