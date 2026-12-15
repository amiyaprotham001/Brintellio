import { expect, test } from "@playwright/test";
import axe from "axe-core";
import { mockSessionCookie } from "./test-session";

const publicRoutes = ["/login", "/register", "/verify-email", "/forgot-password"];

test("auth routes render in light and dark at mobile and desktop", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => localStorage.setItem("theme", value), theme);
    for (const route of publicRoutes) {
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
        await expect(page.locator("main h1")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (width === 1440) {
          await page.addScriptTag({ content: axe.source });
          const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector("main") ?? document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
          })).violations.map(({ id }) => id));
          expect(violations, `${route} ${theme}`).toEqual([]);
        }
        await page.screenshot({ path: testInfo.outputPath(`${route.slice(1)}-${theme}-${width}.png`), fullPage: true });
      }
    }
  }
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => localStorage.setItem("theme", value), theme);
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/reset-password", { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await expect(page.getByRole("heading", { name: "Choose a new password." })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (width === 1440) {
        await page.addScriptTag({ content: axe.source });
        const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector("main") ?? document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        })).violations.map(({ id }) => id));
        expect(violations, `/reset-password ${theme}`).toEqual([]);
      }
      await page.screenshot({ path: testInfo.outputPath(`reset-password-${theme}-${width}.png`), fullPage: true });
    }
  }
});

test("mock sign-in returns to settings with its query", async ({ page }) => {
  const destination = "/app/settings?tab=security";
  await page.goto(destination);
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe(destination);
  await page.getByLabel("Email address").fill("responsive@example.test");
  await page.getByLabel("Password", { exact: true }).fill("p34-synthetic-only-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/settings\\?tab=security$`));
});

test("keyboard sign-in retains a protected path and query with mock auth", async ({ page }, testInfo) => {
  const destination = "/app/library?type=document&page=2";
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(destination);
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe(destination);
  const loginOrigin = new URL(page.url()).origin;
  await page.getByLabel("Email address").focus();
  await page.keyboard.type("responsive@example.test");
  await page.keyboard.press("Tab");
  await page.keyboard.type("p34-synthetic-only-password");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Show password" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${loginOrigin}${destination}`);
  await page.goto(`${loginOrigin}/app`);
  await expect(page.getByRole("heading", { name: "Find your way" })).toBeVisible();
  await expect(page.getByText("Explore workspace areas and check their service availability.")).toBeVisible();
  const orientation = page.locator("details").filter({ has: page.getByText("Find your way") });
  await expect(orientation.getByRole("link", { name: "Open personal workspace" })).toHaveAttribute("href", "/app/workspace");
  const summary = orientation.locator("summary");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(summary).toBeFocused();
  await expect(orientation).not.toHaveAttribute("open", "");
  await expect(orientation.getByRole("link", { name: "Open personal workspace" })).not.toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("overview-mock-auth-light-1440.png"), fullPage: true });
});

test("login validation and password visibility are keyboard accessible", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel("Email address")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email address")).toBeFocused();
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).focus();
  await page.keyboard.press("Enter");
  await expect(password).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
});

test("direct registration remains closed with a safe sign-in return path", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/register?next=%2Fapp%2Fresearch");
  await expect(page.getByRole("heading", { name: "Registration is closed" })).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  await expect(page.getByLabel("Email address")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create account" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in to an existing account" })).toHaveAttribute("href", "/login?next=%2Fapp%2Fresearch");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("register-closed-light-375.png"), fullPage: true });
});
