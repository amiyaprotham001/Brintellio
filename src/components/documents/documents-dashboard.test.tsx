import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentsDashboard } from "./documents-dashboard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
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
  vi.stubGlobal("fetch", fetchMock);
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
    expect((await screen.findByRole("alert")).textContent).toContain("private storage transfer failed");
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
    expect(await screen.findByText("The upload service returned incomplete or invalid instructions. No upload was started.")).toBeDefined();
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
});
