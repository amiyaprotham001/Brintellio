import { expect, test } from "@playwright/test";
import path from "node:path";
import { mockSessionCookie } from "./test-session";

const routes = [
  "/", "/features", "/pricing", "/about", "/contact", "/privacy", "/terms",
  "/login", "/register", "/forgot-password", "/verify-email", "/reset-password",
  "/app", "/app/discover", "/app/topics/visual-test-topic", "/app/digest",
  "/app/sources", "/app/articles/visual-test-article", "/app/research", "/app/research?taskId=visual-test-task", "/app/verify",
  "/app/documents", "/app/documents/visual-test-document", "/app/assistant", "/app/translate",
  "/app/listen", "/app/library", "/app/library/collections/visual-test-collection",
  "/app/notes", "/app/alerts", "/app/settings", "/app/workspace",
  "/app/workspace/projects/visual-test-project?workspaceId=visual-test-workspace",
  "/app/developer", "/app/developer/api-keys", "/app/developer/docs",
  "/app/developer/usage", "/app/developer/webhooks",
];

const viewports = [
  { width: 375, height: 844 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

for (const route of routes) {
  test(`visual capture ${route}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    if (route.startsWith("/app") || route === "/reset-password") {
      await page.context().addCookies([{
        name: "sb-127-auth-token", value: mockSessionCookie(),
        url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
      }]);
    }
    await page.addInitScript(() => localStorage.setItem("theme", sessionStorage.getItem("visual-theme") ?? "light"));
    await page.route("**/api/v1/**", async (request) => {
      await request.fulfill({ status: 503, json: { error: { code: "TEST_SERVICE_UNAVAILABLE" } } });
    });

    for (const theme of ["light", "dark", "system"]) {
      if (theme !== "light") await page.evaluate((value) => sessionStorage.setItem("visual-theme", value), theme);
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme === "system" ? "dark" : "light" });
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.getByRole("main")).toBeVisible();
        await expect(page.locator("html")).toHaveClass(theme === "dark" || theme === "system" ? /dark/ : /^(?!.*dark).*$/);
        await page.waitForLoadState("networkidle", { timeout: 10_000 });
        const state = route.startsWith("/app") ? "mock-server-error" : "default";
        const slug = (route.includes("?taskId=") ? "app--research-task" : route.split("?")[0].replace(/^\//, "").replaceAll("/", "--")) || "home";
        const layout = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
          h1: document.querySelectorAll("main h1").length,
          path: location.pathname,
        }));
        expect(layout.path, `${route} must not redirect`).toBe(new URL(route, "http://127.0.0.1:3101").pathname);
        expect(layout.h1, `${route} should have one main H1`).toBe(1);
        expect(layout.document, `${route} ${theme} ${viewport.width}px page overflow`).toBeLessThanOrEqual(layout.viewport + 1);
        await page.screenshot({ path: path.join("test-results", "visual-quality-captures", slug, `${state}-${theme}-${viewport.width}x${viewport.height}.png`), fullPage: true, animations: "disabled" });
      }
    }
  });
}

test("visual capture shell search dialog", async ({ page }) => {
  test.setTimeout(90_000);
  await page.context().addCookies([{
    name: "sb-127-auth-token", value: mockSessionCookie(),
    url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
  }]);
  await page.route("**/api/v1/**", (request) => request.fulfill({ status: 503, json: { error: { code: "TEST_SERVICE_UNAVAILABLE" } } }));
  await page.addInitScript(() => localStorage.setItem("theme", sessionStorage.getItem("visual-theme") ?? "light"));
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.evaluate(() => sessionStorage.setItem("visual-theme", "dark"));
    for (const viewport of [viewports[0], viewports[3]]) {
      await page.setViewportSize(viewport);
      await page.goto("/app", { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 10_000 });
      await page.getByRole("banner").getByRole("button", { name: "Search workspace" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.screenshot({ path: path.join("test-results", "visual-quality-captures", "interactions", `shell-search-${theme}-${viewport.width}x${viewport.height}.png`), animations: "disabled" });
    }
  }
});

test("visual capture login validation", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem("theme", sessionStorage.getItem("visual-theme") ?? "light"));
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.evaluate(() => sessionStorage.setItem("visual-theme", "dark"));
    for (const viewport of [viewports[0], viewports[3]]) {
      await page.setViewportSize(viewport);
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
      await page.screenshot({ path: path.join("test-results", "visual-quality-captures", "interactions", `login-validation-${theme}-${viewport.width}x${viewport.height}.png`), fullPage: true, animations: "disabled" });
    }
  }
});
