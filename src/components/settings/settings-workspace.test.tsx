import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsWorkspace } from "./settings-workspace";

const mocks = vi.hoisted(() => ({ setTheme: vi.fn(), updateAccountProfile: vi.fn(), updateAccountPassword: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "system", setTheme: mocks.setTheme }) }));
vi.mock("@/app/(auth)/actions", () => ({ updateAccountProfile: mocks.updateAccountProfile, updateAccountPassword: mocks.updateAccountPassword }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.updateAccountProfile.mockResolvedValue({ success: "Your profile was updated." });
  mocks.updateAccountPassword.mockResolvedValue({ success: "Your password was changed." });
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
    expect((await screen.findByRole("status")).textContent).toContain("saved in this browser");
    expect(screen.getByRole("region", { name: "Appearance" }).textContent).toContain("not synced to your account");
    for (const title of ["Language and region", "Notifications", "Privacy", "Connected AI providers", "Usage and subscription", "Data export and deletion"]) {
      expect(screen.getByRole("region", { name: title }).textContent).toContain("Not connected");
    }
    expect(screen.getByText(/credentials and secrets are never displayed/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /delete account/i })).toBeNull();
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
  });
});
