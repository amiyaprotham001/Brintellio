import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocument } from "pdfjs-dist";
import { PdfDocumentView } from "./pdf-document-view";

vi.mock("pdfjs-dist", () => ({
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

    await screen.findByText("Accessible extracted PDF text");
    const pageText = screen.getByRole("document", { name: "Text content for PDF page 1" });
    expect(pageText.textContent).toBe("Accessible extracted PDF text");
    expect(pageText.className).toContain("select-none");
    expect(pageText.getAttribute("aria-hidden")).toBeNull();
  });
});
