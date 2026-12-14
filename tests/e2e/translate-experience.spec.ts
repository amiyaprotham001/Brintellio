import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";
import { mockSessionCookie } from "./test-session";

async function installApis(page: Page, available = true) {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/v1/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/v1/translate/capabilities" && available) return route.fulfill({ json: { data: { enabled: true, languages: [{ code: "en", label: "English" }, { code: "bn", label: "Bengali" }], autoDetect: true, simplificationStyles: [], maxInputCharacters: 5000 } } });
    if (pathname === "/api/v1/translate" && route.request().method() === "POST" && available) return route.fulfill({ json: { data: { mode: "translate", output: "বাংলা অনুবাদ। العربية 日本語 ".repeat(40), sourceLanguage: "en", targetLanguage: "bn" } } });
    return route.fulfill({ status: 404, json: { error: {} } });
  });
}

for (const width of [375, 768, 1440]) {
  test(`translation workspace supports multilingual text at ${width}px`, async ({ page }) => {
    await installApis(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app/translate", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("combobox", { name: "Target language" })).toBeEnabled();
    const draft = "English বাংলা العربية 日本語 ".repeat(50);
    await page.getByRole("textbox", { name: "Source text" }).fill(draft);
    const translate = page.getByRole("button", { name: "Translate text" });
    await translate.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/বাংলা অনুবাদ/)).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Source text" })).toHaveValue(draft);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (width === 1440) {
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector("main") ?? document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) })));
      expect(violations).toEqual([]);
    }
  });
}

test("unavailable capabilities preserve drafts at increased text size", async ({ page }) => {
  await installApis(page, false);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app/translate", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect(page.getByText(/Translation capabilities are unavailable/)).toBeVisible();
  const source = page.getByRole("textbox", { name: "Source text" });
  await source.fill("বাংলা العربية 日本語");
  await expect(source).toHaveValue("বাংলা العربية 日本語");
  await expect(page.getByRole("button", { name: "Translate text" })).toBeDisabled();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("populated multilingual results reflow at increased text size", async ({ page }) => {
  await installApis(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app/translate", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const draft = "বাংলাالعربية日本語".repeat(80);
  await page.getByRole("textbox", { name: "Source text" }).fill(draft);
  await page.getByRole("button", { name: "Translate text" }).click();
  await expect(page.getByText(/বাংলা অনুবাদ/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
  await page.getByText("View original text submitted").click();
  await expect(page.getByRole("region", { name: "Translation output" }).getByText(draft, { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
