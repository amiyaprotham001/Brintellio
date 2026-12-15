import { expect, test } from "@playwright/test";
import axe from "axe-core";
import { mockSessionCookie } from "./test-session";

test("mock session navigation becomes actionable only after client startup", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 768, height: 900 });
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route("**/_next/static/**", async (route) => {
    if (route.request().resourceType() === "script") await scriptsReady;
    await route.continue();
  });
  try {
    await page.goto("/app", { waitUntil: "commit" });
    const trigger = page.getByRole("button", { name: "Open navigation" });
    await expect(trigger).toBeDisabled();
    releaseScripts();
    await expect(trigger).toBeEnabled();
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  } finally {
    releaseScripts();
  }
});

test("authenticated shell baseline at mobile, tablet and desktop", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["light", "dark"]) {
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/app", { waitUntil: "domcontentloaded" });
      await page.evaluate((value) => localStorage.setItem("theme", value), theme);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark).*$/);
      await expect(page.locator("main h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`overview-${theme}-${width}.png`), fullPage: true });
      if (width < 1024) {
        const trigger = page.getByRole("button", { name: "Open navigation" });
        await trigger.click();
        await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath(`navigation-${theme}-${width}.png`) });
        await page.keyboard.press("Escape");
        await expect(trigger).toBeFocused();
      }
      await page.getByRole("button", { name: /^Search workspace/ }).first().click();
      await expect(page.getByRole("textbox", { name: "Search workspace resources" })).toBeFocused();
      await page.screenshot({ path: testInfo.outputPath(`search-${theme}-${width}.png`) });
      await page.keyboard.press("Escape");
    }
  }
});

test("navigation disclosure, active context and mobile focus work", async ({ page }, testInfo) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Main navigation" });
  const navigation = dialog.getByRole("navigation", { name: "Main navigation" });
  for (const name of ["Home", "Discover", "Research", "Library", "Workspace"]) await expect(navigation.getByRole("link", { name, exact: true })).toBeVisible();
  await navigation.getByRole("button", { name: "Expand Library navigation" }).click();
  await expect(navigation.getByRole("link", { name: "Documents", exact: true })).toBeVisible();
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector('[role="dialog"]') ?? document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  })).violations.map(({ id }) => id));
  expect(violations).toEqual([]);
  await navigation.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/documents$/);
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(dialog.getByRole("button", { name: "Collapse Library navigation" })).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("link", { name: "Documents", exact: true })).toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: testInfo.outputPath("navigation-active-documents-light-375.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("aside").getByRole("link", { name: "Library", exact: true })).toBeFocused();
});

test("browser history does not reopen a dismissed mobile drawer", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog", { name: "Main navigation" }).getByRole("link", { name: "Research", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/research$/);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("dialog", { name: "Main navigation" })).toHaveCount(0);
  await page.goForward();
  await expect(page).toHaveURL(/\/app\/research$/);
  await expect(page.getByRole("dialog", { name: "Main navigation" })).toHaveCount(0);
});

