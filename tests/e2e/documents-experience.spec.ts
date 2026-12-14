import { expect, test, type Page } from "@playwright/test";
import axe from "axe-core";
import { mockSessionCookie } from "./test-session";

// A small, synthetic PDF exercises the real PDF.js worker without a private fixture.
function samplePdf(pageCount: number) {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pageCount} /Kids [${Array.from({ length: pageCount }, (_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (let i = 1; i <= pageCount; i++) {
    const content = `BT /F1 20 Tf 72 720 Td (Synthetic document page ${i}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + (i - 1) * 2} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
  }
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

async function installApis(page: Page) {
  await page.context().addCookies([{ name: "sb-127-auth-token", value: mockSessionCookie(), url: "http://127.0.0.1:3101", httpOnly: true, sameSite: "Lax" }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const pdf = samplePdf(20);
  const document = { id: "sample", name: "Synthetic report.pdf", mimeType: "application/pdf", sizeBytes: pdf.length, status: "ready", createdAt: "2026-12-01T10:00:00Z" };
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/documents/capabilities") return route.fulfill({ status: 404, json: { error: {} } });
    if (url.pathname === "/api/v1/documents") return route.fulfill({ status: 200, json: { data: [document], page: { nextCursor: null } } });
    if (url.pathname === "/api/v1/documents/sample/viewer") {
      const number = Number(url.searchParams.get("page") || 1);
      return route.fulfill({ status: 200, json: { data: { document, viewer: { type: "pdf", pageNumber: number, pageCount: 20, pageReference: `Page ${number}`, contentUrl: "/api/v1/documents/sample/content" }, capabilities: { zoom: true, fitToWidth: true, search: true, textSelection: true, download: false } } } });
    }
    if (url.pathname === "/api/v1/documents/sample/content") return route.fulfill({ status: 200, contentType: "application/pdf", headers: { "Cache-Control": "no-store", "Accept-Ranges": "bytes" }, body: pdf });
    if (url.pathname === "/api/v1/documents/sample/search") return route.fulfill({ status: 200, json: { data: { matches: [{ pageNumber: 4, snippet: "A returned search excerpt" }] } } });
    if (url.pathname === "/api/v1/documents/sample/chat" && request.method() === "GET") return route.fulfill({ status: 200, json: { data: { documentId: "sample", capabilities: { enabled: true, history: false, streaming: false }, conversations: [] } } });
    if (url.pathname === "/api/v1/documents/sample/chat" && request.method() === "POST") return route.fulfill({ status: 200, json: { data: { documentId: "sample", conversationId: "sample-thread", assistantMessage: { id: "sample-answer", role: "assistant", content: "A returned answer.", citations: [{ documentId: "sample", pageNumber: 3, excerpt: "Synthetic document page 3" }, { documentId: "different-document", pageNumber: 1 }] } } } });
    return route.fulfill({ status: 404, json: { error: {} } });
  });
}

for (const width of [375, 768, 1440]) {
  test(`document workspace loads a real synthetic PDF at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await installApis(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app/documents/sample", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Synthetic report.pdf" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Synthetic document page 1", { exact: true })).toBeAttached({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Document content" }).locator("canvas")).toHaveCount(1);
    await page.getByRole("button", { name: "Next page" }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("2");
    await expect(page.getByText("Synthetic document page 2", { exact: true })).toBeAttached({ timeout: 20_000 });
    await expect(page.getByRole("region", { name: "Document content" }).locator("canvas")).toHaveCount(1);
    await page.getByRole("button", { name: "Zoom in" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("125%", { exact: true })).toBeVisible();
    if (width < 1024) await page.getByRole("button", { name: "Document context" }).click();
    await page.getByRole("searchbox", { name: "Search within document" }).fill("sample");
    await page.getByRole("button", { name: "Search document" }).click();
    await page.getByRole("button", { name: /A returned search excerpt/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("4");
    await expect(page.getByText("Synthetic document page 4", { exact: true })).toBeAttached({ timeout: 20_000 });
    if (width < 1024) await page.getByRole("button", { name: "Document context" }).click();
    await page.getByRole("textbox", { name: "Your question" }).fill("What is on the third page?");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(page.getByText("A returned answer.")).toBeVisible();
    await expect(page.getByText(/Some citations were omitted/)).toBeVisible();
    const citation = page.getByRole("button", { name: "Open page 3 in this document" });
    await citation.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("3");
    await expect(page.getByText("Synthetic document page 3", { exact: true })).toBeAttached({ timeout: 20_000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`document-reader-${width}.png`), fullPage: true });
    if (width === 1440) {
      await page.addScriptTag({ content: axe.source });
      const violations = await page.evaluate(async () => (await (window as unknown as { axe: typeof axe }).axe.run(document.querySelector("main") ?? document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map(({ target }) => target) })));
      expect(violations).toEqual([]);
    }
  });
}

test("unavailable upload capabilities never enable file selection", async ({ page }) => {
  await installApis(page);
  await page.goto("/app/documents", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Upload capabilities are not connected yet.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Choose one file or drag and drop here")).toBeDisabled();
  await expect(page.getByText("Synthetic report.pdf")).toBeVisible();
});
