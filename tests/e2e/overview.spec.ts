import { expect, test } from "@playwright/test";

test("redirects unauthenticated visitors away from the protected overview", async ({ page }) => {
  await page.goto("/app");

  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to your space." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
});
