import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { mockSessionCookie } from "./test-session";

test("visual capture P1 submission and registration gates", async ({ page, browser, browserName }, testInfo) => {
  test.skip(process.env.PLAYWRIGHT_PRODUCTION !== "1", "Requires a fresh local production build with synthetic Auth settings");
  test.setTimeout(120_000);
  const before = process.env.P1_VISUAL_BEFORE === "1";
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const sha = git("rev-parse", "HEAD").trim();
  const hash = createHash("sha256");
  for (const file of git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean).sort()) {
    hash.update(`${file}\0`);
    try { hash.update(createHash("sha256").update(readFileSync(file)).digest()); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  const viewport = { width: 375, height: 844 };
  const theme = "dark";
  const images = [];
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 503, json: { error: { code: "TEST_SERVICE_UNAVAILABLE" } } }));

  for (const [name, route] of [["privacy", "/privacy"], ["register", "/register"], ["research", "/app/research"], ["verify", "/app/verify"]]) {
    if (name === "research") await page.context().addCookies([{
      name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
    }]);
    if (name === "research" && !before) await page.setExtraHTTPHeaders({ "x-brintellio-test-task-fixture": "1" });
    await page.goto(route);
    await expect(page).toHaveURL((url) => url.pathname === route);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.locator("main h1")).toHaveCount(1);
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (name === "research" || name === "verify") {
      const button = page.getByRole("button", { name: name === "research" ? "Submit research" : "Submit for verification" });
      if (before) await expect(button).toBeEnabled();
      else await expect(button).toBeDisabled();
    } else if (name === "register") {
      await expect(page.getByLabel("Email address")).toHaveCount(before ? 1 : 0);
    } else {
      await expect(page.getByRole("link", { name: "Create account", exact: true })).toHaveCount(before ? 1 : 0);
    }
    const file = `${name}-${theme}-${viewport.width}x${viewport.height}.png`;
    await page.screenshot({ path: testInfo.outputPath(file), fullPage: true, animations: "disabled" });
    images.push({ file, route, viewport, theme, state: name === "privacy" || name === "register" ? "anonymous, legal unavailable" : "mock session, service returns 503" });
  }
  writeFileSync(testInfo.outputPath("manifest.json"), JSON.stringify({ sha, sourceFingerprint: hash.digest("hex"), phase: before ? "before" : "after", build: "local next start", browser: browserName, browserVersion: browser.version(), humanReviewed: false, images }, null, 2));
});
