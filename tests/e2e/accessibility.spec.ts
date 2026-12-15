import axe from "axe-core";
import { expect, test, type Page } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

const productRoutes = [
  "/app",
  "/app/discover",
  "/app/topics/accessibility-topic",
  "/app/digest",
  "/app/sources",
  "/app/articles/accessibility-article",
  "/app/research",
  "/app/research?taskId=accessibility-task",
  "/app/verify",
  "/app/documents",
  "/app/documents/accessibility-document",
  "/app/assistant",
  "/app/translate",
  "/app/listen",
  "/app/library",
  "/app/library/collections/accessibility-collection",
  "/app/notes",
  "/app/alerts",
  "/app/settings",
  "/app/workspace",
  "/app/workspace/projects/accessibility-project?workspaceId=workspace-1",
  "/app/developer",
  "/app/developer/api-keys",
  "/app/developer/docs",
  "/app/developer/usage",
  "/app/developer/webhooks",
];

const publicAndAuthRoutes = [
  "/",
  "/features",
  "/pricing",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
  "/login",
  "/register",
  "/forgot-password",
  "/verify-email",
  "/reset-password",
];

async function auditWcag22(page: Page, description: string, scopeSelector?: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async (selector) => {
    const runner = (window as unknown as {
      axe: {
        run: (target: Document | Element, options: { runOnly: { type: "tag"; values: string[] } }) => Promise<{
          violations: Array<{
            id: string;
            impact: string | null;
            help: string;
          nodes: Array<{ target: string[]; failureSummary?: string }>;
          }>;
        }>;
      };
    }).axe;
    const target = selector ? document.querySelector(selector) ?? document : document;
    const results = await runner.run(target, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    });
    return results.violations.map(({ id, impact, help, nodes }) => ({
      id,
      impact,
      help,
      nodes: nodes.map(({ target, failureSummary }) => ({
        target,
        failureSummary,
        elements: target.map((selector) => {
          const element = document.querySelector<HTMLElement>(selector);
          return {
            tag: element?.tagName,
            id: element?.id,
            className: element?.className,
            text: element?.innerText.slice(0, 100),
          };
        }),
      })),
    }));
  }, scopeSelector);

  expect(violations, `${description} WCAG 2.2 AA violations`).toEqual([]);
}

test("public and authentication routes have no automated WCAG 2.2 AA violations", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("theme", sessionStorage.getItem("qa-theme") ?? "light"));
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.evaluate(() => sessionStorage.setItem("qa-theme", "dark"));
    for (const route of publicAndAuthRoutes) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.locator("main h1").first()).toBeVisible();
      await page.mouse.move(0, 0);
      await auditWcag22(page, `${route} (${theme} theme)`);
    }
  }
});

test("authenticated product routes have no automated WCAG 2.2 AA violations", async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.addInitScript(() => localStorage.setItem("theme", sessionStorage.getItem("qa-theme") ?? "light"));
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.evaluate(() => sessionStorage.setItem("qa-theme", "dark"));
    for (const route of productRoutes) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.locator("main h1").first()).toBeVisible();
      await page.mouse.move(0, 0);
      await auditWcag22(page, `${route} (${theme} theme)`);
    }
  }
});

test("keyboard navigation, menus, dialog focus, and form errors are accessible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to account form" });
  await expect(skipLink).toBeFocused();
  expect((await skipLink.boundingBox())?.width).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await auditWcag22(page, "login validation errors");

  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Checking your workspace services...")).toHaveCount(0);

  const searchButton = page.getByRole("banner").getByRole("button", { name: "Search workspace" });
  await searchButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Search workspace resources" })).toBeFocused();
  await auditWcag22(page, "workspace search dialog", '[role="dialog"]');
  await page.keyboard.press("Escape");
  await expect(searchButton).toBeFocused();

  const themeButton = page.getByRole("button", { name: "Choose theme" });
  await themeButton.focus();
  await page.keyboard.press("Enter");
  const themeMenu = page.getByRole("menu");
  await expect(themeMenu).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[role="menuitemradio"]:focus')).toHaveCount(1);
  await auditWcag22(page, "theme menu", '[role="menu"]');
  await page.keyboard.press("Escape");
  await expect(themeButton).toBeFocused();

  await page.setViewportSize({ width: 375, height: 812 });
  const navigationButton = page.getByRole("button", { name: "Open navigation" });
  await navigationButton.click();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await auditWcag22(page, "mobile navigation dialog", '[role="dialog"]');
  await page.keyboard.press("Escape");
  await expect(navigationButton).toBeFocused();
});

test("product shell and forms remain usable with 200% text resizing", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

  for (const width of [320, 375, 640, 768, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    const layout = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      titleFontSize: getComputedStyle(document.querySelector("main h1") as HTMLElement).fontSize,
      clippedControls: Array.from(document.querySelectorAll<HTMLElement>("header button, header a"))
        .filter((element) => element.getClientRects().length)
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.left < 0 || rect.right > document.documentElement.clientWidth;
        })
        .map((element) => ({ text: element.innerText, label: element.getAttribute("aria-label"), right: element.getBoundingClientRect().right })),
    }));
    expect(Number.parseFloat(layout.titleFontSize), `${width}px text should scale to 200%`).toBeGreaterThanOrEqual(32);
    expect(layout.documentWidth, `${width}px text resizing should reflow: ${JSON.stringify(layout)}`).toBeLessThanOrEqual(layout.viewportWidth + 1);
    expect(layout.clippedControls, `${width}px text resizing should keep controls in view: ${JSON.stringify(layout)}`).toEqual([]);
  }

  await page.context().clearCookies();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const email = page.getByRole("textbox", { name: "Email address" });
  await expect(email).toBeVisible();
  expect(Number.parseFloat(await email.evaluate((element) => getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(32);
  await email.fill("person@example.test");
  await expect(email).toHaveValue("person@example.test");
  await auditWcag22(page, "login form with 200% text resizing");
});
