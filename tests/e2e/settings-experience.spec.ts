import { expect, test } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

for (const width of [375, 1440]) {
  test(`settings navigation, validation and local theme at ${width}px`, async ({ page }) => {
    await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app/settings");
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(main.getByRole("region", { name: "Usage and subscription" })).toContainText("Billing state is unavailable");
    const navigation = main.getByRole("navigation", { name: "Settings sections" });
    const profileLink = navigation.getByRole("link", { name: "Profile" });
    await profileLink.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#settings-profile$/);

    const name = main.getByRole("textbox", { name: "Full name" });
    await name.fill("A");
    await main.getByRole("button", { name: "Save profile" }).click();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(main.getByRole("alert")).toContainText("at least 2 characters");

    await main.getByLabel("New password", { exact: true }).fill("long-enough-password");
    await main.getByLabel("Confirm new password").fill("different-password");
    await main.getByRole("button", { name: "Review password change" }).click();
    await expect(main.getByRole("alert").last()).toContainText("does not match");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await main.getByLabel("Confirm new password").fill("long-enough-password");
    await main.getByRole("button", { name: "Review password change" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(main.getByLabel("New password", { exact: true })).toBeFocused();

    const dark = main.getByRole("button", { name: "Dark", exact: true });
    await dark.focus();
    await page.keyboard.press("Enter");
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(main.getByRole("region", { name: "Appearance" })).toContainText("not synced to your account");
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");
    await page.reload();
    await expect(main.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveClass(/dark/);

    const other = main.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Other settings" });
    await other.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#settings-other-settings$/);
    await expect(main.getByRole("region", { name: "Data export" })).toContainText("not available");
    await expect(main.getByRole("switch")).toHaveCount(0);
    await expect(main.getByRole("button", { name: "Delete account" })).toBeVisible();
    await main.getByRole("button", { name: "Delete account" }).click();
    await expect(page.getByRole("dialog")).toContainText("Delete your account permanently?");
    await expect(page.getByRole("button", { name: "Permanently delete account" })).toBeDisabled();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });
}