test("query-only history navigation closes the mobile drawer", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app?view=one");
  await page.evaluate(() => window.history.pushState(null, "", "/app?view=two"));
  await expect(page).toHaveURL(/view=two/);
  const trigger = page.getByRole("button", { name: "Open navigation" });
  await trigger.click();
  await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/view=one/);
  await expect(page.getByRole("dialog", { name: "Main navigation" })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

for (const width of [375, 768, 1440]) {
  test(`keyboard search restores focus at ${width}px`, async ({ page }) => {
    await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
    await page.route("**/api/v1/search?*", (route) => route.fulfill({ status: 200, json: { data: [{ id: "doc/1", type: "document", title: "Synthetic document" }], page: { nextCursor: null } } }));
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app");
    const trigger = page.getByRole("button", { name: "Search workspace", exact: true }).first();
    await trigger.focus();
    await page.keyboard.press("Control+k");
    const input = page.getByRole("textbox", { name: "Search workspace resources" });
    await expect(input).toBeFocused();
    await input.fill("synthetic");
    await page.getByRole("dialog").getByRole("button", { name: "Search", exact: true }).click();
    await expect(input).toBeFocused();
    await expect(page.getByRole("link", { name: "Synthetic document" })).toHaveAttribute("href", "/app/documents/doc%2F1");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });
}

test("mocked search retains task IDs and groups only returned types", async ({ page }, testInfo) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  const taskRequests: string[] = [];
  await page.route("**/api/v1/search?*", (route) => route.fulfill({ status: 200, json: { data: [
    { id: "task/1", type: "research", title: "Synthetic task" },
    { id: "literal%2Fid", type: "research", title: "Synthetic percent task" },
    { id: "doc/1", type: "document", title: "Synthetic document" },
  ], page: { nextCursor: null } } }));
  await page.route("**/api/v1/research/**", (route) => {
    taskRequests.push(route.request().url());
    return route.fulfill({ status: 404, json: {} });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app");
  await page.getByRole("button", { name: /^Search workspace/ }).first().click();
  await page.getByRole("textbox", { name: "Search workspace resources" }).fill("synthetic");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Research", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Topics", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Synthetic document" })).toHaveAttribute("href", "/app/documents/doc%2F1");
  await page.screenshot({ path: testInfo.outputPath("search-synthetic-results-light-1440.png") });
  await expect(page.getByRole("textbox", { name: "Search workspace resources" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Synthetic task", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/research\?taskId=task%2F1/);
  await expect.poll(() => taskRequests.some((url) => url.includes("task%2F1"))).toBe(true);
  await page.goto("/app");
  await page.getByRole("button", { name: /^Search workspace/ }).first().click();
  await page.getByRole("textbox", { name: "Search workspace resources" }).fill("synthetic");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Synthetic percent task" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/research\?taskId=literal%252Fid/);
  await expect.poll(() => taskRequests.some((url) => url.includes("literal%252Fid"))).toBe(true);
});

test("mocked search opens article, document and topic destinations with their IDs", async ({ page }) => {
  test.setTimeout(120_000);
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  const requests: string[] = [];
  await page.route("**/api/v1/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 404, json: {} });
  });
  await page.route("**/api/v1/search?*", (route) => route.fulfill({ status: 200, json: { data: [
    { id: "article/1", type: "article", title: "Synthetic article" },
    { id: "doc/1", type: "document", title: "Synthetic document" },
    { id: "topic 1", type: "topic", title: "Synthetic topic" },
    { id: "literal%2Fid", type: "article", title: "Percent article" },
    { id: "literal%2Fid", type: "document", title: "Percent document" },
    { id: "literal%2Fid", type: "topic", title: "Percent topic" },
  ], page: { nextCursor: null } } }));
  for (const [label, path, request] of [
    ["Synthetic article", "/app/articles/article%2F1", "/api/v1/articles/article%2F1"],
    ["Synthetic document", "/app/documents/doc%2F1", "/api/v1/documents/doc%2F1/viewer"],
    ["Synthetic topic", "/app/topics/topic%201", "/api/v1/topics/topic%201"],
    ["Percent article", "/app/articles/literal%252Fid", "/api/v1/articles/literal%252Fid"],
    ["Percent document", "/app/documents/literal%252Fid", "/api/v1/documents/literal%252Fid/viewer"],
    ["Percent topic", "/app/topics/literal%252Fid", "/api/v1/topics/literal%252Fid"],
  ]) {
    await page.goto("/app");
    await page.getByRole("button", { name: /^Search workspace/ }).first().click();
    await page.getByRole("textbox", { name: "Search workspace resources" }).fill("synthetic");
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: label }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await expect.poll(() => requests.some((url) => url.includes(request))).toBe(true);
  }
});

test("unavailable search remains a persistent error without invented results", async ({ page }, testInfo) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route("**/api/v1/search?*", (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto("/app");
  await page.getByRole("button", { name: /^Search workspace/ }).first().click();
  await page.getByRole("textbox", { name: "Search workspace resources" }).fill("synthetic");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Workspace search is unavailable");
  await expect(page.getByRole("list", { name: "Search results" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("search-unavailable-light-375.png") });
});

test("mobile header controls do not overlap at 200% root text size", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/app");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const controls = ["Open navigation", "Search workspace", "Notifications", "Choose theme", "Account menu"];
  const bounds = [];
  for (const name of controls) {
    const box = await page.getByRole("button", { name, exact: true }).first().boundingBox();
    if (!box) throw new Error(`${name} is not visible`);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    bounds.push(box);
  }
  for (let index = 1; index < bounds.length; index += 1) expect(bounds[index - 1].x + bounds[index - 1].width).toBeLessThanOrEqual(bounds[index].x);
});

test("empty notifications and absent player do not imply live data", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/app");
  await expect(page.getByRole("region", { name: "Audio player" })).toHaveCount(0);
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByRole("status")).toContainText("Notifications are unavailable");
});

test("direct article navigation preserves encoded and literal percent IDs", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  const requests: string[] = [];
  await page.route("**/api/v1/articles/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 404, json: {} });
  });
  for (const id of ["article/1", "literal%2Fid", "বাংলা report"]) {
    const encoded = encodeURIComponent(id);
    requests.length = 0;
    await page.goto(`/app/articles/${encoded}`);
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    expect(requests).toEqual(expect.arrayContaining([expect.stringContaining(`/api/v1/articles/${encoded}`)]));
  }
});

