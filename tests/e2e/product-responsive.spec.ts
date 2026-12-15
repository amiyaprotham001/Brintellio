import axe from "axe-core";
import { expect, test, type Page } from "@playwright/test";
import { mockSessionCookie } from "./test-session";

const productRoutes = [
  "/app",
  "/app/discover",
  "/app/topics/responsive-topic",
  "/app/digest",
  "/app/sources",
  "/app/articles/responsive-article",
  "/app/research",
  "/app/research?taskId=task-responsive",
  "/app/verify",
  "/app/documents",
  "/app/documents/responsive-document",
  "/app/assistant",
  "/app/translate",
  "/app/listen",
  "/app/library",
  "/app/library/collections/responsive-collection",
  "/app/notes",
  "/app/alerts",
  "/app/settings",
  "/app/workspace",
  "/app/workspace/projects/responsive-project?workspaceId=workspace-1",
  "/app/developer",
  "/app/developer/api-keys",
  "/app/developer/docs",
  "/app/developer/usage",
  "/app/developer/webhooks",
];

const viewports = [
  { name: "small mobile", width: 375, height: 844 },
  { name: "requested mobile", width: 390, height: 844 },
  { name: "large mobile", width: 430, height: 932 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1366, height: 900 },
  { name: "requested desktop", width: 1440, height: 900 },
  { name: "wide desktop", width: 1920, height: 1080 },
];
const longToken = "ExtremelyLongUnbrokenReferenceToken".repeat(8);

