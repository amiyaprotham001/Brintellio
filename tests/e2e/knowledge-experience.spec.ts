import { expect, test, type Page } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

const longTitle = "A very long research title ".repeat(8).trim();
const capabilities = { create: true, topic: true, keywords: true, sourceFilters: [], schedules: [{ id: "daily", label: "Daily" }], history: false, notificationPreferences: true };
const responses: Record<string, unknown> = {
  "/api/v1/library": { data: { items: [{ id: "save-1", resourceType: "article", resourceId: "story-1", title: longTitle, sourceName: "City Desk", tags: ["Research"], savedAt: "2026-12-11T10:00:00Z", actions: { move: false, remove: false } }], collections: [], capabilities: { createCollection: false } }, page: { nextCursor: null } },
  "/api/v1/annotations": { data: { annotations: [{ id: "note-1", kind: "note", title: longTitle, body: "A user note.", origin: "user", resource: { id: "story-1", type: "article", title: "Source article" }, createdAt: "2026-12-10T10:00:00Z", updatedAt: "2026-12-11T10:00:00Z", actions: {} }], collections: [], capabilities: { createNote: false, createHighlight: false, associateCollection: false } }, page: { nextCursor: null } },
  "/api/v1/alerts": { data: { alerts: [{ id: "alert-1", name: longTitle, status: "paused", topic: "Transit", scheduleId: "daily", timeZone: "Asia/Dhaka", actions: { edit: true } }], capabilities, preferences: [{ id: "email", label: "Email", enabled: false, editable: true }] } },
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
