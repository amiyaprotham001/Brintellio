import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { DocumentsDashboard } from "./documents-dashboard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  MockUploadXhr.latest = null;
  window.history.replaceState(null, "", "/");
});

const capabilities = {
  data: {
    maxFileSizeBytes: 100,
    duplicateBehavior: "reuse",
    formats: [{ mimeType: "text/plain", extensions: ["txt"], label: "Plain text" }],
  },
};

function documentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "doc-1",
    name: "notes.txt",
    mimeType: "text/plain",
    sizeBytes: 11,
    status: "failed",
    createdAt: "2026-12-01T10:00:00.000Z",
    failure: { message: "Text extraction could not decode this file." },
    actions: { retry: true, remove: true },
    ...overrides,
  };
}

function documentList(items: Record<string, unknown>[] = []) {
  return { data: items, page: { nextCursor: null } };
}

function httpResponse(payload: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function installFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

type EventListener = (event: Event) => void;

class MockUploadXhr {
  static latest: MockUploadXhr | null = null;
  uploadListeners = new Map<string, EventListener>();
  listeners = new Map<string, EventListener>();
  headers: Record<string, string> = {};
  method = "";
  url = "";
  body: Document | XMLHttpRequestBodyInit | null = null;
  status = 0;
  withCredentials = true;
  upload = { addEventListener: (type: string, listener: EventListener) => this.uploadListeners.set(type, listener) };

  constructor() { MockUploadXhr.latest = this; }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  addEventListener(type: string, listener: EventListener) { this.listeners.set(type, listener); }
  send(body: Document | XMLHttpRequestBodyInit | null) { this.body = body; }
  reportProgress(loaded: number, total: number) {
    const event = { lengthComputable: true, loaded, total } as ProgressEvent;
    this.uploadListeners.get("progress")?.(event as Event);
  }
  finish(status = 200) {
    this.status = status;
    this.listeners.get("load")?.(new Event("load"));
  }
  fail() { this.listeners.get("error")?.(new Event("error")); }
}

describe("documents dashboard", () => {
  it("does not report an empty account while a mocked document page has a continuation", async () => {
    installFetch(async (input) => String(input) === "/api/v1/documents/capabilities"
      ? httpResponse({}, 404)
      : httpResponse({ data: [], page: { nextCursor: "next" } }));
    render(<DocumentsDashboard />);
    expect(await screen.findByRole("button", { name: "Load more documents" })).toBeDefined();
    expect(screen.queryByText("No documents found")).toBeNull();
  });
  it("shows no assumed formats or upload action when capabilities are unavailable", async () => {
    installFetch(async (input) => String(input) === "/api/v1/documents/capabilities"
      ? httpResponse({ error: {} }, 404)
      : String(input) === "/api/v1/documents?" ? httpResponse(documentList()) : httpResponse({ error: {} }, 404));
    render(<DocumentsDashboard />);

    expect(await screen.findByText("Upload capabilities are not connected yet.")).toBeDefined();
    expect(screen.getByText(/No supported formats or size limits are assumed/)).toBeDefined();
    expect(screen.queryByText(/PDF, DOCX/)).toBeNull();
    expect((screen.getByLabelText("Choose one file or drag and drop here") as HTMLInputElement).disabled).toBe(true);
  });

  it("validates size and type against backend capabilities before upload", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => String(input) === "/api/v1/documents/capabilities"
      ? httpResponse(capabilities)
      : String(input) === "/api/v1/documents?" ? httpResponse(documentList()) : httpResponse({ error: {} }, 404));
    render(<DocumentsDashboard />);
    const fileInput = await screen.findByLabelText("Choose one file or drag and drop here") as HTMLInputElement;

    await user.upload(fileInput, new File(["x".repeat(101)], "large.txt", { type: "text/plain" }));
    expect(await screen.findByText("This file exceeds the backend limit of 100 B.")).toBeDefined();
    expect(fileInput.getAttribute("aria-invalid")).toBe("true");
    expect(fileInput.getAttribute("aria-describedby")).toContain("document-file-error");
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(true);

    const dropArea = screen.getByRole("group", { name: "Document drop area" });
    fireEvent.dragEnter(dropArea);
    expect(dropArea.className).toContain("ring-2");
    fireEvent.drop(dropArea, { dataTransfer: { files: [new File(["bad"], "mismatched.txt", { type: "application/octet-stream" })] } });
    expect(await screen.findByText("The file type does not match a format the document service reports as supported.")).toBeDefined();
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.drop(dropArea, { dataTransfer: { files: [new File(["one"], "one.txt"), new File(["two"], "two.txt")] } });
    expect(await screen.findByText("Upload one document at a time. Choose a single file and try again.")).toBeDefined();
  });

  it("uploads through only the server-issued private grant and waits for backend finalization", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_UPLOAD_ORIGINS", "https://storage.example");
    vi.stubGlobal("XMLHttpRequest", MockUploadXhr);
    let rows: Record<string, unknown>[] = [];
    let confirmFinalization!: () => void;
    const finalizationPending = new Promise<void>((resolve) => { confirmFinalization = resolve; });
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList(rows));
      if (url === "/api/v1/documents/upload" && init?.method === "POST") return httpResponse({ data: {
        id: "doc-1",
        uploadToken: "one-time-finalize-token",
        upload: { method: "PUT", url: "https://storage.example/signed-object", headers: { "content-type": "text/plain", "x-upload-token": "short-lived" }, expiresAt: new Date(Date.now() + 60_000).toISOString() },
      } }, 201);
      if (url === "/api/v1/documents/doc-1/complete-upload" && init?.method === "POST") {
        await finalizationPending;
        rows = [documentRow({ status: "queued", failure: null, actions: { retry: false, remove: true } })];
        return httpResponse({ data: { id: "doc-1", status: "queued" } }, 202);
      }
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentsDashboard />);

    const fileInput = await screen.findByLabelText("Choose one file or drag and drop here");
    await user.upload(fileInput, new File(["hello world"], "notes.txt", { type: "text/plain" }));
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    await waitFor(() => expect(MockUploadXhr.latest).not.toBeNull());
    const xhr = MockUploadXhr.latest as MockUploadXhr;
    expect(xhr.method).toBe("PUT");
    expect(xhr.url).toBe("https://storage.example/signed-object");
    expect(xhr.withCredentials).toBe(false);
    expect(xhr.body).toBeInstanceOf(File);
    expect(xhr.headers["x-upload-token"]).toBe("short-lived");
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/documents/upload")).toBe(true);
    expect(fetchMock.mock.calls.find(([input]) => String(input) === "/api/v1/documents?")?.[1]?.cache).toBe("no-store");

    await act(async () => xhr.reportProgress(5, 10));
    expect(screen.getByRole("progressbar", { name: "File upload progress" }).getAttribute("aria-valuenow")).toBe("50");
    await act(async () => xhr.finish(200));
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/documents/doc-1/complete-upload" && init?.method === "POST")).toBe(true));
    expect(screen.queryByText(/Upload finalized/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "notes.txt" })).toBeNull();
    expect((screen.getByRole("button", { name: "Uploading..." }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => confirmFinalization());
    expect(await screen.findByText("Upload finalized. Service-reported status: queued.")).toBeDefined();
    expect(await screen.findAllByText("Queued")).toHaveLength(2);
    expect(screen.queryByText(/Service-reported processing progress/)).toBeNull();
    expect(fetchMock.mock.calls.some(([input, init]) => String(input) === "/api/v1/documents/doc-1/complete-upload" && init?.method === "POST")).toBe(true);
  });

  it("keeps the document unprocessed after a transfer failure and supports retry", async () => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_UPLOAD_ORIGINS", "https://storage.example");
    vi.stubGlobal("XMLHttpRequest", MockUploadXhr);
    let grants = 0;
    let finalizations = 0;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList());
      if (url === "/api/v1/documents/upload" && init?.method === "POST") {
        grants += 1;
        return httpResponse({ data: {
          id: `doc-${grants}`,
          uploadToken: `token-${grants}`,
          upload: { method: "PUT", url: `https://storage.example/signed-${grants}`, headers: { "content-type": "text/plain" }, expiresAt: new Date(Date.now() + 60_000).toISOString() },
        } }, 201);
      }
      if (url === `/api/v1/documents/doc-${grants}/complete-upload` && init?.method === "POST") {
        finalizations += 1;
        return httpResponse({ data: { id: `doc-${grants}`, status: "queued" } }, 202);
      }
      return httpResponse({}, 404);
    });
    render(<DocumentsDashboard />);
    const fileInput = await screen.findByLabelText("Choose one file or drag and drop here");
    await user.upload(fileInput, new File(["synthetic document"], "retry.txt", { type: "text/plain" }));
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    await waitFor(() => expect(MockUploadXhr.latest).not.toBeNull());

    const firstTransfer = MockUploadXhr.latest as MockUploadXhr;
    await act(async () => firstTransfer.fail());
    expect((await screen.findByRole("alert")).textContent).toContain("private storage transfer was not confirmed");
    expect(finalizations).toBe(0);
    expect(screen.getByRole("button", { name: "Upload document" }).hasAttribute("disabled")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Upload document" }));
    await waitFor(() => expect(MockUploadXhr.latest).not.toBe(firstTransfer));
    const retryTransfer = MockUploadXhr.latest as MockUploadXhr;
    expect(retryTransfer.url).toBe("https://storage.example/signed-2");
    await act(async () => retryTransfer.finish(200));

    expect(await screen.findByText("Upload finalized. Service-reported status: queued.")).toBeDefined();
    expect(finalizations).toBe(1);
    expect(fetchMock.mock.calls.filter(([input, init]) => String(input) === "/api/v1/documents/upload" && init?.method === "POST")).toHaveLength(2);
  });

  it("reports duplicate outcomes without starting a storage transfer", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("XMLHttpRequest", MockUploadXhr);
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList());
      if (url === "/api/v1/documents/upload") return httpResponse({ error: { code: "DUPLICATE_DOCUMENT", existingDocumentId: "doc-existing" } }, 409);
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentsDashboard />);

    await user.upload(await screen.findByLabelText("Choose one file or drag and drop here"), new File(["hello"], "notes.txt", { type: "text/plain" }));
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    expect(await screen.findByText(/existing document doc-existing; no second copy was uploaded/)).toBeDefined();
    expect(MockUploadXhr.latest).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
  });

  it("refuses insecure or unconfigured upload destinations", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("XMLHttpRequest", MockUploadXhr);
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList());
      if (url === "/api/v1/documents/upload") return httpResponse({ data: {
        id: "doc-1",
        uploadToken: "token",
         upload: { method: "PUT", url: "https://unconfigured.example/public-file", headers: {}, expiresAt: new Date(Date.now() + 60_000).toISOString() },
      } }, 201);
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentsDashboard />);

    await user.upload(await screen.findByLabelText("Choose one file or drag and drop here"), new File(["hello"], "notes.txt", { type: "text/plain" }));
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    expect(await screen.findByText("The upload service returned incomplete or invalid instructions. No file transfer was started.")).toBeDefined();
    expect(MockUploadXhr.latest).toBeNull();
  });

  it("uses only advertised retry and remove actions and keeps asynchronous removals visible", async () => {
    const user = userEvent.setup();
    let row = documentRow();
    installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList([row]));
      if (url === "/api/v1/documents/doc-1/retry" && init?.method === "POST") {
        row = documentRow({ status: "queued", failure: null, actions: { retry: false, remove: true } });
        return httpResponse({ data: { id: "doc-1", status: "queued" } }, 202);
      }
      if (url === "/api/v1/documents/doc-1" && init?.method === "DELETE") {
        row = documentRow({ status: "delete_requested", failure: null, actions: { retry: false, remove: false } });
        return httpResponse({ data: { id: "doc-1", status: "delete_requested" } }, 202);
      }
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentsDashboard />);

    const document = await screen.findByRole("heading", { name: "notes.txt" });
    expect(document).toBeDefined();
    expect(screen.getByText("The document service reported a processing failure. Details are not available here.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Retry processing" }));
    expect(await screen.findByText("Retry accepted. Service-reported status: queued.")).toBeDefined();
    expect(await screen.findAllByText("Queued")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Retry processing" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Remove" }));
    await user.click(screen.getByRole("button", { name: "Remove document" }));
    expect(await screen.findByText("Removal requested. The document remains listed until the service confirms deletion.")).toBeDefined();
    expect(await screen.findAllByText("Removal requested")).toHaveLength(2);
  });

  it("supports server-side search, status and MIME filters", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList());
      if (url === "/api/v1/documents?q=notes&status=ready&mimeType=text%2Fplain") return httpResponse(documentList([documentRow({ status: "ready", actions: { retry: false, remove: false } })]));
      return httpResponse({ error: {} }, 404);
    });
    render(<DocumentsDashboard />);

    await user.type(await screen.findByPlaceholderText("Name or project"), "notes");
    await user.selectOptions(screen.getByLabelText("Processing status"), "ready");
    await user.type(screen.getByPlaceholderText("e.g. application/pdf"), "text/plain");
    await user.click(screen.getByRole("button", { name: "Filter documents" }));
    expect(await screen.findByRole("heading", { name: "notes.txt" })).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/documents?q=notes&status=ready&mimeType=text%2Fplain")).toBe(true);
  });

  it("keeps loaded documents visible and retries a failed later page", async () => {
    const user = userEvent.setup();
    let nextPageAttempts = 0;
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url.includes("cursor=next")) {
        nextPageAttempts += 1;
        if (nextPageAttempts === 1) return httpResponse({}, 500);
        return httpResponse({ data: [documentRow({ id: "doc-2", name: "second.txt" })], page: { nextCursor: null } });
      }
      return httpResponse({ data: [documentRow()], page: { nextCursor: "next" } });
    });
    render(<DocumentsDashboard />);

    expect(await screen.findByRole("heading", { name: "notes.txt" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Load more documents" }));
    expect((await screen.findByText(/The next page could not be loaded/)).textContent).toContain("The next page could not be loaded");
    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Retry loading documents" }));
    expect(await screen.findByRole("heading", { name: "second.txt" })).toBeDefined();
  });

  it("disables upload during capability refresh and revalidates the retained selection", async () => {
    const user = userEvent.setup();
    let resolveRefresh: (response: ReturnType<typeof httpResponse>) => void = () => {};
    let capabilityCalls = 0;
    const fetchMock = installFetch(async (input) => {
      if (String(input) === "/api/v1/documents/capabilities") {
        capabilityCalls += 1;
        if (capabilityCalls === 1) return httpResponse(capabilities);
        return new Promise((resolve) => { resolveRefresh = resolve; });
      }
      return httpResponse(documentList());
    });
    render(<DocumentsDashboard />);
    const fileInput = await screen.findByLabelText("Choose one file or drag and drop here") as HTMLInputElement;
    await user.upload(fileInput, new File(["hello"], "notes.txt", { type: "text/plain" }));
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(false);

    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(fileInput.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Service-supported formats")).toBeNull();
    await act(async () => resolveRefresh(httpResponse({ data: { ...capabilities.data, maxFileSizeBytes: 2 } })));
    expect(await screen.findByText("This file exceeds the backend limit of 2 B.")).toBeDefined();
    expect(screen.getByText("notes.txt")).toBeDefined();
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/documents/upload")).toBe(false);
  });

  it.each(["session", "network", "invalid response"])("treats %s finalization as an unknown outcome", async (failure) => {
    const user = userEvent.setup();
    vi.stubEnv("NEXT_PUBLIC_UPLOAD_ORIGINS", "https://storage.example");
    vi.stubGlobal("XMLHttpRequest", MockUploadXhr);
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/documents?") return httpResponse(documentList());
      if (url === "/api/v1/documents/upload") return httpResponse({ data: {
        id: "doc-1", uploadToken: "token", upload: { method: "PUT", url: "https://storage.example/object", headers: {}, expiresAt: new Date(Date.now() + 60_000).toISOString() },
      } }, 201);
      if (url === "/api/v1/documents/doc-1/complete-upload") {
        if (failure === "network") throw new Error("network error");
        return failure === "session" ? httpResponse({}, 401) : httpResponse({ data: { id: "doc-1", status: "" } }, 202);
      }
      return httpResponse({}, 404);
    });
    render(<DocumentsDashboard />);
    const input = await screen.findByLabelText("Choose one file or drag and drop here") as HTMLInputElement;
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    await user.upload(input, file);
    await user.click(screen.getByRole("button", { name: "Upload document" }));
    await waitFor(() => expect(MockUploadXhr.latest).not.toBeNull());
    await act(async () => (MockUploadXhr.latest as MockUploadXhr).finish());

    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("finalization outcome is unknown");
    expect(error.textContent).toContain("Document ID: doc-1");
    expect(input.getAttribute("aria-describedby")).toContain("document-upload-error");
    expect(screen.getByText("notes.txt")).toBeDefined();
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => String(input) === "/api/v1/documents?").length).toBeGreaterThanOrEqual(2));
    await user.upload(input, file);
    expect((screen.getByRole("button", { name: "Upload document" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("repeatedly polls active service states and stops when they become terminal", async () => {
    let status = "processing";
    const fetchMock = installFetch(async (input) => String(input) === "/api/v1/documents/capabilities"
      ? httpResponse(capabilities)
      : httpResponse(documentList([documentRow({ status, failure: null, actions: { retry: false, remove: false } })])));
    render(<DocumentsDashboard />);
    await screen.findByRole("heading", { name: "notes.txt" });
    expect(screen.getByText(/Created /)).toBeDefined();
    const listCalls = () => fetchMock.mock.calls.filter(([input]) => String(input) === "/api/v1/documents?").length;
    vi.useFakeTimers();
    // The first timer was scheduled before fake timers were installed, so trigger a fresh list load.
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await act(async () => {});
    const initialCalls = listCalls();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(listCalls()).toBe(initialCalls + 1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(listCalls()).toBe(initialCalls + 2);
    status = "ready";
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getAllByText("Ready")).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(listCalls()).toBe(initialCalls + 3);
  });

  it("checks one loaded page per interval and preserves other pages and their cursor", async () => {
    window.history.replaceState(null, "", "/?page=2");
    vi.useFakeTimers();
    let firstCalls = 0;
    let secondCalls = 0;
    const fetchMock = installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url.includes("cursor=third")) return httpResponse(documentList([documentRow({ id: "doc-3", name: "third.txt", status: "ready", actions: {} })]));
      if (url.includes("cursor=next")) {
        secondCalls += 1;
        return httpResponse({ data: [documentRow({ id: "doc-2", name: "second.txt", status: secondCalls > 1 ? "ready" : "processing", failure: null, actions: {} })], page: { nextCursor: "third" } });
      }
      firstCalls += 1;
      return httpResponse({ data: [documentRow({ status: firstCalls > 1 ? "ready" : "processing", failure: null, actions: {} })], page: { nextCursor: "next" } });
    });
    await act(async () => { render(<DocumentsDashboard />); });
    expect(firstCalls).toBe(1);
    expect(secondCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(firstCalls).toBe(2);
    expect(secondCalls).toBe(1);
    expect(screen.getByRole("heading", { name: "second.txt" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Load more documents" })).toBeDefined();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(firstCalls).toBe(2);
    expect(secondCalls).toBe(2);
    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "second.txt" })).toBeDefined();
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(fetchMock.mock.calls.filter(([input]) => String(input).startsWith("/api/v1/documents?")).length).toBe(4);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Load more documents" })); });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes("cursor=third"))).toBe(true);
    expect(screen.getByRole("heading", { name: "third.txt" })).toBeDefined();
  });

  it("retains last reported rows when a polled page changes membership", async () => {
    vi.useFakeTimers();
    let calls = 0;
    installFetch(async (input) => {
      if (String(input) === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      calls += 1;
      return httpResponse(calls === 1
        ? { data: [documentRow({ status: "processing", failure: null, actions: {} })], page: { nextCursor: "next" } }
        : documentList([documentRow({ id: "new", name: "new.txt", status: "ready", actions: {} })]));
    });
    await act(async () => { render(<DocumentsDashboard />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "new.txt" })).toBeNull();
    expect(screen.getByText(/moved or missing documents may require a full refresh/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Load more documents" })).toBeDefined();
  });

  it("ignores a late poll after a full refresh", async () => {
    vi.useFakeTimers();
    let calls = 0;
    let resolvePoll!: (response: ReturnType<typeof httpResponse>) => void;
    installFetch(async (input) => {
      if (String(input) === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      calls += 1;
      if (calls === 2) return new Promise((resolve) => { resolvePoll = resolve; });
      return httpResponse(documentList([documentRow({ status: calls === 1 ? "processing" : "ready", failure: null, actions: {} })]));
    });
    await act(async () => { render(<DocumentsDashboard />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh" })); });
    expect(screen.getAllByText("Ready")).toHaveLength(2);
    await act(async () => { resolvePoll(httpResponse(documentList([documentRow({ status: "processing", failure: null, actions: {} })]))); });
    expect(screen.getAllByText("Ready")).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(calls).toBe(3);
  });

  it("ignores a late poll after changing filters", async () => {
    vi.useFakeTimers();
    let initialCalls = 0;
    let resolvePoll!: (response: ReturnType<typeof httpResponse>) => void;
    installFetch(async (input) => {
      const url = String(input);
      if (url === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      if (url.includes("status=ready")) return httpResponse(documentList([documentRow({ id: "other", name: "filtered.txt", status: "ready", actions: {} })]));
      initialCalls += 1;
      if (initialCalls === 2) return new Promise((resolve) => { resolvePoll = resolve; });
      return httpResponse(documentList([documentRow({ status: "processing", failure: null, actions: {} })]));
    });
    await act(async () => { render(<DocumentsDashboard />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    await act(async () => {
      window.history.pushState(null, "", "/?status=ready");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByRole("heading", { name: "filtered.txt" })).toBeDefined();
    await act(async () => { resolvePoll(httpResponse(documentList([documentRow({ status: "ready", actions: {} })]))); });
    expect(screen.getByRole("heading", { name: "filtered.txt" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "notes.txt" })).toBeNull();
  });

  it("retains the list and keyboard focus during a refresh and allows retry after failure", async () => {
    const user = userEvent.setup();
    let listCalls = 0;
    let finishRefresh: (response: ReturnType<typeof httpResponse>) => void = () => {};
    installFetch(async (input) => {
      if (String(input) === "/api/v1/documents/capabilities") return httpResponse(capabilities);
      listCalls += 1;
      if (listCalls === 2) return new Promise((resolve) => { finishRefresh = resolve; });
      return httpResponse(documentList([documentRow({ status: "processing", actions: { retry: false, remove: false } })]));
    });
    render(<DocumentsDashboard />);
    await screen.findByRole("heading", { name: "notes.txt" });
    const open = screen.getByRole("link", { name: "Open" });
    open.focus();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeDefined();
    expect(document.activeElement).toBe(open);

    await act(async () => finishRefresh(httpResponse({}, 500)));
    expect(await screen.findByText(/The document list could not be refreshed/)).toBeDefined();
    expect(screen.getByRole("heading", { name: "notes.txt" })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Retry loading documents" }));
    await waitFor(() => expect(listCalls).toBe(3));
    expect(screen.queryByText(/The document list could not be refreshed/)).toBeNull();
  });
});