function silentWave() {
  const sampleCount = 8_000 * 60;
  const wave = Buffer.alloc(44 + sampleCount);
  wave.write("RIFF", 0);
  wave.writeUInt32LE(36 + sampleCount, 4);
  wave.write("WAVEfmt ", 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(8_000, 24);
  wave.writeUInt32LE(8_000, 28);
  wave.writeUInt16LE(1, 32);
  wave.writeUInt16LE(8, 34);
  wave.write("data", 36);
  wave.writeUInt32LE(sampleCount, 40);
  wave.fill(128, 44);
  return wave;
}

async function installResponsiveApis(page: import("@playwright/test").Page) {
  const story = {
    id: "responsive-article",
    title: `A responsive story with an unusually long title ${longToken}`,
    excerpt: `A report excerpt containing a long unbroken identifier ${longToken}.`,
    sourceId: "responsive-source",
    sourceName: `Publisher ${longToken}`,
    sourceUrl: "https://publisher.example.test",
    articleUrl: "https://publisher.example.test/responsive-story",
    publishedAt: "2026-12-10T09:00:00.000Z",
    retrievedAt: "2026-12-11T07:00:00.000Z",
    freshnessLabel: "Recently found",
    savedItemId: null,
  };
  const audio = {
    id: "responsive-audio",
    status: "ready",
    title: `Audio briefing ${longToken}`,
    audioUrl: "https://media.example.test/responsive-audio.wav",
    resource: { type: "article", id: "responsive-article", title: story.title },
    durationSeconds: 60,
    positionSeconds: 9,
    lastPlayedAt: "2026-12-10T10:00:00.000Z",
    transcript: `Transcript ${longToken}`,
    actions: { queue: true },
  };
  const task = {
    id: "task-responsive",
    question: `What can the service establish about ${longToken}?`,
    status: "completed",
    createdAt: "2026-12-10T10:00:00.000Z",
  };
  const workspace = {
    data: {
      workspace: { id: "workspace-1", name: `Personal workspace ${longToken}`, description: `Private workspace description ${longToken}`, type: "personal", actions: { createProject: true } },
      projects: [{ id: "responsive-project", name: `Project ${longToken}`, description: `Project description ${longToken}`, updatedAt: "2026-12-10T10:00:00.000Z", actions: { edit: true, delete: true } }],
      activity: [{ id: "activity-1", occurredAt: "2026-12-10T10:00:00.000Z", message: `Project activity ${longToken}` }],
    },
  };
  const projectDetail = {
    data: { project: {
      id: "responsive-project", name: `Project ${longToken}`, description: `Project detail ${longToken}`,
      createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-10T10:00:00.000Z",
      actions: { edit: true, delete: true },
      relatedResearch: [{ id: "research-1", title: `Related research ${longToken}`, status: "completed" }],
      relatedDocuments: [{ id: "document-1", title: `Related document ${longToken}`, status: "ready" }],
      savedResources: [{ id: "saved-1", resourceType: "article", resourceId: "responsive-article", title: story.title, savedAt: "2026-12-10T10:00:00.000Z" }],
      activity: [{ id: "project-activity-1", occurredAt: "2026-12-10T10:00:00.000Z", message: `Project updated ${longToken}` }],
    } },
  };
  const document = {
    id: "responsive-document", name: `Report ${longToken}.txt`, mimeType: "text/plain", sizeBytes: 4096,
    status: "ready", createdAt: "2026-12-01T10:00:00.000Z",
  };

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let body: unknown = { error: { code: "NOT_FOUND" } };
    let status = 404;

    if (path === "/api/v1/discover") {
      body = { data: [story], page: { nextCursor: null } };
      status = 200;
    } else if (path === "/api/v1/articles/responsive-article") {
      body = { data: {
        article: { ...story, author: `Author ${longToken}`, publisher: `Publisher ${longToken}`, content: { kind: "permitted_excerpt", text: `Article content ${longToken}\n\n${"A readable paragraph. ".repeat(180)}` } },
        summaries: [{ id: "summary-1", kind: "quick", text: `Summary ${longToken}`, origin: "ai_generated", generatedAt: "2026-12-11T09:00:00.000Z" }],
        keyPoints: { items: [`Key point ${longToken}`], origin: "ai_generated" },
        explanation: { text: `Explanation ${longToken}`, origin: "ai_generated", generatedAt: "2026-12-11T09:10:00.000Z" },
        savedItemId: null,
        relatedStories: [],
      } };
      status = 200;
    } else if (path === "/api/v1/documents/capabilities") {
      body = { data: { maxFileSizeBytes: 1000000, duplicateBehavior: "reuse", formats: [{ mimeType: "text/plain", extensions: ["txt"], label: "Plain text" }] } };
      status = 200;
    } else if (path === "/api/v1/documents") {
      body = { data: [{ ...document, actions: { retry: false, remove: true } }], page: { nextCursor: null } };
      status = 200;
    } else if (path === "/api/v1/documents/responsive-document/viewer") {
      body = { data: {
        document,
        viewer: { type: "text", pageNumber: 1, pageCount: 2, pageReference: `Page 1 ${longToken}`, text: `Document text ${longToken}\n\n${"Readable document text. ".repeat(24)}` },
        capabilities: { zoom: true, fitToWidth: true, search: true, textSelection: true, download: true },
        downloadUrl: "/api/v1/documents/responsive-document/download",
        download: { filename: "responsive-report.txt" },
      } };
      status = 200;
    } else if (path === "/api/v1/documents/responsive-document/chat") {
      body = { data: { documentId: "responsive-document", capabilities: { enabled: true, history: false, streaming: false }, conversations: [] } };
      status = 200;
    } else if (path === "/api/v1/documents/responsive-document/search") {
      body = { data: { matches: [{ pageNumber: 2, pageReference: `Page 2 ${longToken}`, snippet: `A matching excerpt ${longToken}` }] } };
      status = 200;
    } else if (path === "/api/v1/sources") {
      body = { data: [{ id: "responsive-source", name: `Publisher ${longToken}`, type: "publisher", domain: "publisher.example.test", identifyingInformation: `Publisher details ${longToken}`, homepageUrl: "https://publisher.example.test", reliability: { label: `Assessment ${longToken}`, value: "Not independently assessed", methodology: `Methodology ${longToken}`, assessedAt: null }, recentContent: [story] }], page: { nextCursor: null } };
      status = 200;
    } else if (path === "/api/v1/audio/library") {
      body = { data: { items: [audio], recentlyPlayed: [audio], continueListening: [audio], capabilities: { queue: true, playbackRates: [0.75, 1, 1.25] } }, page: { nextCursor: null } };
      status = 200;
    } else if (path === "/api/v1/audio/history/responsive-audio") {
      body = { data: { id: "responsive-audio", positionSeconds: 9, durationSeconds: 60, completed: false } };
      status = 200;
    } else if (path === "/api/v1/research") {
      body = { data: [task], page: { nextCursor: null }, meta: { requestId: "responsive-test" } };
      status = 200;
    } else if (path === "/api/v1/research/task-responsive") {
      body = { data: {
        ...task,
        report: { executiveSummary: `Executive summary ${longToken}`, mainFindings: [{ title: `Finding ${longToken}`, finding: `A report finding ${longToken}`, sourceIds: ["source-responsive"] }], limitations: [`Limitation ${longToken}`] },
        sources: [{ id: "source-responsive", title: `Source ${longToken}`, url: "https://agency.example.test/report", publishedAt: "2026-12-01T10:00:00.000Z", retrievedAt: "2026-12-02T10:00:00.000Z" }],
      } };
      status = 200;
    } else if (path === "/api/v1/assistant/capabilities") {
      body = { data: { capabilities: { enabled: true, streaming: false }, contexts: [{ type: "general", label: "General" }, { type: "documents", label: "Documents" }, { type: "research", label: "Research" }] } };
      status = 200;
    } else if (path === "/api/v1/assistant/conversations") {
      body = route.request().method() === "POST"
        ? { data: { id: "conversation-responsive", title: `Conversation ${longToken}`, updatedAt: "2026-12-10T10:00:00.000Z", contextType: "general", contextRefs: [], messages: [] } }
        : { data: [], page: { nextCursor: null } };
      status = route.request().method() === "POST" ? 201 : 200;
    } else if (path === "/api/v1/assistant/conversations/conversation-responsive") {
      body = { data: { id: "conversation-responsive", title: `Conversation ${longToken}`, updatedAt: "2026-12-10T10:00:00.000Z", contextType: "general", contextRefs: [], messages: [] } };
      status = 200;
    } else if (path === "/api/v1/translate/capabilities") {
      body = { data: { enabled: true, languages: [{ code: "fr", label: "French" }, { code: "es", label: "Spanish" }], autoDetect: true, simplificationStyles: [{ code: "plain", label: "Plain language" }], maxInputCharacters: 10000 } };
      status = 200;
    } else if (path === "/api/v1/workspaces/personal") {
      body = workspace;
      status = 200;
    } else if (path === "/api/v1/workspaces/workspace-1/projects/responsive-project") {
      body = projectDetail;
      status = 200;
    }

    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.route("https://media.example.test/**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silentWave() }));
}

async function expectNoPageOverflow(page: import("@playwright/test").Page, description: string) {
  const dimensions = await page.evaluate(() => {
    const clips = Array.from(document.querySelectorAll<HTMLElement>("main *"))
      .filter((element) => {
        if (!element.getClientRects().length || element.clientWidth < 4) return false;
        if (element.matches("input, select, textarea")) return false;
        const style = getComputedStyle(element);
        const className = typeof element.className === "string" ? element.className : "";
        if (style.textOverflow === "ellipsis" || className.includes("line-clamp-") || className.includes("truncate")) return false;
        return (style.overflowX === "hidden" || style.overflowX === "clip") && element.scrollWidth > element.clientWidth + 4;
      })
      .slice(0, 8)
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === "string" ? element.className : "",
        client: element.clientWidth,
        scroll: element.scrollWidth,
        descendants: Array.from(element.querySelectorAll<HTMLElement>("*"))
          .filter((child) => child.clientWidth > 0 && child.scrollWidth > child.clientWidth + 4)
          .slice(0, 8)
          .map((child) => ({ tag: child.tagName, className: typeof child.className === "string" ? child.className : "", client: child.clientWidth, scroll: child.scrollWidth, text: child.textContent?.trim().slice(0, 100) })),
      }));
    return { viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, clips };
  });
  expect(dimensions.document, `${description}: document ${dimensions.document}px exceeds viewport ${dimensions.viewport}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(dimensions.clips, `${description}: clipped overflowing content ${JSON.stringify(dimensions.clips)}`).toEqual([]);
}

async function auditWcag22(page: Page, description: string, scopeSelector?: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async (selector) => {
    const runner = (window as unknown as {
      axe: {
        run: (target: Document | Element, options: { runOnly: { type: "tag"; values: string[] } }) => Promise<{
          violations: Array<{ id: string; impact: string | null; help: string; nodes: Array<{ target: string[] }> }>;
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
      nodes: nodes.map(({ target }) => target),
    }));
  }, scopeSelector);
  expect(violations, `${description} WCAG 2.2 AA violations`).toEqual([]);
}

test("authenticated product routes fit five real viewport classes", async ({ page }) => {
  test.setTimeout(240_000);

  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await installResponsiveApis(page);

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    for (const path of productRoutes) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(new URL(path, page.url()).pathname, `${path} should remain in the authenticated product shell at ${viewport.name}`).toBe(new URL(page.url()).pathname);
      await expect(page.getByRole("main")).toBeVisible();

      const layout = await page.evaluate(() => {
        const viewportWidth = document.documentElement.clientWidth;
        const undersizedFields = Array.from(document.querySelectorAll<HTMLElement>("input:not([type='hidden']):not([type='button']):not([type='submit']):not([type='reset']):not([type='checkbox']):not([type='radio']):not([type='range']), select, textarea"))
          .filter((element) => element.getClientRects().length && Number.parseFloat(getComputedStyle(element).fontSize) < 16 && viewportWidth <= 1023)
          .map((element) => ({ tag: element.tagName, label: element.getAttribute("aria-label") ?? element.id, fontSize: getComputedStyle(element).fontSize }));
        const offenders = Array.from(document.querySelectorAll<HTMLElement>("button, a, input, select, textarea, [role='button']"))
          .filter((element) => {
            if (!element.getClientRects().length) return false;
            const style = getComputedStyle(element);
            if (style.visibility === "hidden" || style.display === "none") return false;
            let ancestor = element.parentElement;
            while (ancestor && ancestor !== document.body) {
              const overflow = getComputedStyle(ancestor).overflowX;
              if ((overflow === "auto" || overflow === "scroll") && ancestor.scrollWidth > ancestor.clientWidth + 1) return false;
              ancestor = ancestor.parentElement;
            }
            const rect = element.getBoundingClientRect();
            return rect.left < -1 || rect.right > viewportWidth + 1;
          })
          .slice(0, 8)
          .map((element) => ({
            tag: element.tagName,
            label: element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 60) ?? "",
            className: typeof element.className === "string" ? element.className : "",
          }));
        return {
          viewportWidth,
          documentWidth: document.documentElement.scrollWidth,
          headerVisible: Boolean(document.querySelector("header")?.getClientRects().length),
          offenders,
          undersizedFields,
        };
      });

      expect(layout.documentWidth, `${path} document overflow at ${viewport.name}`).toBeLessThanOrEqual(layout.viewportWidth + 1);
      expect(layout.headerVisible, `${path} missing header at ${viewport.name}`).toBe(true);
      expect(layout.offenders, `${path} controls clipped at ${viewport.name}: ${JSON.stringify(layout.offenders)}`).toEqual([]);
      expect(layout.undersizedFields, `${path} text fields may trigger mobile zoom at ${viewport.name}`).toEqual([]);
    }
  }
});

test("populated readers, reports, forms, and the audio player fit each device class", async ({ page }) => {
  test.setTimeout(300_000);

  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await installResponsiveApis(page);

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    await page.goto("/app/discover", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/responsive story with an unusually long title/i)).toBeVisible();
    await expectNoPageOverflow(page, `Discover at ${viewport.name}`);

    await page.goto("/app/sources", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Publisher/).first()).toBeVisible();
    await expectNoPageOverflow(page, `Source directory at ${viewport.name}`);

    await page.goto("/app/articles/responsive-article", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /responsive story/i })).toBeVisible();
    const metadata = await page.locator("article > dl").first().evaluate((element) => ({
      viewport: document.documentElement.clientWidth,
      fragments: Array.from(element.querySelectorAll("a, time")).flatMap((node) => Array.from(node.getClientRects(), (rect) => ({ left: rect.left, right: rect.right }))),
    }));
    expect(metadata.fragments.length, `article metadata exists at ${viewport.name}`).toBeGreaterThanOrEqual(3);
    expect(metadata.fragments.every(({ left, right }) => left >= -1 && right <= metadata.viewport + 1), `article source and dates wrap at ${viewport.name}: ${JSON.stringify(metadata)}`).toBe(true);
    await expectNoPageOverflow(page, `Article reader at ${viewport.name}`);
    await expect(page.getByRole("progressbar", { name: "Reading progress" })).toHaveCount(0);

    await page.goto("/app/documents/responsive-document", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("region", { name: "Document content" })).toBeVisible();
    const pageReference = page.getByText(/^Current page · Page 1/);
    expect(await pageReference.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), `page reference wraps at ${viewport.name}`).toBe(true);
    if (viewport.width < 1024) await page.getByRole("button", { name: "Document context" }).click();
    const documentQuestion = page.getByRole("textbox", { name: "Your question" });
    await expect(documentQuestion).toBeVisible();
    const contextLabel = page.getByText(/^Document context: Report/);
    expect(await contextLabel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1), `document context wraps at ${viewport.name}`).toBe(true);
    await documentQuestion.fill(longToken);
    await expect(documentQuestion).toBeFocused();
    const questionFontSize = await documentQuestion.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    if (viewport.width <= 1023) expect(questionFontSize, `document chat font size at ${viewport.name}`).toBeGreaterThanOrEqual(16);
    await expectNoPageOverflow(page, `Document viewer and chat at ${viewport.name}`);

    await page.goto("/app/research", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/establish about/i)).toBeVisible();
    await page.getByRole("button", { name: "View report" }).click();
    await expect(page.getByRole("heading", { name: "Executive summary" })).toBeVisible();
    await expectNoPageOverflow(page, `Research report at ${viewport.name}`);

    await page.goto("/app/translate", { waitUntil: "domcontentloaded" });
    const translationSource = page.getByRole("textbox", { name: "Source text" });
    await expect(translationSource).toBeVisible();
    await translationSource.fill(longToken);
    const translationFontSize = await translationSource.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    if (viewport.width <= 1023) expect(translationFontSize, `translation field font size at ${viewport.name}`).toBeGreaterThanOrEqual(16);
    await expectNoPageOverflow(page, `Translation form at ${viewport.name}`);

    await page.goto("/app/assistant", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /New conversation/ }).first().click();
    const assistantComposer = page.getByRole("textbox", { name: "Message" });
    await expect(assistantComposer).toBeVisible();
    await assistantComposer.fill(longToken);
    await expectNoPageOverflow(page, `AI chat composer at ${viewport.name}`);

    await page.goto("/app/workspace", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("link", { name: /Project/ }).first()).toBeVisible();
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("textbox", { name: "Project name" })).toBeVisible();
    await expectNoPageOverflow(page, `Project form at ${viewport.name}`);

    await page.goto("/app/workspace/projects/responsive-project?workspaceId=workspace-1", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Edit project" }).click();
    await expect(page.getByRole("textbox", { name: "Project description" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Delete project" }).click();
    const deleteDialog = page.getByRole("dialog");
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
    const deleteBox = await deleteDialog.boundingBox();
    expect(deleteBox?.x, `project confirmation dialog at ${viewport.name}`).toBeGreaterThanOrEqual(0);
    expect((deleteBox?.x ?? 0) + (deleteBox?.width ?? 0), `project confirmation dialog at ${viewport.name}`).toBeLessThanOrEqual(viewport.width + 1);
    await expectNoPageOverflow(page, `Project detail dialog at ${viewport.name}`);
    await page.keyboard.press("Escape");

    await page.goto("/app/listen", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /Continue Audio briefing/ }).click();
    const audioPlayer = page.getByRole("region", { name: "Audio player" });
    await expect(audioPlayer).toBeVisible();
    const playerBox = await audioPlayer.boundingBox();
    expect(playerBox?.x, `audio player at ${viewport.name}`).toBeGreaterThanOrEqual(0);
    expect((playerBox?.x ?? 0) + (playerBox?.width ?? 0), `audio player at ${viewport.name}`).toBeLessThanOrEqual(viewport.width + 1);
    await page.getByRole("button", { name: "Expand audio player" }).click();
    await expect(page.getByRole("combobox", { name: "Playback speed" })).toBeVisible();
    const speedFontSize = await page.getByRole("combobox", { name: "Playback speed" }).evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    if (viewport.width <= 1023) expect(speedFontSize, `audio speed field font size at ${viewport.name}`).toBeGreaterThanOrEqual(16);
    await page.evaluate(() => {
      const main = document.querySelector("main");
      const player = document.querySelector<HTMLElement>('[aria-label="Audio player"]');
      if (window.innerWidth >= 1024 && main) main.scrollTop = main.scrollHeight;
      else if (player) window.scrollBy(0, player.getBoundingClientRect().bottom - window.innerHeight);
    });
    const playerLayout = await page.evaluate(() => {
      const player = document.querySelector<HTMLElement>('[aria-label="Audio player"]');
      const rect = player?.getBoundingClientRect();
      return {
        found: Boolean(player),
        position: player ? getComputedStyle(player).position : null,
        top: rect?.top ?? null,
        bottom: rect?.bottom ?? null,
        viewportHeight: window.innerHeight,
        mainScrollTop: document.querySelector("main")?.scrollTop ?? null,
        windowScrollY: window.scrollY,
      };
    });
    expect(playerLayout.found, `audio player after scroll at ${viewport.name}: ${JSON.stringify(playerLayout)}`).toBe(true);
    expect(playerLayout.bottom ?? Number.POSITIVE_INFINITY, `sticky audio controls at ${viewport.name}: ${JSON.stringify(playerLayout)}`).toBeLessThanOrEqual(viewport.height + 1);
    await expectNoPageOverflow(page, `Expanded audio player at ${viewport.name}`);
  }
});

test("capture test-fixture core journeys in both themes", async ({ page }) => {
  test.setTimeout(300_000);
  await page.context().addCookies([{
    name: "sb-127-auth-token", value: mockSessionCookie(),
    url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax",
  }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("theme", sessionStorage.getItem("visual-theme") ?? "light"));
  await installResponsiveApis(page);
  for (const theme of ["light", "dark"]) {
    if (theme === "dark") await page.evaluate(() => sessionStorage.setItem("visual-theme", "dark"));
    for (const viewport of [
      { width: 375, height: 844 }, { width: 390, height: 844 },
      { width: 768, height: 1024 }, { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      const capture = (name: string, fullPage = true) => page.screenshot({
        path: `test-results/visual-quality-captures/fixtures/${name}-${theme}-${viewport.width}x${viewport.height}.png`,
        fullPage, animations: "disabled",
      });

      await page.goto("/app/discover", { waitUntil: "domcontentloaded" });
      await expect(page.getByText(/responsive story with an unusually long title/i)).toBeVisible();
      await capture("discover-populated");

      await page.goto("/app/articles/responsive-article", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: /responsive story/i })).toBeVisible();
      await capture("article-populated");

      await page.goto("/app/documents/responsive-document", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("region", { name: "Document content" })).toBeVisible();
      await capture("document-reader-populated");
      if (viewport.width < 1024) await page.getByRole("button", { name: "Document context" }).click();
      await expect(page.getByRole("textbox", { name: "Your question" })).toBeVisible();
      await capture("document-context-open");

      await page.goto("/app/research", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: "View report" }).click();
      await expect(page.getByRole("heading", { name: "Executive summary" })).toBeVisible();
      await capture("research-report-open");

      await page.goto("/app/listen", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /Continue Audio briefing/ }).click();
      await page.getByRole("button", { name: "Expand audio player" }).click();
      await expect(page.getByRole("region", { name: "Audio player" })).toBeVisible();
      await capture("listen-player-open", false);
    }
  }
});

test("mobile navigation and search dialogs fit and stay keyboard reachable", async ({ page }) => {
  test.setTimeout(90_000);

  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await installResponsiveApis(page);
  await page.goto("/app", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const navigationButton = page.getByRole("button", { name: "Open navigation" });
    if (viewport.width < 1024) {
      await expect(navigationButton).toBeVisible();
      const navTarget = await navigationButton.boundingBox();
      expect(navTarget?.width, `mobile menu touch target at ${viewport.name}`).toBeGreaterThanOrEqual(40);
      expect(navTarget?.height, `mobile menu touch target at ${viewport.name}`).toBeGreaterThanOrEqual(40);
      await navigationButton.click();
      const navigation = page.getByRole("navigation", { name: "Main navigation" });
      await expect(navigation).toBeVisible();
      const drawer = page.getByRole("dialog");
      await drawer.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
      const drawerBox = await drawer.boundingBox();
      expect(drawerBox?.x, `navigation drawer at ${viewport.name}`).toBeGreaterThanOrEqual(0);
      expect((drawerBox?.x ?? 0) + (drawerBox?.width ?? 0), `navigation drawer at ${viewport.name}`).toBeLessThanOrEqual(viewport.width + 1);
      await page.keyboard.press("Escape");
      await expect(navigationButton).toBeFocused();
    } else {
      await expect(navigationButton).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    }

    const searchButton = page.getByRole("banner").getByRole("button", { name: "Search workspace" });
    await searchButton.click();
    const searchDialog = page.getByRole("dialog");
    const searchInput = page.getByRole("textbox", { name: "Search workspace resources" });
    await expect(searchInput).toBeFocused();
    const searchBox = await searchDialog.boundingBox();
    expect(searchBox?.x, `search dialog at ${viewport.name}`).toBeGreaterThanOrEqual(0);
    expect((searchBox?.x ?? 0) + (searchBox?.width ?? 0), `search dialog at ${viewport.name}`).toBeLessThanOrEqual(viewport.width + 1);
    await page.keyboard.type("responsive search");
    await expect(searchInput).toHaveValue("responsive search");
    await expectNoPageOverflow(page, `Search interface at ${viewport.name}`);
    await page.keyboard.press("Escape");
    await expect(searchButton).toBeFocused();
  }
});

test("populated feature interfaces pass automated accessibility checks", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.context().addCookies([{
    name: "sb-127-auth-token",
    value: mockSessionCookie(),
    url: "http://127.0.0.1:3101",
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await installResponsiveApis(page);

  for (const viewport of [{ width: 375, height: 812 }, { width: 1366, height: 900 }]) {
    await page.setViewportSize(viewport);

    await page.goto("/app/discover", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/responsive story with an unusually long title/i)).toBeVisible();
    await auditWcag22(page, `Discover at ${viewport.width}px`);

    await page.goto("/app/articles/responsive-article", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /responsive story/i })).toBeVisible();
    await auditWcag22(page, `Article reader at ${viewport.width}px`);

    await page.goto("/app/documents/responsive-document", { waitUntil: "domcontentloaded" });
    if (viewport.width < 1024) await page.getByRole("button", { name: "Document context" }).click();
    await expect(page.getByRole("textbox", { name: "Your question" })).toBeVisible();
    await auditWcag22(page, `Document viewer and chat at ${viewport.width}px`);

    await page.goto("/app/research", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "View report" }).click();
    await expect(page.getByRole("heading", { name: "Executive summary" })).toBeVisible();
    await auditWcag22(page, `Research report at ${viewport.width}px`);

    await page.goto("/app/translate", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("textbox", { name: "Source text" })).toBeVisible();
    await auditWcag22(page, `Translation form at ${viewport.width}px`);

    await page.goto("/app/assistant", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /New conversation/ }).first().click();
    await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible();
    await auditWcag22(page, `AI assistant at ${viewport.width}px`);

    await page.goto("/app/listen", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /Continue Audio briefing/ }).click();
    await page.getByRole("button", { name: "Expand audio player" }).click();
    await auditWcag22(page, `Expanded audio player at ${viewport.width}px`);

    await page.goto("/app/workspace", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Create project" }).click();
    await auditWcag22(page, `Project form at ${viewport.width}px`);

    await page.goto("/app/workspace/projects/responsive-project?workspaceId=workspace-1", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Delete project" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await auditWcag22(page, `Delete confirmation at ${viewport.width}px`, '[role="dialog"]');
    await page.keyboard.press("Escape");
  }
});
