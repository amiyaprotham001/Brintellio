import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocument } from "pdfjs-dist/build/pdf.min.mjs";
import { PdfDocumentView } from "./pdf-document-view";

vi.mock("pdfjs-dist/build/pdf.min.mjs", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: vi.fn(),
  TextLayer: class {
    constructor({ container }: { container: HTMLElement }) {
      this.container = container;
    }
    container: HTMLElement;
    render() {
      this.container.textContent = "Accessible extracted PDF text";
      return Promise.resolve();
    }
    cancel() {}
  },
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.mocked(getDocument).mockReset();
});

describe("PDF document view", () => {
  it("keeps extracted page text accessible when text selection is disabled", async () => {
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 500 * scale, height: 700 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
      getTextContent: async () => ({ items: [] }),
    };
    const pdf = { numPages: 1, getPage: async () => page };
    vi.mocked(getDocument).mockReturnValue({
      promise: Promise.resolve(pdf),
      destroy: vi.fn(),
    } as never);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: vi.fn() } as never);

    render(<PdfDocumentView url="/authorized.pdf" pageNumber={1} zoom={1} fitToWidth={false} textSelection={false} onPageCount={vi.fn()} />);

    const pageText = await screen.findByRole("document", { name: "Text content for PDF page 1" });
    expect(pageText.textContent).toBe("Accessible extracted PDF text");
    expect(pageText.className).toContain("select-none");
    expect(pageText.getAttribute("aria-hidden")).toBeNull();
  });

  it("does not present the previous canvas as the requested page while rendering or after failure", async () => {
    let rejectPage: ((error: Error) => void) | undefined;
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 500 * scale, height: 700 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
      getTextContent: async () => ({ items: [] }),
    };
    const pdf = { numPages: 2, getPage: (number: number) => number === 1 ? Promise.resolve(page) : new Promise((_, reject) => { rejectPage = reject; }) };
    vi.mocked(getDocument).mockReturnValue({ promise: Promise.resolve(pdf), destroy: vi.fn() } as never);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: vi.fn() } as never);
    const onPageCount = vi.fn();
    const view = render(<PdfDocumentView url="/authorized.pdf" pageNumber={1} zoom={1} fitToWidth={false} textSelection onPageCount={onPageCount} />);
    expect(await screen.findByRole("document", { name: "Text content for PDF page 1" })).toBeDefined();
    view.rerender(<PdfDocumentView url="/authorized.pdf" pageNumber={2} zoom={1} fitToWidth={false} textSelection onPageCount={onPageCount} />);
    expect(screen.getByRole("status").textContent).toContain("Rendering page 2");
    expect(screen.queryByRole("document", { name: "Text content for PDF page 2" })).toBeNull();
    await act(async () => rejectPage?.(new Error("bad page")));
    expect((await screen.findByRole("alert")).textContent).toContain("could not be rendered");
    expect(screen.queryByRole("document", { name: "Text content for PDF page 2" })).toBeNull();
    expect(screen.getByRole("button", { name: "Retry page render" })).toBeDefined();
  });

  it("offers a functional retry after the secure PDF stream fails", async () => {
    const user = userEvent.setup();
    vi.mocked(getDocument).mockClear();
    const page = {
      getViewport: ({ scale }: { scale: number }) => ({ width: 500 * scale, height: 700 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
      getTextContent: async () => ({ items: [] }),
    };
    const pdf = { numPages: 1, getPage: async () => page };
    vi.mocked(getDocument)
      .mockReturnValueOnce({ promise: Promise.reject(new Error("network")), destroy: vi.fn() } as never)
      .mockReturnValueOnce({ promise: Promise.resolve(pdf), destroy: vi.fn() } as never);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: vi.fn() } as never);

    render(<PdfDocumentView url="/authorized.pdf" pageNumber={1} zoom={1} fitToWidth={false} textSelection onPageCount={vi.fn()} />);

    expect((await screen.findByRole("alert")).textContent).toContain("authorized PDF stream could not be loaded");
    await user.click(screen.getByRole("button", { name: "Retry PDF preview" }));
    expect((await screen.findByRole("document", { name: "Text content for PDF page 1" })).textContent).toBe("Accessible extracted PDF text");
    expect(getDocument).toHaveBeenCalledTimes(2);
  });

  it("stops an unresponsive secure PDF load and exposes retry instead of spinning forever", async () => {
    vi.useFakeTimers();
    vi.mocked(getDocument).mockReset().mockReturnValue({
      promise: new Promise(() => {}),
      destroy: vi.fn().mockResolvedValue(undefined),
    } as never);
    render(<PdfDocumentView url="/authorized.pdf" pageNumber={1} zoom={1} fitToWidth={false} textSelection onPageCount={vi.fn()} />);

    await act(async () => {
      for (let i = 0; i < 8; i += 1) await Promise.resolve();
    });
    expect(getDocument).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });

    expect(screen.getByRole("alert").textContent).toContain("timed out");
    expect(screen.getByRole("button", { name: "Retry PDF preview" })).toBeDefined();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
