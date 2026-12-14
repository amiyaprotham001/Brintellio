import { expect, test, type Page } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

const story = {
  id: "story/1", title: "A synthetic transit report", sourceId: "source/1", sourceName: "Example publisher",
  sourceUrl: "https://publisher.example.test", articleUrl: "https://publisher.example.test/report",
  topicId: "topic-1", topicName: "Transport", publishedAt: null, retrievedAt: "2026-12-10T12:00:00.000Z",
  freshnessLabel: null, excerpt: "A synthetic description used only by this test.", relatedStories: [],
};
const second = { ...story, id: "story-2", title: "A second synthetic report" };

async function installEditorialFixtures(page: Page) {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  let followed = false;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === "/api/v1/discover") return route.fulfill({ status: 200, json: { data: url.searchParams.has("cursor") ? [second] : [story], page: { nextCursor: url.searchParams.has("cursor") ? null : "cursor-1" } } });
    if (url.pathname === "/api/v1/articles/story%2F1") return route.fulfill({ status: 200, json: { data: { article: { ...story, content: { kind: "permitted_excerpt", text: "Publisher-provided excerpt.\n\nA second paragraph." } }, summaries: [] } } });
    if (url.pathname === "/api/v1/digests") return route.fulfill({ status: 200, json: { data: { entries: [{ story, summary: { text: "A generated interpretation.", origin: "ai_generated", generatedAt: null } }] }, page: { nextCursor: null } } });
    if (url.pathname === "/api/v1/topics/topic-1/follow" && method === "POST") { followed = true; return route.fulfill({ status: 200, json: { data: { followed: true } } }); }
    if (url.pathname === "/api/v1/topics/topic-1/follow" && method === "DELETE") return route.fulfill({ status: 503, json: {} });
    if (url.pathname === "/api/v1/topics/topic-1") return route.fulfill({ status: 200, json: { data: { topic: { id: "topic-1", name: "Transport", description: "A synthetic topic.", followed, monitoring: null }, stories: [story], relatedTopics: [] }, page: { nextCursor: null } } });
    return route.fulfill({ status: 404, json: {} });
  });
}

test("discover restores filters and pagination after opening a story", async ({ page }, testInfo) => {
  await installEditorialFixtures(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app/discover");
  await expect(page.getByRole("link", { name: "A synthetic transit report" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("discover-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: testInfo.outputPath("discover-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.getByLabel("Search stories").fill("transit");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/q=transit/);
  await page.getByRole("button", { name: "Load more stories" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByRole("link", { name: "A second synthetic report" })).toBeVisible();
  const article = page.getByRole("article").filter({ has: page.getByRole("link", { name: "A synthetic transit report" }) });
  await expect(article.getByText("Publication date")).toBeVisible();
  await expect(article.getByText("Dec 10, 2026, 12:00 PM UTC")).toBeVisible();
  await article.getByRole("link", { name: "A synthetic transit report" }).click();
  await expect(page).toHaveURL(/\/app\/articles\/story%2F1/i);
  await expect(page.getByText("Publisher-provided excerpt. A second paragraph.")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/q=transit/);
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByLabel("Search stories")).toHaveValue("transit");
  await expect(page.getByRole("link", { name: "A second synthetic report" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(page).not.toHaveURL(/q=transit|page=2/);
  const moreFilters = page.getByText("More filters: topic, source, dates and sort", { exact: true });
  await moreFilters.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Source", { exact: true })).toBeVisible();
  await page.getByLabel("Source", { exact: true }).fill("Example publisher");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/source=Example\+publisher/);
});

test("digest identifies source articles and generated interpretations", async ({ page }, testInfo) => {
  await installEditorialFixtures(page);
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/app/digest");
  await expect(page.getByText("Source article", { exact: true })).toBeVisible();
  await expect(page.getByText("AI-generated summary", { exact: true })).toBeVisible();
  await expect(page.getByText("A generated interpretation.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Read original" })).toHaveAttribute("href", "https://publisher.example.test/report");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("digest-mobile-dark.png"), fullPage: true });
});

test("topic follow reflects confirmations and explains an uncertain failure", async ({ page }) => {
  await installEditorialFixtures(page);
  await page.goto("/app/topics/topic-1");
  await page.getByRole("button", { name: "Follow topic" }).click();
  await expect(page.getByRole("button", { name: "Unfollow topic" })).toBeVisible();
  await page.getByRole("button", { name: "Unfollow topic" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be confirmed");
  await expect(page.getByRole("button", { name: /^(Follow|Unfollow) topic$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByRole("button", { name: "Unfollow topic" })).toBeVisible();
});

test("unavailable editorial APIs show an honest retry state", async ({ page }) => {
  await installEditorialFixtures(page);
  await page.route("**/api/v1/discover?**", (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto("/app/discover");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("unavailable");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByRole("link", { name: "A synthetic transit report" })).toHaveCount(0);
});
