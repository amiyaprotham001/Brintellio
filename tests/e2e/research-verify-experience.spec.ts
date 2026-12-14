import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";
import { mockSessionCookie } from "./test-session";

const history = {
  data: [
    { id: "task-complete", question: "How did regional transit funding change across a remarkably long series of local transportation investment and accessibility initiatives?", status: "running", createdAt: "2026-12-01T10:00:00Z" },
    { id: "task-partial", question: "What can incomplete regional transit records establish?", status: "analyzing_evidence", createdAt: "2026-12-02T10:00:00Z" },
  ],
  page: { nextCursor: null },
};

function reportTask(id: string, partial: boolean) {
  const sourceTitle = partial ? "Partial regional records" : "A long returned source title about regional transportation budgets, accessibility, and the availability of comparable public investment records";
  const sourceUrl = partial ? "https://agency.example/partial" : "https://agency.example/complete";
  return { data: {
    id,
    question: history.data[partial ? 1 : 0].question,
    status: partial ? "completed_with_limitations" : "completed",
    ...(partial ? {} : { progress: { percent: 73 } }),
    report: {
      executiveSummary: partial ? "Partial service summary." : "Completed service summary.",
      mainFindings: [{ title: "Shared finding", finding: partial ? "Partial service finding." : "Completed service finding.", sourceIds: ["shared-source", "missing-source"] }],
      sections: [{ title: "Regional comparison", content: partial ? "Partial comparison." : `Completed comparison. ${"longunbrokenevidence".repeat(20)}`, sourceIds: ["shared-source"] }],
      limitations: ["Coverage varies by region."],
    },
    sources: [{ id: "shared-source", title: sourceTitle, url: sourceUrl }],
  } };
}

async function installSession(page: Page) {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Unspecified APIs are unavailable rather than reaching a live service.
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 404, json: { error: {} } }));
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

