"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

type PdfDocumentViewProps = {
  url: string;
  pageNumber: number;
  zoom: number;
  fitToWidth: boolean;
  textSelection: boolean;
  onPageCount: (count: number) => void;
};

export function PdfDocumentView({ url, pageNumber, zoom, fitToWidth, textSelection, onPageCount }: PdfDocumentViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [renderError, setRenderError] = useState("");

  useEffect(() => {
    let disposed = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    setPdfDocument(null);
    setLoadError("");
    void import("pdfjs-dist").then((pdfjs) => {
      if (disposed) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      loadingTask = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: true, rangeChunkSize: 65536, isEvalSupported: false });
      return loadingTask.promise;
    }).then((document) => {
      if (!document || disposed) return;
      setPdfDocument(document);
      onPageCount(document.numPages);
    }).catch((error: unknown) => {
      if (disposed) return;
      const name = error instanceof Error ? error.name : "";
      setLoadError(name === "PasswordException" ? "This PDF is password protected and cannot be previewed here." : "The authorized PDF stream could not be loaded. The document may be unavailable or unsupported.");
    });
    return () => {
      disposed = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [onPageCount, url]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateWidth = () => setContainerWidth(container.clientWidth);
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const activeDocument = pdfDocument;
    const textContainer = textLayerRef.current;
    if (!activeDocument || !containerWidth || !textContainer) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: import("pdfjs-dist").TextLayer | null = null;

    async function renderPage() {
      setRenderError("");
      const page = await activeDocument!.getPage(pageNumber);
      if (cancelled) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const fitScale = fitToWidth ? Math.min(1.8, Math.max(0.35, (containerWidth - 32) / baseViewport.width)) : 1;
      const viewport = page.getViewport({ scale: fitScale * zoom });
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d", { alpha: false });
      if (!canvas || !textContainer || !context) throw new Error("canvas");

      const pagePixels = viewport.width * viewport.height;
      const outputScale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16_000_000 / pagePixels));
      if (!Number.isFinite(outputScale) || outputScale < 0.1) throw new Error("page_too_large");
      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      textContainer.style.width = `${viewport.width}px`;
      textContainer.style.height = `${viewport.height}px`;
      context.setTransform(outputScale, 0, 0, outputScale, 0, 0);
      textContainer.replaceChildren();

      renderTask = page.render({ canvas, canvasContext: context, viewport, annotationMode: 0, background: "rgb(255,255,255)" });
      await renderTask.promise;
      if (cancelled) return;
      const textContent = await page.getTextContent();
      if (cancelled) return;
      const pdfjs = await import("pdfjs-dist");
      textLayer = new pdfjs.TextLayer({ textContentSource: textContent, container: textContainer, viewport });
      await textLayer.render();
    }

    void renderPage().catch((error: unknown) => {
      if (cancelled || (error instanceof Error && error.name === "RenderingCancelledException")) return;
      setRenderError(error instanceof Error && error.message === "page_too_large" ? "This page exceeds the preview's safe rendering size. Use the authorized download if available." : "This page could not be rendered. Try another page or use the authorized download if available.");
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
      textContainer.replaceChildren();
    };
  }, [containerWidth, fitToWidth, pageNumber, pdfDocument, zoom]);

  return <div ref={containerRef} className="min-h-40 overflow-auto rounded-md bg-muted/40 p-3 sm:p-5">
    {loadError ? <p role="alert" className="mx-auto max-w-reading py-12 text-center text-sm text-destructive">{loadError}</p> : !pdfDocument ? <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">Loading secure PDF preview...</p> : <div className="mx-auto w-fit max-w-none shadow-lg ring-1 ring-border-strong">
      <div className="document-pdf-page relative bg-document-page" style={{ width: "fit-content", minWidth: 1 }}>
        <canvas ref={canvasRef} className="block" aria-label={`PDF page ${pageNumber}`} />
        <div ref={textLayerRef} role="document" aria-label={`Text content for PDF page ${pageNumber}`} className={`textLayer ${textSelection ? "" : "pointer-events-none select-none"}`} />
      </div>
      {renderError && <p role="alert" className="mt-3 text-sm text-destructive">{renderError}</p>}
    </div>}
  </div>;
}
