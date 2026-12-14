"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Button } from "@/components/ui/button";

const PDF_LOAD_TIMEOUT_MS = 30_000;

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
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [renderAttempt, setRenderAttempt] = useState(0);
  const [renderedPage, setRenderedPage] = useState("");
  const renderKey = `${pageNumber}:${zoom}:${fitToWidth}:${containerWidth}:${renderAttempt}`;

  useEffect(() => {
    let disposed = false;
    let timedOut = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    const timeout = setTimeout(() => {
      if (disposed) return;
      timedOut = true;
      if (loadingTask) void Promise.resolve(loadingTask.destroy()).catch(() => undefined);
      setLoadError("The authorized PDF preview timed out. Retry or use the authorized download if available.");
    }, PDF_LOAD_TIMEOUT_MS);
    setPdfDocument(null);
    setLoadError("");
    setRenderError("");
    setRenderedPage("");
    void import("pdfjs-dist/build/pdf.min.mjs").then((pdfjs) => {
      if (disposed || timedOut) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      loadingTask = pdfjs.getDocument({ url, disableAutoFetch: true, disableStream: true, rangeChunkSize: 65536, isEvalSupported: false });
      return loadingTask.promise;
    }).then((document) => {
      if (!document || disposed || timedOut) return;
      clearTimeout(timeout);
      setPdfDocument(document);
      onPageCount(document.numPages);
    }).catch((error: unknown) => {
      if (disposed || timedOut) return;
      clearTimeout(timeout);
      const name = error instanceof Error ? error.name : "";
      setLoadError(name === "PasswordException" ? "This PDF is password protected and cannot be previewed here." : "The authorized PDF stream could not be loaded. The document may be unavailable or unsupported.");
    });
    return () => {
      disposed = true;
      clearTimeout(timeout);
      if (loadingTask) void Promise.resolve(loadingTask.destroy()).catch(() => undefined);
    };
  }, [loadAttempt, onPageCount, url]);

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
      setRenderedPage("");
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
      const pdfjs = await import("pdfjs-dist/build/pdf.min.mjs");
      textLayer = new pdfjs.TextLayer({ textContentSource: textContent, container: textContainer, viewport });
      await textLayer.render();
      if (!cancelled) setRenderedPage(renderKey);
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
  }, [containerWidth, fitToWidth, pageNumber, pdfDocument, renderKey, zoom]);

  const rendering = Boolean(pdfDocument && renderedPage !== renderKey && !renderError);

  return <div ref={containerRef} role="region" aria-label="PDF page viewport" tabIndex={0} aria-busy={!loadError && (!pdfDocument || rendering)} className="min-h-40 overflow-auto rounded-md bg-muted/40 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5">
    {loadError ? <div role="alert" className="mx-auto max-w-reading py-12 text-center text-sm text-destructive"><p>{loadError}</p><Button type="button" variant="outline" className="mt-3" onClick={() => setLoadAttempt((value) => value + 1)}>Retry PDF preview</Button></div> : !pdfDocument ? <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">Loading secure PDF preview...</p> : <div className="mx-auto w-fit max-w-none shadow-lg ring-1 ring-border-strong">
      {rendering && <p role="status" className="p-4 text-center text-sm text-muted-foreground">Rendering page {pageNumber}...</p>}
      <div aria-hidden={renderedPage !== renderKey || undefined} className={`document-pdf-page relative bg-document-page ${renderedPage !== renderKey ? "invisible" : ""}`} style={{ width: "fit-content", minWidth: 1 }}>
        <canvas ref={canvasRef} className="block" aria-label={`PDF page ${pageNumber}`} />
        <div ref={textLayerRef} role="document" aria-label={`Text content for PDF page ${pageNumber}`} className={`textLayer ${textSelection ? "" : "pointer-events-none select-none"}`} />
      </div>
      {renderError && <div role="alert" className="mt-3 text-sm text-destructive"><p>{renderError}</p><Button type="button" variant="outline" className="mt-2" onClick={() => setRenderAttempt((value) => value + 1)}>Retry page render</Button></div>}
    </div>}
  </div>;
}
