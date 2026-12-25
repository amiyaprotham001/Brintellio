import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDocument } from "pdfjs-dist/build/pdf.min.mjs";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { DocumentViewer } from "./document-viewer";
import { parseDocumentSearch, parseDocumentViewer, safeDocumentResourceUrl } from "@/lib/documents/viewer-contract";

vi.mock("pdfjs-dist/build/pdf.min.mjs", () => ({ GlobalWorkerOptions: { workerSrc: "" }, getDocument: vi.fn() }));

beforeEach(() => window.history.replaceState(null, "", "/app/documents/doc-1"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.mocked(getDocument).mockReset();
});

function textViewer(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      document: { id: "doc-1", name: "Regional report.txt", mimeType: "text/plain", sizeBytes: 4096, status: "ready", createdAt: "2026-12-01T10:00:00.000Z" },
      viewer: { type: "text", pageNumber: 1, pageCount: 2, pageReference: "Page 1", text: "First page content", unsupportedReason: null },
      capabilities: { zoom: true, fitToWidth: true, search: true, textSelection: true, download: true },
      downloadUrl: "/api/v1/documents/doc-1/download",
      download: { filename: "regional-report.txt" },
      ...overrides,
    },
  };
}

function httpResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

describe("document viewer", () => {
  it("accepts only same-origin authorized content streams and keeps actions permission-gated", () => {
    vi.stubEnv("NEXT_PUBLIC_UPLOAD_ORIGINS", "https://storage.example");
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-1/content", "doc-1", "https://app.example")).toBe("https://app.example/api/v1/documents/doc-1/content");
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-2/content", "doc-1", "https://app.example")).toBeNull();
    expect(safeDocumentResourceUrl("https://storage.example/private.pdf", "doc-1", "https://app.example")).toBeNull();
    expect(safeDocumentResourceUrl("https://storage.example/signed-download", "doc-1", "https://app.example", true)).toBe("https://storage.example/signed-download");
    expect(safeDocumentResourceUrl("javascript:alert(1)", "doc-1", "https://app.example", true)).toBeNull();
    expect(safeDocumentResourceUrl("https://app.example/api/v1/documents/doc-1/content?token=abc", "doc-1", "https://app.example")).toBe("https://app.example/api/v1/documents/doc-1/content?token=abc");
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-1/../doc-2/content", "doc-1", "https://app.example", true)).toBeNull();
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-1/%2e%2e/doc-2/content", "doc-1", "https://app.example", true)).toBeNull();
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-1/%2f..%2fdoc-2/content", "doc-1", "https://app.example", true)).toBeNull();
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-1/%252f..%252fdoc-2/content", "doc-1", "https://app.example", true)).toBeNull();
    expect(safeDocumentResourceUrl("https://app.example/other/private", "doc-1", "https://app.example", true)).toBeNull();
    expect(safeDocumentResourceUrl("/api/v1/documents/doc-1/\\../doc-2/content", "doc-1", "https://app.example", true)).toBeNull();

    const unsafePdf = parseDocumentViewer({ data: {
      document: { id: "doc-1", name: "report.pdf", mimeType: "application/pdf", sizeBytes: 10, status: "ready", createdAt: "2026-12-01T10:00:00.000Z" },
      viewer: { type: "pdf", pageNumber: 1, pageCount: 1, contentUrl: "https://storage.example/public.pdf" },
      capabilities: { zoom: true, fitToWidth: true, search: true, textSelection: true, download: false },
    } }, "doc-1", "https://app.example");
    expect(unsafePdf?.viewer.type).toBe("unsupported");
    expect(unsafePdf?.download).toBeNull();

    const parsed = parseDocumentViewer(textViewer({ capabilities: { zoom: false, fitToWidth: false, search: false, textSelection: false, download: false }, downloadUrl: "https://storage.example/public.pdf" }), "doc-1", "https://app.example");
    expect(parsed?.download).toBeNull();
    expect(parsed?.capabilities.search).toBe(false);
  });

  it("rejects external private download URLs unless their storage origin is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_UPLOAD_ORIGINS", "");
    expect(safeDocumentResourceUrl("https://untrusted.example/private-file", "doc-1", "https://app.example", true)).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_UPLOAD_ORIGINS", "https://storage.example");
    expect(safeDocumentResourceUrl("https://storage.example/signed-download", "doc-1", "https://app.example", true)).toBe("https://storage.example/signed-download");
  });

  it("renders metadata, page references, zoom, fit-width, search and authorized download controls", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/doc-1/viewer?page=1") return httpResponse(textViewer());
      if (url === "/api/v1/documents/doc-1/viewer?page=2") return httpResponse(textViewer({ viewer: { type: "text", pageNumber: 2, pageCount: 2, pageReference: "Page 2", text: "Second page content", unsupportedReason: null } }));
      if (url === "/api/v1/documents/doc-1/search?q=budget") return httpResponse({ data: { matches: [{ pageNumber: 2, pageReference: "Page 2, paragraph 4", snippet: "Budget allocations increased." }] } });
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);

    expect(await screen.findByRole("heading", { name: "Regional report.txt" })).toBeDefined();
    expect(screen.getByText("4.0 KB")).toBeDefined();
    expect(screen.getByText("Current page · Page 1")).toBeDefined();
    expect(screen.getByText("First page content")).toBeDefined();
    expect(screen.getByRole("link", { name: "Download" }).getAttribute("href")).toBe(`${window.location.origin}/api/v1/documents/doc-1/download`);
    expect(screen.getByRole("link", { name: "Open notes" }).getAttribute("href")).toBe("/app/notes?resourceType=document&resourceId=doc-1&pageNumber=1&pageReference=Page%201");
    expect(screen.getByRole("group", { name: "Page navigation" })).toBeDefined();
    expect(screen.getByRole("group", { name: "Zoom controls" })).toBeDefined();
    expect(screen.getByRole("region", { name: "Document content" }).className).toContain("overflow-hidden");
    expect(fetchMock.mock.calls.find(([input]) => String(input) === "/api/v1/documents/doc-1/viewer?page=1")?.[1]?.cache).toBe("no-store");

    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByText("125%")).toBeDefined();
    const fitButton = screen.getByRole("button", { name: "Fit to width" });
    expect(fitButton.getAttribute("aria-pressed")).toBe("true");
    await user.click(fitButton);
    expect(fitButton.getAttribute("aria-pressed")).toBe("false");

    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("Second page content")).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/documents/doc-1/viewer?page=2")).toBe(true);

    await user.type(screen.getByRole("searchbox", { name: "Search within document" }), "budget");
    await user.click(screen.getByRole("button", { name: "Search document" }));
    expect(await screen.findByText("Budget allocations increased.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: /Page 2, paragraph 4/ }));
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/documents/doc-1/search?q=budget")).toBe(true);
  });

  it("switches mobile panels and returns to the reader when opening a search result", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => {
      const url = String(input);
      if (url.includes("/viewer?page=2")) return httpResponse(textViewer({ viewer: { type: "text", pageNumber: 2, pageCount: 2, pageReference: "Page 2", text: "Second page content" } }));
      if (url.includes("/viewer?page=1")) return httpResponse(textViewer());
      if (url.includes("/search?")) return httpResponse({ data: { matches: [{ pageNumber: 2, snippet: "Matching passage" }] } });
      return httpResponse({}, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);
    await screen.findByText("First page content");
    const reader = screen.getByRole("button", { name: "Reader" });
    const context = screen.getByRole("button", { name: "Document context" });
    const readerPanel = document.getElementById("document-reader-panel")!;
    const contextPanel = document.getElementById("document-context-panel")!;
    expect(reader.getAttribute("aria-pressed")).toBe("true");
    expect(contextPanel.className).toContain("hidden lg:block");
    await user.click(context);
    expect(context.getAttribute("aria-pressed")).toBe("true");
    expect(readerPanel.className).toContain("hidden lg:block");
    await user.type(screen.getByRole("searchbox", { name: "Search within document" }), "passage");
    await user.click(screen.getByRole("button", { name: "Search document" }));
    await user.click(await screen.findByRole("button", { name: /Matching passage/ }));
    expect(reader.getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByText("Second page content")).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("page")).toBe("2");
  });

  it("hides the old page reference while the requested page is loading", async () => {
    const user = userEvent.setup();
    let finishPage: ((value: unknown) => void) | undefined;
    installFetch(async (input) => {
      if (String(input).includes("viewer?page=1")) return httpResponse(textViewer());
      if (String(input).includes("viewer?page=2")) return new Promise((resolve) => { finishPage = resolve; });
      return httpResponse({}, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);
    await screen.findByText("First page content");
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.queryByText("First page content")).toBeNull();
    expect(screen.queryByText("Current page · Page 1")).toBeNull();
    expect(screen.getByRole("link", { name: "Open notes" }).getAttribute("href")).toBe("/app/notes?resourceType=document&resourceId=doc-1&pageNumber=2");
    await act(async () => finishPage?.(httpResponse(textViewer({ viewer: { type: "text", pageNumber: 2, pageCount: 2, pageReference: "Page 2", text: "Second page content" } }))));
    expect(await screen.findByText("Second page content")).toBeDefined();
  });

  it("opens a chat citation in the reader and restores mobile focus", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    installFetch(async (input, init) => {
      const url = String(input);
      if (url.includes("viewer?page=1")) return httpResponse(textViewer());
      if (url.includes("viewer?page=2")) return httpResponse(textViewer({ viewer: { type: "text", pageNumber: 2, pageCount: 2, text: "Citation page" } }));
      if (url.endsWith("/chat") && init?.method === "POST") return httpResponse({ data: { documentId: "doc-1", conversationId: "conversation-1", assistantMessage: { id: "answer-1", role: "assistant", content: "See the source.", citations: [{ documentId: "doc-1", pageNumber: 2 }] } } });
      if (url.endsWith("/chat")) return httpResponse({ data: { documentId: "doc-1", capabilities: { enabled: true, history: false, streaming: false } } });
      return httpResponse({}, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);
    await screen.findByText("First page content");
    await user.click(screen.getByRole("button", { name: "Document context" }));
    await user.type(await screen.findByRole("textbox", { name: "Your question" }), "Where is the source?");
    await user.click(screen.getByRole("button", { name: "Send question" }));
    await user.click(await screen.findByRole("button", { name: "Open page 2 in this document" }));
    const reader = screen.getByRole("button", { name: "Reader" });
    expect(reader.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(reader);
    expect(await screen.findByText("Citation page")).toBeDefined();
  });

  it("corrects the URL when the PDF has fewer pages than the service reported", async () => {
    window.history.replaceState(null, "", "/app/documents/doc-1?page=5");
    vi.mocked(getDocument).mockReturnValue({ promise: Promise.resolve({ numPages: 2 }), destroy: vi.fn() } as never);
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url.includes("/viewer?")) {
        const page = Number(new URL(url, window.location.origin).searchParams.get("page"));
        return httpResponse(textViewer({ viewer: { type: "pdf", pageNumber: page, pageCount: 5, contentUrl: "/api/v1/documents/doc-1/content" } }));
      }
      return httpResponse({}, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);
    await waitFor(() => expect(window.location.search).toBe("?page=2"));
    await waitFor(() => expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/viewer?page=2"))).toBe(true));
    expect(await screen.findByText("Page 2 of 2")).toBeDefined();
  });

  it("loads a directly linked page and restores page state with browser Back and Forward", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/app/documents/doc-1?page=2");
    const fetchMock = installFetch(async (input) => {
      const page = new URL(String(input), window.location.origin).searchParams.get("page");
      return httpResponse(textViewer({ viewer: {
        type: "text",
        pageNumber: Number(page),
        pageCount: 2,
        pageReference: `Page ${page}`,
        text: Number(page) === 2 ? "Second page content" : "First page content",
        unsupportedReason: null,
      } }));
    });
    render(<DocumentViewer documentId="doc-1" />);

    expect(await screen.findByText("Second page content")).toBeDefined();
    expect(new URLSearchParams(window.location.search).get("page")).toBe("2");
    await user.click(screen.getByRole("button", { name: "Previous page" }));
    expect(await screen.findByText("First page content")).toBeDefined();
    expect(window.location.search).toBe("");

    window.history.back();
    expect(await screen.findByText("Second page content")).toBeDefined();
    window.history.forward();
    expect(await screen.findByText("First page content")).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("?page=2"))).toBe(true);
  });

  it("shows unsupported preview and missing page content without adding unsupported controls", async () => {
    installFetch(async () => httpResponse({ data: {
      document: { id: "doc-1", name: "archive.bin", mimeType: "application/octet-stream", sizeBytes: 900, status: "ready", createdAt: "2026-12-01T10:00:00.000Z" },
      viewer: { type: "application/octet-stream", unsupportedReason: "No preview adapter is configured." },
      capabilities: { zoom: false, fitToWidth: false, search: false, textSelection: false, download: false },
    } }));
    render(<DocumentViewer documentId="doc-1" />);
    expect(await screen.findByRole("heading", { name: "Preview unavailable" })).toBeDefined();
    expect(screen.getByText("No preview adapter is configured.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Fit to width" })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("link", { name: "Download" })).toBeNull();
  });

  it("explains missing text on a page and provides download only when authorized", async () => {
    installFetch(async () => httpResponse(textViewer({ viewer: { type: "text", pageNumber: 1, pageCount: 1, pageReference: "Sheet 1", text: null }, capabilities: { zoom: true, fitToWidth: true, search: false, textSelection: true, download: true } })));
    render(<DocumentViewer documentId="doc-1" />);
    expect(await screen.findByText("No page text was returned for this reference.")).toBeDefined();
    expect(screen.getByText("Page 1 of 1")).toBeDefined();
    expect(screen.getByRole("link", { name: "Download" })).toBeDefined();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("does not reveal whether a private document exists after denied retrieval", async () => {
    installFetch(async () => httpResponse({ error: {} }, 403));
    render(<DocumentViewer documentId="private-id" />);
    expect(await screen.findByText("This document could not be found or you do not have permission to view it.")).toBeDefined();
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Regional report.txt" })).toBeNull());
  });

  it("does not expose search results pointing outside the known document pages", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/doc-1/viewer?page=1") return httpResponse(textViewer());
      if (url === "/api/v1/documents/doc-1/search?q=outside") return httpResponse({ data: { matches: [{ pageNumber: 3, pageReference: "Page 3", snippet: "Out-of-range result" }] } });
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);

    await user.type(await screen.findByRole("searchbox", { name: "Search within document" }), "outside");
    await user.click(screen.getByRole("button", { name: "Search document" }));
    expect(await screen.findByText(/invalid page references/)).toBeDefined();
    expect(screen.queryByText("Out-of-range result")).toBeNull();
    expect(parseDocumentSearch({ data: { matches: [{ pageNumber: 3, snippet: "out" }] } }, 2)).toBeNull();
  });

  it("aborts document-scoped searches when navigating to another private file", async () => {
    const user = userEvent.setup();
    let resolveSearch: (() => void) | undefined;
    let searchSignal: AbortSignal | undefined;
    installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/documents/doc-1/viewer?page=1") return httpResponse(textViewer());
      if (url === "/api/v1/documents/doc-2/viewer?page=1") return httpResponse(textViewer({ document: { id: "doc-2", name: "Private second file.txt", mimeType: "text/plain", sizeBytes: 5, status: "ready", createdAt: "2026-12-01T10:00:00.000Z" } }));
      if (url === "/api/v1/documents/doc-1/search?q=private") {
        searchSignal = init?.signal as AbortSignal;
        return new Promise((resolve) => { resolveSearch = () => resolve(httpResponse({ data: { matches: [{ pageNumber: 1, snippet: "Stale private result" }] } })); });
      }
      return httpResponse({ error: {} }, 404);
    });
    const page = render(<DocumentViewer documentId="doc-1" />);
    await user.type(await screen.findByRole("searchbox", { name: "Search within document" }), "private");
    await user.click(screen.getByRole("button", { name: "Search document" }));
    await waitFor(() => expect(resolveSearch).toBeDefined());

    page.rerender(<DocumentViewer documentId="doc-2" />);
    expect(await screen.findByRole("heading", { name: "Private second file.txt" })).toBeDefined();
    expect(searchSignal?.aborted).toBe(true);
    await act(async () => resolveSearch?.());
    expect(screen.queryByText("Stale private result")).toBeNull();
  });

  it("removes private content after an expired-session page request and can retry that page", async () => {
    const user = userEvent.setup();
    let pageTwoAttempts = 0;
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/doc-1/viewer?page=1") return httpResponse(textViewer());
      if (url === "/api/v1/documents/doc-1/viewer?page=2") {
        pageTwoAttempts += 1;
        if (pageTwoAttempts === 1) return httpResponse({}, 401);
        return httpResponse(textViewer({ viewer: { type: "text", pageNumber: 2, pageCount: 2, pageReference: "Page 2", text: "Recovered second-page content", unsupportedReason: null } }));
      }
      return httpResponse({}, 404);
    });
    render(<DocumentViewer documentId="doc-1" />);

    expect(await screen.findByText("First page content")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect((await screen.findByRole("alert")).textContent).toContain("session could not be verified");
    expect(screen.queryByText("First page content")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Retry retrieval" }));
    expect(await screen.findByText("Recovered second-page content")).toBeDefined();
    expect(pageTwoAttempts).toBe(2);
  });
});
