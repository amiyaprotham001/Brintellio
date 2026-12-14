import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";
import { mockSessionCookie } from "./test-session";

const emptyPage = { data: [], page: { nextCursor: null } };
const workspace = {
  id: "workspace-1", name: "Personal workspace", description: null, type: "personal", actions: { createProject: true },
};
const project = {
  id: "project-1", name: "A synthetic project", description: null, updatedAt: "2026-11-01T00:00:00Z", actions: { edit: true, delete: true },
};
const emptyResponses: Record<string, unknown> = {
  "/api/v1/discover": emptyPage,
  "/api/v1/research": emptyPage,
  "/api/v1/documents": emptyPage,
  "/api/v1/audio/library": { data: { items: [], recentlyPlayed: [], continueListening: [], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } },
  "/api/v1/library": { data: { items: [], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
  "/api/v1/alerts": { data: { alerts: [], capabilities: { create: false, topic: false, keywords: false, sourceFilters: [], schedules: [], history: false, notificationPreferences: false }, preferences: [] } },
  "/api/v1/workspaces/personal": { data: { workspace, projects: [] } },
};
const populatedResponses: Record<string, unknown> = {
  ...emptyResponses,
  "/api/v1/discover": { data: [{ id: "story-1", title: "Verified city report", excerpt: "A source-backed summary.", sourceId: "source-city-desk", sourceName: "City Desk", sourceUrl: "https://city.example.test", articleUrl: "https://city.example.test/reports/transit", publishedAt: "2026-12-11T10:00:00.000Z", retrievedAt: "2026-12-12T10:00:00.000Z", freshnessLabel: "Recently found" }], page: { nextCursor: null } },
  "/api/v1/research": { data: [
    { id: "task/1", question: "How has transit access changed?", status: "completed_with_limitations", createdAt: "2026-12-10T10:00:00.000Z" },
    { id: "literal%2Ftask", question: "What changed in the city?", status: "completed", createdAt: "2026-12-09T10:00:00.000Z" },
  ], page: { nextCursor: null } },
  "/api/v1/documents": { data: [{ id: "doc-1", name: "Transit brief.pdf", mimeType: "application/pdf", sizeBytes: 1000, status: "ready", createdAt: "2026-12-09T10:00:00.000Z", actions: { retry: false, remove: false } }], page: { nextCursor: null } },
  "/api/v1/audio/library": { data: { items: [], recentlyPlayed: [], continueListening: [{ id: "audio-1", audioUrl: "https://audio.example.test/brief.mp3", status: "ready", title: "Transit briefing", resource: { type: "article", id: "story-1", title: "Verified city report" }, durationSeconds: 600, positionSeconds: 120, playbackRates: [1], actions: { queue: false } }], capabilities: { queue: false, playbackRates: [1] } }, page: { nextCursor: null } },
  "/api/v1/library": { data: { items: [{ id: "save-1", resourceType: "article", resourceId: "story-1", title: "Saved transit report", savedAt: "2026-12-11T10:00:00.000Z", collectionId: null, collectionName: null, actions: { move: false, remove: true } }], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
  "/api/v1/alerts": { data: { alerts: [{ id: "alert-1", name: "Transit monitoring", topic: "Public transit", status: "active", history: [{ id: "event-1", occurredAt: "2026-12-12T10:00:00.000Z", message: "A new matching source was found." }] }], capabilities: { create: false, topic: false, keywords: false, sourceFilters: [], schedules: [], history: false, notificationPreferences: false }, preferences: [] } },
  "/api/v1/workspaces/personal": { data: { workspace: { ...workspace, id: "workspace/1" }, projects: [
    { ...project, id: "project/1" },
    { ...project, id: "literal%2Fproject", name: "A second synthetic project" },
  ] } },
};
const sectionNames = ["Continue listening", "Projects", "Recent research", "Saved knowledge", "Latest information"];

async function installFixtures(page: Page, responses: Record<string, unknown>) {
  const requests = new Set<string>();
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const payload = responses[url.pathname];
    requests.add(url.pathname);
    await route.fulfill(payload === undefined ? { status: 404, json: {} } : { status: 200, json: payload });
  });
  return requests;
}

async function settled(page: Page, requests: Set<string>) {
  await expect.poll(() => Object.keys(emptyResponses).filter((path) => !requests.has(path))).toEqual([]);
  await page.waitForLoadState("networkidle");
}

async function expectOverview(page: Page) {
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: /^(Your overview|Welcome, Responsive)$/ })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Find your way", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Open personal workspace", exact: true })).toHaveAttribute("href", "/app/workspace");
  await expect(main.getByRole("button", { name: "Search workspace", exact: true })).toBeVisible();
}

