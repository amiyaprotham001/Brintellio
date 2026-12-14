import axe from "axe-core";
import { expect, test, type Page } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

async function expectNoAxeViolations(page: Page, selector = "main") {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async (target) => {
    const result = await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector(target) ?? document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }));
  }, selector);
  expect(violations).toEqual([]);
}

test("shared form controls reflow, show keyboard focus, and pass targeted axe checks", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const theme of ["light", "dark"]) {
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await page.evaluate((value) => localStorage.setItem("theme", value), theme);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);

      await expect(async () => {
        await page.getByRole("button", { name: "Show password" }).click();
        await expect(page.getByRole("button", { name: "Hide password" })).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 20_000 });
      await page.getByRole("button", { name: "Hide password" }).click();

      const email = page.getByRole("textbox", { name: "Email address" });
      await page.keyboard.press("Shift+Tab");
      await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(email).toBeFocused();
      const focus = await email.evaluate((element) => ({
        visible: element.matches(":focus-visible"),
        shadow: getComputedStyle(element).boxShadow,
      }));
      expect(focus.visible).toBe(true);
      expect(focus.shadow).not.toBe("none");

      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(email).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByRole("alert").first()).toBeVisible();
      await expectNoAxeViolations(page);
      await page.screenshot({ path: testInfo.outputPath(`${theme}-${width}.png`), fullPage: true });

      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await expect(email).toBeVisible();
      const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
      expect(dimensions.scrollWidth, `${theme} at ${width}px with enlarged text`).toBeLessThanOrEqual(dimensions.width + 1);
    }
  }
});

test("native authentication fallback keeps credentials out of the URL", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  let submission: { method: string; url: string; body: string } | undefined;
  await page.route("**/login", async (route) => {
    const request = route.request();
    submission = { method: request.method(), url: request.url(), body: request.postData() ?? "" };
    await route.fulfill({ status: 200, contentType: "text/html", body: "Submission intercepted for test." });
  });
  await page.getByRole("textbox", { name: "Email address" }).fill("audit@example.test");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("example-password");
  await password.press("Enter");
  await expect.poll(() => submission?.method).toBe("POST");
  if (!submission) throw new Error("The form did not submit.");
  expect(new URL(submission.url).search).toBe("");
  expect(new URLSearchParams(submission.body).get("password")).toBe("example-password");
  await context.close();
});

test("shell icon controls have names, keyboard tooltips, and working menus", async ({ page }) => {
  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await page.keyboard.press("Tab");
  for (const name of ["Choose theme", "Account menu"]) {
    const trigger = page.getByRole("button", { name });
    await trigger.focus();
    await expect(page.getByRole("tooltip", { name })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
  const notifications = page.getByRole("button", { name: "Notifications" });
  await notifications.focus();
  await expect(page.getByRole("tooltip", { name: "Notifications" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Notifications" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notifications).toBeFocused();
});

test("shell and search show a visible keyboard focus in both themes", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const theme of ["light", "dark"]) {
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/app", { waitUntil: "domcontentloaded" });
      await page.evaluate((value) => localStorage.setItem("theme", value), theme);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.getByText("Live data", { exact: true })).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath(`shell-${theme}-${width}.png`), fullPage: true });
      const launcher = page.getByRole("button", { name: /^Search workspace/ }).first();
      await launcher.focus();
      await page.keyboard.press("Control+k");
      const input = page.getByRole("textbox", { name: "Search workspace resources" });
      await expect(input).toBeFocused();
      await page.screenshot({ path: testInfo.outputPath(`search-${theme}-${width}.png`) });
      const focus = await input.evaluate((element) => ({ visible: element.matches(":focus-visible"), shadow: getComputedStyle(element).boxShadow }));
      expect(focus.visible).toBe(true);
      expect(focus.shadow).toContain("inset");
      expect(focus.shadow).toContain("2px");
      const submit = await page.getByRole("button", { name: "Search", exact: true }).boundingBox();
      const close = await page.getByRole("button", { name: "Close search" }).boundingBox();
      if (!submit || !close) throw new Error("Search actions are not visible.");
      expect(submit.x + submit.width).toBeLessThanOrEqual(close.x);
      await expectNoAxeViolations(page, '[role="dialog"]');
      await page.keyboard.press("Control+k");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(launcher).toBeFocused();
      await page.keyboard.press("Control+k");
      await page.getByRole("button", { name: "Close search" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(launcher).toBeFocused();
    }
  }
});

test("search controls remain visible at narrow width with enlarged text", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 503, json: { error: { code: "TEST_SERVICE_UNAVAILABLE" } } }));
  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  const bounds = await dialog.boundingBox();
  if (!bounds) throw new Error("Search dialog is not visible.");
  for (const control of [
    page.getByRole("textbox", { name: "Search workspace resources" }),
    page.getByRole("button", { name: "Search", exact: true }),
    page.getByRole("button", { name: "Close search" }),
  ]) {
    const box = await control.boundingBox();
    if (!box) throw new Error("A search control is not visible.");
    expect(box.width).toBeGreaterThan(0);
    expect(box.x).toBeGreaterThanOrEqual(bounds.x);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(box.y).toBeGreaterThanOrEqual(bounds.y);
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  }
  await page.screenshot({ path: "test-results/visual-quality-captures/interactions/shell-search-light-320-text-200.png" });
});
