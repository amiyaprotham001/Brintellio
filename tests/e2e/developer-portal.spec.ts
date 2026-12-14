import { expect, test } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

for (const width of [375, 1440]) {
  test(`developer status and navigation at ${width}px`, async ({ page }) => {
    await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.goto("/app/developer");

    await expect(page.getByRole("heading", { name: "Public API not available" })).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("link", { name: /SDKs.*Not published/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/developer\/docs#sdks$/);
    await expect(page.getByRole("heading", { name: "SDKs" })).toBeVisible();
    await expect(page.getByText(/No public Brintellio SDKs/)).toBeVisible();

    for (const [name, title] of [["API keys", "API key management"], ["Usage", "Usage dashboard"], ["Webhooks", "Webhooks"]] as const) {
      const navigation = page.getByRole("navigation", { name: "Developer portal" });
      await navigation.getByRole("link", { name: new RegExp(`^${name} Planned$`) }).click();
      await expect(navigation.getByRole("link", { name: new RegExp(`^${name} Planned$`) })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("region", { name: `${title} availability` })).toContainText("Planned · unavailable");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    }
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });
}