async function expectUnavailableServices(page: Page) {
  const notice = page.getByRole("main").getByText("Some workspace services could not be loaded", { exact: false });
  await expect(notice).toBeVisible();
  await expect.poll(() => notice.evaluate((element) => {
    for (let container: Element | null = element; container && container.tagName !== "MAIN"; container = container.parentElement) {
      const text = container.textContent ?? "";
      if (/documents/i.test(text) && /research/i.test(text) && !/search workspace/i.test(text)) return true;
    }
    return false;
  })).toBe(true);
}

test("overview navigation and search remain usable while a service is pending", async ({ page }) => {
  const requests = await installFixtures(page, emptyResponses);
  let releaseWorkspace!: () => void;
  const workspacePending = new Promise<void>((resolve) => { releaseWorkspace = resolve; });
  await page.route("**/api/v1/workspaces/personal**", async (route) => {
    requests.add("/api/v1/workspaces/personal");
    await workspacePending;
    await route.fulfill({ status: 200, json: emptyResponses["/api/v1/workspaces/personal"] });
  });
  try {
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    await expect.poll(() => requests.has("/api/v1/workspaces/personal")).toBe(true);
    await expectOverview(page);
    const search = page.getByRole("main").getByRole("button", { name: "Search workspace", exact: true });
    await search.click();
    await expect(page.getByRole("textbox", { name: "Search workspace resources" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(search).toBeFocused();
  } finally {
    releaseWorkspace();
  }
  await settled(page, requests);
});

test("empty successful services do not create content sections or report outages", async ({ page }, testInfo) => {
  const requests = await installFixtures(page, emptyResponses);
  await page.goto("/app");
  await settled(page, requests);
  await expectOverview(page);
  for (const name of sectionNames) await expect(page.getByRole("main").getByRole("heading", { name, exact: true })).toHaveCount(0);
  await expect(page.getByText("Some workspace services could not be loaded")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("overview-empty.png"), fullPage: true });
});

test("unavailable services are distinguished from empty responses", async ({ page }, testInfo) => {
  const requests = await installFixtures(page, { ...emptyResponses, "/api/v1/documents": undefined, "/api/v1/research": undefined });
  await page.goto("/app");
  await settled(page, requests);
  await expectOverview(page);
  const main = page.getByRole("main");
  await expectUnavailableServices(page);
  for (const name of sectionNames) await expect(main.getByRole("heading", { name, exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("overview-unavailable.png"), fullPage: true });
});

test("missing workspace services leave a usable first-use overview", async ({ page }, testInfo) => {
  const requests = await installFixtures(page, {});
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app");
  await settled(page, requests);
  await expectOverview(page);
  await expect(page.getByRole("heading", { name: "Your workspace, at your pace." })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("No example data is substituted");
  for (const name of sectionNames) await expect(page.getByRole("main").getByRole("heading", { name, exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("overview-no-services-mobile.png"), fullPage: true });
});

test("partial failure retains content from successful services", async ({ page }) => {
  const requests = await installFixtures(page, { ...populatedResponses, "/api/v1/research": undefined, "/api/v1/documents": undefined });
  await page.goto("/app");
  await settled(page, requests);
  const main = page.getByRole("main");
  await expectUnavailableServices(page);
  await expect(main.getByRole("heading", { name: "Recent research", exact: true })).toHaveCount(0);
  for (const name of ["Continue listening", "Projects", "Saved knowledge", "Latest information"]) await expect(main.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Open Listen for Transit briefing" })).toBeVisible();
  await expect(main.getByRole("link", { name: "A synthetic project", exact: true })).toBeVisible();
  await expect(main.getByRole("region", { name: "Latest information" }).getByRole("link", { name: "Verified city report", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Saved transit report", exact: true })).toBeVisible();
  await expect(main.getByText("How has transit access changed?", { exact: true })).toHaveCount(0);
});

test("populated sections use synthetic data and encode project and task IDs", async ({ page }) => {
  const requests = await installFixtures(page, populatedResponses);
  await page.goto("/app");
  await settled(page, requests);
  await expectOverview(page);
  const main = page.getByRole("main");
  for (const name of sectionNames) await expect(main.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Open Listen for Transit briefing" })).toBeVisible();
  await expect(main.getByRole("link", { name: "A synthetic project", exact: true })).toHaveAttribute("href", "/app/workspace/projects/project%2F1?workspaceId=workspace%2F1");
  await expect(main.getByRole("link", { name: "A second synthetic project", exact: true })).toHaveAttribute("href", "/app/workspace/projects/literal%252Fproject?workspaceId=workspace%2F1");
  await expect(main.getByRole("link", { name: "How has transit access changed?", exact: true })).toHaveAttribute("href", "/app/research?taskId=task%2F1");
  await expect(main.getByRole("link", { name: "What changed in the city?", exact: true })).toHaveAttribute("href", "/app/research?taskId=literal%252Ftask");
  await expect(main.getByRole("region", { name: "Latest information" }).getByRole("link", { name: "Verified city report", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Saved transit report", exact: true })).toBeVisible();
  await expect(main.getByText("Some workspace services could not be loaded", { exact: false })).toHaveCount(0);
});

test("opening a project preserves its workspace and opaque project IDs", async ({ page }) => {
  test.setTimeout(60000);
  const requests = await installFixtures(page, populatedResponses);
  const requested: string[] = [];
  await page.route("**/api/v1/workspaces/**/projects/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    requested.push(path);
    const id = path === "/api/v1/workspaces/workspace%2F1/projects/project%2F1" ? "project/1" : path === "/api/v1/workspaces/workspace%2F1/projects/literal%252Fproject" ? "literal%2Fproject" : null;
    if (!id) return route.fulfill({ status: 404, json: {} });
    return route.fulfill({ status: 200, json: { data: { project: { ...project, id, createdAt: null } } } });
  });
  await page.goto("/app");
  await settled(page, requests);
  await page.getByRole("link", { name: "A synthetic project", exact: true }).click();
  await expect.poll(() => requested, { timeout: 15000 }).toContain("/api/v1/workspaces/workspace%2F1/projects/project%2F1");
  await expect(page.getByRole("heading", { level: 1, name: "A synthetic project" })).toBeVisible();
  await page.goto("/app");
  await settled(page, requests);
  await page.getByRole("link", { name: "A second synthetic project", exact: true }).click();
  await expect.poll(() => requested, { timeout: 15000 }).toContain("/api/v1/workspaces/workspace%2F1/projects/literal%252Fproject");
  await expect(page.getByRole("heading", { level: 1, name: "A synthetic project" })).toBeVisible();
});

for (const width of [375, 768, 1440]) {
  test(`overview reflows and supports keyboard search at ${width}px`, async ({ page }, testInfo) => {
    const requests = await installFixtures(page, populatedResponses);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app");
    await settled(page, requests);
    await expectOverview(page);
    const search = page.getByRole("main").getByRole("button", { name: "Search workspace", exact: true });
    await search.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Search workspace resources" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(search).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`overview-populated-${width}.png`), fullPage: true });
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    await expect(search).toBeVisible();
    const searchBounds = await search.boundingBox();
    expect(searchBounds).not.toBeNull();
    expect(searchBounds!.x).toBeGreaterThanOrEqual(0);
    expect(searchBounds!.x + searchBounds!.width).toBeLessThanOrEqual(width + 1);
    expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBeGreaterThanOrEqual(32);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });
}

for (const theme of ["light", "dark"]) {
  test(`settled populated overview has no automated WCAG violations in ${theme} mode`, async ({ page }, testInfo) => {
    const requests = await installFixtures(page, populatedResponses);
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    await page.goto("/app");
    await settled(page, requests);
    await expect(page.getByRole("main").getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
    await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) })));
    expect(violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`overview-${theme}.png`), fullPage: true });
  });
}