test("existing product routes remain directly reachable", async ({ page }) => {
  test.setTimeout(300_000);
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 404, json: {} }));
  const paths = [
    "/app", "/app/discover", "/app/digest", "/app/sources", "/app/research?taskId=task%2F1",
    "/app/verify", "/app/assistant", "/app/translate", "/app/library", "/app/documents", "/app/listen", "/app/notes",
    "/app/workspace", "/app/alerts", "/app/settings", "/app/developer", "/app/developer/docs", "/app/developer/api-keys",
    "/app/developer/usage", "/app/developer/webhooks", "/app/articles/article-1", "/app/topics/topic-1",
    "/app/documents/document-1", "/app/library/collections/collection-1", "/app/workspace/projects/project-1?workspaceId=workspace-1",
  ];
  for (const path of paths) {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response?.status(), path).toBe(200);
    expect(new URL(page.url()).pathname + new URL(page.url()).search, path).toBe(path);
    await expect(page.getByRole("main"), path).toBeVisible();
  }
});

test("research task query survives back and forward navigation", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.route("**/api/v1/research/**", (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto("/app/research?taskId=task%2F1");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/research\?taskId=task%2F1$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/app$/);
});

test("search distinguishes completed empty, unavailable and error responses", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.route("**/api/v1/search?*", (route) => {
    const query = new URL(route.request().url()).searchParams.get("q");
    if (query === "empty") return route.fulfill({ status: 200, json: { data: [], page: { nextCursor: null } } });
    return route.fulfill({ status: query === "unavailable" ? 404 : 503, json: {} });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "Search workspace", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Search your workspace" });
  const input = dialog.getByRole("textbox", { name: "Search workspace resources" });
  for (const [query, message] of [["empty", "No results found"], ["unavailable", "Workspace search is unavailable"], ["error", "Search could not be completed"]]) {
    await input.fill(query);
    await input.press("Enter");
    await expect(dialog.getByText(message, { exact: false })).toBeVisible();
    if (query !== "empty") await expect(dialog.getByText("No results found", { exact: false })).toHaveCount(0);
  }
  await dialog.getByRole("button", { name: "Close search" }).click();
});

test("mobile search traps keyboard focus and restores its launcher", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app");
  const trigger = page.getByRole("button", { name: "Search workspace", exact: true }).first();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Search your workspace" });
  const input = dialog.getByRole("textbox", { name: "Search workspace resources" });
  await expect(input).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Close search" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