for (const width of [375, 1440]) {
  test(`simultaneous research reports keep citations and contents scoped at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await installSession(page);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    const requests: string[] = [];
    await page.route(/\/api\/v1\/research(?:\/|\?|$)/, (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      if (path === "/api/v1/research") return route.fulfill({ status: 200, json: history });
      if (path === "/api/v1/research/task-complete") return route.fulfill({ status: 200, json: reportTask("task-complete", false) });
      if (path === "/api/v1/research/task-partial") return route.fulfill({ status: 200, json: reportTask("task-partial", true) });
      return route.fulfill({ status: 404, json: { error: {} } });
    });

    await page.goto("/app/research", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveClass(/dark/);
    const completed = page.getByRole("article", { name: "Research task task-complete" });
    const partial = page.getByRole("article", { name: "Research task task-partial" });
    const completedReport = completed.getByRole("group", { name: "Completed research report" });
    const partialReport = partial.getByRole("group", { name: "Partial research report" });
    await expect(completedReport.getByText("Completed service summary.")).toBeVisible({ timeout: 15_000 });
    await expect(partialReport.getByText("Partial service summary.")).toBeVisible({ timeout: 15_000 });
    expect(requests).toEqual(expect.arrayContaining(["/api/v1/research", "/api/v1/research/task-complete", "/api/v1/research/task-partial"]));
    await expect(completed.getByRole("progressbar", { name: "Service-reported research progress" })).toHaveAttribute("aria-valuenow", "73");
    await expect(partial.getByRole("progressbar")).toHaveCount(0);

    const ids = await page.locator("[id]").evaluateAll((elements) => elements.map((element) => element.id));
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);

    for (const [region, sourceUrl] of [[completedReport, "https://agency.example/complete"], [partialReport, "https://agency.example/partial"]] as const) {
      await expect(region.getByRole("heading", { name: "Regional comparison", exact: true })).toBeVisible();
      await expect(region.getByText(/1 citation reference was omitted/)).toBeVisible();
      const contentsLinks = region.getByRole("group", { name: "Report contents" }).getByRole("link");
      const citations = region.getByRole("link", { name: /\[1\].*\(source details\)/ });
      await expect(contentsLinks).toHaveCount(3);
      await expect(citations).toHaveCount(2);
      await expect(region.locator(`a[href="${sourceUrl}"]`)).toHaveCount(1);
      await expect(region.getByText("missing-source", { exact: true })).toHaveCount(0);
      const links = region.locator('[role="group"][aria-label="Report contents"] a, p[aria-label="Source citations"] a');
      const targets = await links.evaluateAll((elements) => elements.map((link) => {
        const region = link.closest('section[aria-label$="research report"]');
        const href = link.getAttribute("href") ?? "";
        const target = href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
        return { href, inside: Boolean(target && region?.contains(target)), targetTag: target?.tagName };
      }));
      expect(targets).toHaveLength(5);
      expect(targets.every((target) => target.href.startsWith("#") && target.inside)).toBe(true);
      expect(targets.slice(-2).every((target) => target.targetTag === "LI")).toBe(true);
      const citationTargets = await citations.evaluateAll((elements) => elements.map((link) => {
        const target = document.getElementById((link.getAttribute("href") ?? "").slice(1));
        return target?.querySelector("a")?.getAttribute("href");
      }));
      expect(citationTargets).toEqual([sourceUrl, sourceUrl]);
    }
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`research-reports-dark-${width}.png`), fullPage: true });
    if (width === 375) {
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await expectNoHorizontalOverflow(page);
    }

    if (width === 1440) {
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector("main") ?? document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) })));
      expect(violations).toEqual([]);
    }
  });
}

test("global search preserves an opaque research task ID through navigation and refresh", async ({ page }) => {
  await installSession(page);
  const id = "task/%2F";
  const expectedPath = `/api/v1/research/${encodeURIComponent(id)}`;
  const taskRequests: string[] = [];
  await page.route("**/api/v1/search?*", (route) => route.fulfill({ status: 200, json: { data: [{ id, type: "research", title: "Opaque research result" }], page: { nextCursor: null } } }));
  await page.route(/\/api\/v1\/research(?:\/|\?|$)/, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/research") return route.fulfill({ status: 200, json: { data: [], page: { nextCursor: null } } });
    taskRequests.push(path);
    return path === expectedPath
      ? route.fulfill({ status: 200, json: { data: { id, status: "completed", question: "Opaque research result" } } })
      : route.fulfill({ status: 404, json: { error: {} } });
  });
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await page.getByRole("banner").getByRole("button", { name: "Search workspace" }).click();
  const search = page.getByRole("textbox", { name: "Search workspace resources" });
  await expect(search).toBeFocused();
  await search.fill("opaque");
  await search.press("Enter");
  const result = page.getByRole("dialog").getByRole("link", { name: "Opaque research result" });
  await expect(result).toHaveAttribute("href", `/app/research?taskId=${encodeURIComponent(id)}`);
  await result.click();
  await expect.poll(() => new URL(page.url()).searchParams.get("taskId")).toBe(id);
  await expect(page.getByRole("article", { name: `Research task ${id}` })).toBeVisible();
  await expect.poll(() => taskRequests.filter((path) => path === expectedPath).length).toBeGreaterThan(0);
  const beforeReload = taskRequests.length;
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect.poll(() => new URL(page.url()).searchParams.get("taskId")).toBe(id);
  await expect(page.getByRole("article", { name: `Research task ${id}` })).toBeVisible();
  await expect.poll(() => taskRequests.length).toBeGreaterThan(beforeReload);
  expect(taskRequests.every((path) => path === expectedPath)).toBe(true);
});

for (const width of [375, 1440]) {
  test(`keyboard verification polls and displays returned evidence at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await page.setExtraHTTPHeaders({ "x-brintellio-test-task-fixture": "1" });
    await installSession(page);
    await page.setViewportSize({ width, height: 900 });
    const claim = "Regional transit investment increased in the reviewed period.";
    let polls = 0;
    let posted: unknown;
    let idempotencyKey: string | undefined;
    await page.route(/\/api\/v1\/verify(?:\/|\?|$)/, (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === "/api/v1/verify" && request.method() === "POST") {
        posted = request.postDataJSON();
        idempotencyKey = request.headers()["idempotency-key"];
        return route.fulfill({ status: 202, json: { data: { taskId: "verify-poll", status: "queued" } } });
      }
      if (path === "/api/v1/verify") return route.fulfill({ status: 200, json: { data: { items: [] }, page: { nextCursor: null } } });
      if (path === "/api/v1/verify/verify-poll") {
        polls += 1;
        const data = polls === 1 ? { id: "verify-poll", status: "queued", claim } : {
          id: "verify-poll", status: "completed_with_limitations", claim,
          result: {
            assessment: "mixed", summary: "The returned evidence is mixed.",
            evidence: [
              { kind: "supporting", statement: "The dataset provides partial support.", sourceIds: ["source-1", "missing-source"] },
              { kind: "conflicting", statement: "An independent review challenges the claim.", sourceIds: ["source-2"] },
              { kind: "insufficient", statement: "The record does not cover the full period." },
            ],
            sources: [
              { id: "source-1", title: "Public dataset", url: "https://data.example/report" },
              { id: "source-2", title: "Independent review", url: "https://review.example/report" },
            ],
            uncertainty: ["Coverage is incomplete."], limitations: ["Only returned material was reviewed."],
          },
        };
        return route.fulfill({ status: 200, json: { data } });
      }
      return route.fulfill({ status: 404, json: { error: {} } });
    });
    await page.goto("/app/verify", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("The service returned no verification history.")).toBeVisible();
    const field = page.getByLabel("Claim to verify");
    await field.fill(claim);
    await field.press("Tab");
    const submit = page.getByRole("button", { name: "Submit for verification" });
    await expect(submit).toBeFocused();
    await page.keyboard.press("Enter");
    const task = page.getByRole("article", { name: "Verification task verify-poll" });
    await expect(task.getByText(/Verification is queued/)).toBeVisible({ timeout: 15_000 });
    await expect(task.getByText("Service-reported assessment")).toHaveCount(0);
    expect(posted).toEqual({ claim });
    expect(idempotencyKey).toBeTruthy();
    await expect(task.getByText("Evidence is mixed", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => polls, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
    const supporting = task.getByRole("region", { name: "Supporting evidence" });
    const conflicting = task.getByRole("region", { name: "Conflicting evidence" });
    await expect(supporting).toContainText("The dataset provides partial support.");
    await expect(supporting.getByRole("link", { name: "Public dataset" })).toHaveAttribute("href", "https://data.example/report");
    await expect(supporting).toContainText("1 reference could not be resolved to a usable source record.");
    await expect(supporting.getByRole("link")).toHaveCount(1);
    await expect(conflicting).toContainText("An independent review challenges the claim.");
    await expect(conflicting.getByRole("link", { name: "Independent review" })).toHaveAttribute("href", "https://review.example/report");
    await expect(task.getByRole("region", { name: "Insufficient information" })).toContainText("The record does not cover the full period.");
    await expect(task.getByRole("region", { name: "Uncertainty and limitations" })).toContainText("Coverage is incomplete.");
    await expect(task.getByRole("region", { name: "Uncertainty and limitations" })).toContainText("Only returned material was reviewed.");
    await expect(task).toContainText("not an absolute truth verdict");
    await expect(task).toContainText("No confidence score is inferred");
    await expect(page.getByRole("status").filter({ hasText: "Verification task verify-poll is completed with limitations." })).toHaveCount(1);
    expect(new URL(page.url()).searchParams.get("taskId")).toBe("verify-poll");
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`verify-result-${width}.png`), fullPage: true });
    if (width === 375) {
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await expectNoHorizontalOverflow(page);
    } else {
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector("main") ?? document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) })));
      expect(violations).toEqual([]);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("article", { name: "Verification task verify-poll" }).getByText("Evidence is mixed", { exact: true })).toBeVisible({ timeout: 15000 });
  });
}

