import { expect, test } from "@playwright/test";

test("redirects unauthenticated visitors away from the protected overview", async ({ page }) => {
  await page.goto("/app");

  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to your space." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
});

test("signs in with synthetic credentials, navigates a protected route, then signs out", async ({ page }) => {
  await page.goto("/login?next=%2Fapp%2Fresearch");
  await page.getByRole("textbox", { name: "Email address" }).fill("responsive@example.test");
  await page.getByRole("textbox", { name: "Password" }).fill("p34-synthetic-only-password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/app\/research$/);
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();

  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("button", { name: "Expand Library navigation" }).click();
  await navigation.getByRole("link", { name: "Documents" }).click();
  await expect(page).toHaveURL(/\/app\/documents$/);
  await expect(page.getByRole("main")).toBeVisible();

  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByText("responsive@example.test")).toBeVisible();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login\?notice=signed-out/);

  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toHaveCount(0);
});
