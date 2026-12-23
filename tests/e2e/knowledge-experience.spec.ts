import { expect, test, type Page } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

const longTitle = "A very long research title ".repeat(8).trim();
const capabilities = { create: true, topic: true, keywords: true, sourceFilters: [], schedules: [{ id: "daily", label: "Daily" }], history: false, notificationPreferences: true };
const responses: Record<string, unknown> = {
  "/api/v1/library": { data: { items: [{ id: "save-1", resourceType: "article", resourceId: "story-1", title: longTitle, sourceName: "City Desk", tags: ["Research"], savedAt: "2026-12-11T10:00:00Z", actions: { move: false, remove: false } }], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
  "/api/v1/annotations": { data: { annotations: [{ id: "note-1", kind: "note", title: longTitle, body: "A user note.", origin: "user", resource: { id: "story-1", type: "article", title: "Source article" }, createdAt: "2026-12-10T10:00:00Z", updatedAt: "2026-12-11T10:00:00Z", actions: {} }], collections: [], capabilities: { createNote: false, createHighlight: false, associateCollection: false } }, page: { nextCursor: null } },
  "/api/v1/alerts": { data: { alerts: [{ id: "alert-1", name: longTitle, status: "paused", topic: "Transit", scheduleId: "daily", timeZone: "Asia/Dhaka", actions: { edit: false, delete: false } }], capabilities, preferences: [{ id: "email", label: "Email", enabled: false, editable: true }] } },
  "/api/v1/workspaces/personal": { data: { workspace: { id: "workspace-1", name: "Personal workspace", type: "personal", actions: { createProject: false } }, projects: [{ id: "project-1", name: longTitle, actions: { edit: false, delete: false } }] } },
};

async function fixtures(page: Page, theme: string) {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
  await page.route("**/api/v1/**", async (route) => {
    const payload = responses[new URL(route.request().url()).pathname];
    await route.fulfill(payload ? { status: 200, json: payload } : { status: 404, json: {} });
  });
}

for (const [width, theme] of [[375, "dark"], [1440, "light"]] as const) {
  test(`knowledge screens reflow with long titles at ${width}px in ${theme} mode`, async ({ page }) => {
    await fixtures(page, theme);
    await page.setViewportSize({ width, height: 900 });
    for (const [route, heading] of [["/app/library", "Personal Library"], ["/app/notes", "Notes & Highlights"], ["/app/alerts", "Alerts"], ["/app/workspace", "Personal workspace"]] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
      await expect(page.getByText(longTitle, { exact: true }).first()).toBeVisible();
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
      if (route === "/app/library") {
        const search = page.getByRole("searchbox", { name: "Search saved items" });
        await search.focus();
        await expect(search).toBeFocused();
        await page.keyboard.type("transit");
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(/q=transit/);
      }
      if (route === "/app/notes") {
        await expect(page.getByText("User-written note")).toBeVisible();
        await expect(page.getByRole("link", { name: "Source article" })).toHaveAttribute("href", "/app/articles/story-1");
      }
      if (route === "/app/alerts") {
        await expect(page.getByText("Schedule time zone: Asia/Dhaka")).toBeVisible();
        await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeDisabled();
        await expect(page.getByRole("checkbox", { name: /Email/ })).toBeDisabled();
      }
    }
  });
}

test("synthetic collection detail reflows and distinguishes empty, filtered and unavailable states", async ({ page }) => {
  test.setTimeout(180_000);
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  const collection = { id: "fixture-collection", name: "Synthetic collection", itemCount: 1, updatedAt: "2026-12-10T12:00:00Z", actions: { rename: false } };
  const item = { id: "fixture-item", resourceType: "article", resourceId: "fixture-article", title: longTitle, sourceName: "Synthetic publisher", tags: ["Synthetic tag"], savedAt: "2026-12-10T12:00:00Z", collectionId: collection.id, collectionName: collection.name, actions: { move: false, remove: false } };
  let state: "populated" | "empty" | "unavailable" = "populated";
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/v1/library/collections/fixture-collection" || state === "unavailable") return route.fulfill({ status: 404, json: {} });
    const items = state === "populated" && !url.searchParams.has("q") ? [item] : [];
    return route.fulfill({ status: 200, json: { data: { collection, items, collections: [collection], capabilities: { createCollection: false } }, page: { nextCursor: null } } });
  });
  for (const viewport of [{ width: 375, height: 844 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    state = "populated";
    await page.goto("/app/library/collections/fixture-collection");
    await expect(page.getByRole("heading", { level: 1, name: "Synthetic collection" })).toBeVisible();
    await expect(page.getByRole("link", { name: longTitle })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await page.getByRole("searchbox", { name: "Search saved items" }).fill("no matches");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page.getByRole("region", { name: "No saved items match these filters" })).toBeVisible();
    state = "empty";
    await page.goto("/app/library/collections/fixture-collection");
    await expect(page.getByRole("region", { name: "This collection is empty" })).toBeVisible();
    state = "unavailable";
    await page.goto("/app/library/collections/fixture-collection");
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry library" })).toBeVisible();
    await expect(page.getByRole("region", { name: "This collection is empty" })).toHaveCount(0);
  }
});

test("alert rules persist only as paused configuration when the scheduler is unavailable", async ({ page }) => {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  const posted: unknown[] = [];
  const workspace = {
    data: {
      alerts: [],
      capabilities: { create: true, topic: true, keywords: true, sourceFilters: [], schedules: [], history: false, notificationPreferences: false, scheduler: false, delivery: false, configurationOnly: true },
      preferences: [],
    },
  };
  await page.route("**/api/v1/alerts**", async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      posted.push(body);
      return route.fulfill({ status: 201, json: { data: { alert: { id: "persisted-paused-alert", name: body.name, topic: body.topic, keywords: body.keywords, sourceIds: [], status: "paused", scheduleId: null, timeZone: null, nextRunAt: null, actions: { edit: true, pause: false, resume: false, delete: true }, history: [] } } } });
    }
    return route.fulfill({ status: 200, json: workspace });
  });

  await page.goto("/app/alerts");
  await page.getByRole("button", { name: "Create alert" }).first().click();
  await page.getByRole("textbox", { name: "Alert name" }).fill("Coastal watch");
  await page.getByRole("textbox", { name: "Monitoring topic" }).fill("Coastal flooding");
  await page.getByRole("textbox", { name: "Alert keywords" }).fill("surge, flood");
  await expect(page.getByText(/No source polling, scheduler, or notification delivery is active/)).toBeVisible();
  await page.getByRole("button", { name: "Save paused alert" }).click();
  await expect(page.getByRole("heading", { name: "Coastal watch" })).toBeVisible();
  await expect(page.getByRole("article", { name: /Coastal watch/ })).toContainText("paused");
  expect(posted).toEqual([{ name: "Coastal watch", topic: "Coastal flooding", keywords: ["surge", "flood"] }]);
});