test("verification 404 responses never fabricate a result", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-brintellio-test-task-fixture": "1" });
  await installSession(page);
  let submissions = 0;
  await page.route(/\/api\/v1\/verify(?:\/|\?|$)/, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/verify" && request.method() === "POST") {
      submissions += 1;
      return submissions === 1
        ? route.fulfill({ status: 404, json: { error: {} } })
        : route.fulfill({ status: 202, json: { data: { taskId: "missing-task", status: "queued" } } });
    }
    if (path === "/api/v1/verify") return route.fulfill({ status: 200, json: { data: { items: [] }, page: { nextCursor: null } } });
    return route.fulfill({ status: 404, json: { error: {} } });
  });
  await page.goto("/app/verify", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("The service returned no verification history.")).toBeVisible();
  const claim = page.getByLabel("Claim to verify");
  await claim.fill("A specific claim that requires evidence review.");
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("The verification endpoint is unavailable. No result can be shown.");
  await expect(page.getByText("Service-reported assessment")).toHaveCount(0);
  await expect(page.getByRole("article", { name: /Verification task/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("The verification service or requested task is unavailable.");
  await expect(page.getByText("Service-reported assessment")).toHaveCount(0);
  await expect(page.getByRole("article", { name: /Verification task/ })).toHaveCount(0);
  expect(submissions).toBe(2);
});
