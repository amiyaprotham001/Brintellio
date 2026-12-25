import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { SettingsWorkspace } from "./settings-workspace";

const mocks = vi.hoisted(() => ({ setTheme: vi.fn(), updateAccountProfile: vi.fn(), updateAccountPassword: vi.fn(), signOut: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "system", setTheme: mocks.setTheme }) }));
vi.mock("@/app/(auth)/actions", () => ({ updateAccountProfile: mocks.updateAccountProfile, updateAccountPassword: mocks.updateAccountPassword, signOut: mocks.signOut }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.updateAccountProfile.mockResolvedValue({ success: "Your profile was updated." });
  mocks.updateAccountPassword.mockResolvedValue({ success: "Your password was changed." });
  mocks.signOut.mockResolvedValue({});
  vi.stubGlobal("fetch", logicalApiPathFetch(vi.fn<typeof fetch>(async () => new Response("{}", { status: 503 }))));
});

const profile = { email: "person@example.test", emailVerified: true, fullName: "Avery Example" };

describe("Settings workspace", () => {
  it("validates and saves profile data through the authenticated account action", async () => {
    const user = userEvent.setup();
    render(<SettingsWorkspace initialProfile={profile} />);
    expect(screen.getByRole("link", { name: "Profile" }).getAttribute("href")).toBe("#settings-profile");
    expect((screen.getByRole("button", { name: "Save profile" }) as HTMLButtonElement).disabled).toBe(true);

    await user.clear(screen.getByRole("textbox", { name: "Full name" }));
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(screen.getByRole("alert").textContent).toContain("Enter at least 2 characters.");
    expect(screen.getByRole("textbox", { name: "Full name" }).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Full name" }).getAttribute("aria-describedby")?.split(" ")).toContain(screen.getByRole("alert").id);
    expect(mocks.updateAccountProfile).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Full name" }), "Jordan Sample");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect((await screen.findByRole("status")).textContent).toContain("Your profile was updated.");
    expect(mocks.updateAccountProfile).toHaveBeenCalledWith({ fullName: "Jordan Sample" });
    expect((screen.getByRole("button", { name: "Save profile" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("person@example.test")).toBeDefined();
    expect(screen.getByText("Verified")).toBeDefined();
  });

  it("applies appearance locally and clearly labels unsupported settings", async () => {
    const user = userEvent.setup();
    render(<SettingsWorkspace initialProfile={profile} />);

    expect((screen.getByRole("button", { name: "System" }) as HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(mocks.setTheme).toHaveBeenCalledWith("dark");
    expect((await screen.findByRole("status")).textContent).toContain("Persistence depends on browser storage");
    expect(screen.getByRole("region", { name: "Appearance" }).textContent).toContain("not synced to your account");
    for (const title of ["Language and region", "Notifications", "Connected AI providers", "Data export"]) {
      expect(screen.getByRole("region", { name: title }).textContent).toContain("Not connected");
    }
    expect(screen.getByRole("region", { name: "Usage and subscription" }).textContent).toContain("Billing state is unavailable");
    expect(screen.getByRole("region", { name: "Privacy" }).textContent).toContain("queues cleanup");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByRole("button", { name: "Delete account" })).toBeDefined();
  });

  it("loads actual read-only billing state without offering unapproved checkout", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({
      planId: "internal-plan-ref",
      status: "active",
      currentPeriodEnd: "2026-12-31T00:00:00Z",
      cancelAtPeriodEnd: false,
      byokEligible: false,
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsWorkspace initialProfile={profile} />);

    const billing = screen.getByRole("region", { name: "Usage and subscription" });
    expect(await within(billing).findByText("internal-plan-ref")).toBeDefined();
    expect(within(billing).getByText("active")).toBeDefined();
    expect(within(billing).getByRole("button", { name: "Manage subscription" })).toBeDefined();
    expect(within(billing).queryByRole("button", { name: /checkout|subscribe/i })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/backend/v1/billing/state", expect.objectContaining({ cache: "no-store" }));
  });

  it("shows checkout only for plans returned by the authenticated billing service", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => String(input).endsWith("/billing/plans")
      ? Response.json({ plans: [{ planId: "pro" }] })
      : Response.json({ planId: "free", status: "free", currentPeriodEnd: null, cancelAtPeriodEnd: false, byokEligible: false }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsWorkspace initialProfile={profile} />);

    const billing = screen.getByRole("region", { name: "Usage and subscription" });
    expect(await within(billing).findByRole("button", { name: "Choose pro" })).toBeDefined();
    expect(fetchMock).toHaveBeenCalledWith("/api/backend/v1/billing/plans", expect.objectContaining({ cache: "no-store" }));
  });

  it("submits checkout to the billing BFF route with the selected server-approved plan", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === "/api/backend/v1/billing/plans") return Response.json({ plans: [{ planId: "pro" }] });
      if (String(input) === "/api/backend/v1/billing/state") {
        return Response.json({ planId: "free", status: "free", currentPeriodEnd: null, cancelAtPeriodEnd: false, byokEligible: false });
      }
      return new Response(null, { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsWorkspace initialProfile={profile} />);

    const billing = screen.getByRole("region", { name: "Usage and subscription" });
    await user.click(await within(billing).findByRole("button", { name: "Choose pro" }));

    expect(fetchMock).toHaveBeenCalledWith("/api/backend/v1/billing/checkout", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ planId: "pro" }),
    }));
    expect((await within(billing).findByRole("alert")).textContent).toContain("could not be started");
  });

  it("opens the customer portal through the authenticated billing BFF route", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({
      planId: "pro",
      status: "active",
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      byokEligible: true,
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SettingsWorkspace initialProfile={profile} />);

    const billing = screen.getByRole("region", { name: "Usage and subscription" });
    await user.click(await within(billing).findByRole("button", { name: "Manage subscription" }));

    expect(fetchMock).toHaveBeenCalledWith("/api/backend/v1/billing/portal", expect.objectContaining({ method: "POST" }));
    expect((await within(billing).findByRole("alert")).textContent).toContain("customer portal is unavailable");
  });

  it("requires exact confirmation, queues deletion, and signs out", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
    render(<SettingsWorkspace initialProfile={profile} />);

    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(screen.getByRole("dialog").textContent).toContain("Delete your account permanently?");
    const confirm = screen.getByRole("button", { name: "Permanently delete account" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await user.type(screen.getByRole("textbox", { name: "Deletion confirmation" }), "DELETE MY ACCOUNT");
    expect(confirm.disabled).toBe(false);
    await user.click(confirm);

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/account/deletion", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ confirmation: "DELETE MY ACCOUNT" }),
    }));
    expect(mocks.signOut).toHaveBeenCalledWith("account-deletion-requested");
    expect((await screen.findByRole("status")).textContent).toContain("deletion request is queued");
  });

  it("does not sign out when deletion request could not be queued", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", logicalApiPathFetch(vi.fn().mockResolvedValue({ ok: false })));
    render(<SettingsWorkspace initialProfile={profile} />);
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    await user.type(screen.getByRole("textbox", { name: "Deletion confirmation" }), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Permanently delete account" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("account has not been deleted");
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("validates and requires confirmation before updating a password", async () => {
    const user = userEvent.setup();
    render(<SettingsWorkspace initialProfile={profile} />);
    const password = screen.getByLabelText("New password");
    const confirmation = screen.getByLabelText("Confirm new password");

    await user.type(password, "short");
    await user.type(confirmation, "short");
    await user.click(screen.getByRole("button", { name: "Review password change" }));
    expect(screen.getByRole("alert").textContent).toContain("between 8 and 128 characters");
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(password.getAttribute("aria-describedby")?.split(" ")).toContain(screen.getByRole("alert").id);
    await user.clear(password);
    await user.clear(confirmation);

    await user.type(password, "a-safe-password");
    await user.type(confirmation, "a-different-password");
    await user.click(screen.getByRole("button", { name: "Review password change" }));
    expect(screen.getByRole("alert").textContent).toContain("does not match");
    expect(mocks.updateAccountPassword).not.toHaveBeenCalled();

    await user.clear(confirmation);
    await user.type(confirmation, "a-safe-password");
    await user.click(screen.getByRole("button", { name: "Review password change" }));
    expect(screen.getByRole("dialog").textContent).toContain("Change your password?");
    expect(mocks.updateAccountPassword).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm password change" }));

    expect((await screen.findByRole("status")).textContent).toContain("Your password was changed.");
    expect(mocks.updateAccountPassword).toHaveBeenCalledWith({ password: "a-safe-password" });
    expect((password as HTMLInputElement).value).toBe("");
  });

  it("does not expose account fields when the current profile cannot be loaded", () => {
    render(<SettingsWorkspace initialProfile={null} />);
    expect(screen.getByText(/authenticated profile could not be loaded/)).toBeDefined();
    expect(screen.queryByText("person@example.test")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Full name" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Review password change" })).toBeNull();
    expect(screen.getByText(/Password changes are unavailable/)).toBeDefined();
  });

  it("retains a profile draft on failure and only marks a confirmed update as saved", async () => {
    const user = userEvent.setup();
    mocks.updateAccountProfile.mockResolvedValueOnce({ error: "Sign in again before updating your profile." }).mockResolvedValueOnce({});
    render(<SettingsWorkspace initialProfile={profile} />);
    const name = screen.getByRole("textbox", { name: "Full name" }) as HTMLInputElement;
    await user.clear(name);
    await user.type(name, "  Jordan Sample  ");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(screen.getByRole("alert").textContent).toContain("Sign in again");
    expect(name.value).toBe("  Jordan Sample  ");
    expect(name.getAttribute("aria-invalid")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    expect(screen.getByRole("alert").textContent).toContain("did not confirm");
    expect((screen.getByRole("button", { name: "Save profile" }) as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.updateAccountProfile).toHaveBeenLastCalledWith({ fullName: "Jordan Sample" });
  });

  it("prevents duplicate password updates and clears secrets after an error", async () => {
    const user = userEvent.setup();
    let resolve!: (value: { error: string }) => void;
    mocks.updateAccountPassword.mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<SettingsWorkspace initialProfile={profile} />);
    const password = screen.getByLabelText("New password") as HTMLInputElement;
    const confirmation = screen.getByLabelText("Confirm new password") as HTMLInputElement;
    await user.type(password, "a-safe-password");
    await user.type(confirmation, "a-safe-password");
    await user.click(screen.getByRole("button", { name: "Review password change" }));
    await user.click(screen.getByRole("button", { name: "Confirm password change" }));
    expect((screen.getByRole("button", { name: "Updating password..." }) as HTMLButtonElement).disabled).toBe(true);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(mocks.updateAccountPassword).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ error: "Sign in again before changing your password." }));
    expect(screen.getByRole("alert").textContent).toContain("Sign in again");
    expect(password.value).toBe("");
    expect(confirmation.value).toBe("");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("clears password fields when confirmation is cancelled", async () => {
    const user = userEvent.setup();
    render(<SettingsWorkspace initialProfile={profile} />);
    const password = screen.getByLabelText("New password") as HTMLInputElement;
    const confirmation = screen.getByLabelText("Confirm new password") as HTMLInputElement;
    await user.type(password, "a-safe-password");
    await user.type(confirmation, "a-safe-password");
    await user.click(screen.getByRole("button", { name: "Review password change" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(password.value).toBe("");
    expect(confirmation.value).toBe("");
    expect(mocks.updateAccountPassword).not.toHaveBeenCalled();
  });
});
