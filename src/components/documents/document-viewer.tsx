"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, BookMarked, ChevronLeft, ChevronRight, Download, LoaderCircle, Minus, Plus, Search, Shrink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDiscoverDate } from "@/lib/discover/contracts";
import { documentStatusLabel, documentStatusVariant, formatDocumentSize } from "@/lib/documents/contracts";
import { parseDocumentSearch, parseDocumentViewer, type DocumentSearchMatch, type DocumentViewerResponse } from "@/lib/documents/viewer-contract";
import { useBrowserUrlState } from "@/lib/url-state";
import { DocumentChat } from "./document-chat";
import { PdfDocumentView } from "./pdf-document-view";

type DocumentViewerProps = { documentId: string };
type LoadState = "loading" | "ready" | "error";

function parseDocumentPage(search: string) {
  const value = new URLSearchParams(search).get("page");
  if (value === null) return { page: 1, needsCorrection: false };
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 && page <= 10_000
    ? { page, needsCorrection: false }
    : { page: 1, needsCorrection: true };
}

function setDocumentPage(params: URLSearchParams, page: number) {
  if (page <= 1) params.delete("page");
  else params.set("page", String(page));
}

function requestReason(status: number) {
  if (status === 401) return "session";
  if (status === 404 || status === 403) return "missing";
  return "request";
}

function requestMessage(reason: string) {
  if (reason === "session") return "Your session could not be verified. Sign in again to view this private document.";
  if (reason === "missing") return "This document could not be found or you do not have permission to view it.";
  return "The document could not be retrieved. Try refreshing, or use the authorized download if available.";
}

function searchMessage(reason: string) {
  if (reason === "response") return "Document search returned unreadable results or invalid page references. No result was opened.";
  return requestMessage(reason);
}

export function DocumentViewer({ documentId }: DocumentViewerProps) {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const urlPage = parseDocumentPage(search);
  const pageNumber = urlPage.page;
  const [viewer, setViewer] = useState<DocumentViewerResponse | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [zoomPercent, setZoomPercent] = useState(100);
  const [fitToWidth, setFitToWidth] = useState(true);
  const [pdfPageCount, setPdfPageCount] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<DocumentSearchMatch[]>([]);
  const [searchStatus, setSearchStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [searchError, setSearchError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const searchController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!ready || urlPage.needsCorrection) return;
    const controller = new AbortController();
    setLoadState("loading");
    setLoadError("");
    const params = new URLSearchParams({ page: String(pageNumber) });
    void fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/viewer?${params}`, { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(requestReason(response.status));
        const result = parseDocumentViewer(await response.json(), documentId, window.location.origin);
        if (!result) throw new Error("response");
        if (result.viewer.pageNumber !== pageNumber) {
          const params = new URLSearchParams(search);
          setDocumentPage(params, result.viewer.pageNumber);
          writeSearchParams(params, "replace");
        }
        setViewer(result);
        setLoadState("ready");
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        const reason = cause instanceof Error ? cause.message : "request";
        if (reason === "session" || reason === "missing") {
          setViewer(null);
          setPdfPageCount(null);
        }
        setLoadError(requestMessage(reason));
        setLoadState("error");
      });
    return () => controller.abort();
  }, [documentId, pageNumber, ready, retryKey, search, urlPage.needsCorrection, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setDocumentPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  useEffect(() => {
    searchController.current?.abort();
    searchController.current = null;
    setViewer(null);
    setSearchMatches([]);
    setSearchStatus("idle");
    setSearchError("");
    setSearchQuery("");
    setPdfPageCount(null);
    setZoomPercent(100);
    setFitToWidth(true);
    return () => searchController.current?.abort();
  }, [documentId]);

  async function searchDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!viewer?.capabilities.search || !searchQuery.trim()) return;
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setSearchStatus("loading");
    setSearchError("");
    setSearchMatches([]);
    try {
      const params = new URLSearchParams({ q: searchQuery.trim() });
       const response = await fetch(`/api/v1/documents/${encodeURIComponent(documentId)}/search?${params}`, { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(requestReason(response.status));
      const matches = parseDocumentSearch(await response.json(), pageCount);
      if (!matches) throw new Error("response");
      if (controller.signal.aborted) return;
      setSearchMatches(matches);
      setSearchStatus("ready");
    } catch (cause) {
      if (controller.signal.aborted) return;
        setSearchError(searchMessage(cause instanceof Error ? cause.message : "request"));
      setSearchStatus("error");
    }
  }

  function goToPage(nextPage: number) {
    const maxPage = pdfPageCount ?? viewer?.viewer.pageCount ?? null;
    if (nextPage < 1 || (maxPage !== null && nextPage > maxPage)) return;
    const params = new URLSearchParams(search);
    setDocumentPage(params, nextPage);
    writeSearchParams(params);
  }

  const pageCount = pdfPageCount ?? viewer?.viewer.pageCount ?? null;
  const canRenderContent = Boolean(viewer && viewer.document.status !== "failed" && viewer.viewer.type !== "unsupported");
  const pdfView = viewer?.viewer.type === "pdf" && viewer.viewer.contentUrl ? <PdfDocumentView key={`${documentId}-${viewer.viewer.contentUrl}`} url={viewer.viewer.contentUrl} pageNumber={pageNumber} zoom={zoomPercent / 100} fitToWidth={fitToWidth && viewer.capabilities.fitToWidth} textSelection={viewer.capabilities.textSelection} onPageCount={setPdfPageCount} /> : null;

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <div className="mb-5"><Button asChild variant="ghost" size="sm"><Link href="/app/documents"><ArrowLeft aria-hidden="true" />Back to documents</Link></Button></div>
    {loadState === "loading" && !viewer && <div role="status" aria-busy="true" className="space-y-5 rounded-lg border border-border p-4 sm:p-6"><p className="text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading private document...</p><div aria-hidden="true"><Skeleton className="h-8 w-2/3" /><div className="mt-3 flex flex-wrap gap-3"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-32" /></div><div className="mt-5 flex gap-2"><Skeleton className="h-9 w-28" /><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-24" /></div><div className="mt-5 min-h-[50vh] rounded-lg border border-border bg-muted/20 p-5"><Skeleton className="h-4 w-4/5" /><Skeleton className="mt-4 h-4 w-full" /><Skeleton className="mt-3 h-4 w-11/12" /><Skeleton className="mt-3 h-4 w-3/4" /><Skeleton className="mt-8 h-4 w-full" /><Skeleton className="mt-3 h-4 w-5/6" /></div></div></div>}
    {loadState === "error" && <div role="alert" className="rounded-lg border border-border px-4 py-8 text-center"><h1 className="font-editorial text-xl">Document could not be loaded</h1><p className="mt-2 text-sm">{loadError}</p><p className="mt-2 text-xs text-muted-foreground">Document access is checked by GET /api/v1/documents/{documentId}/viewer.</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRetryKey((value) => value + 1)}>Retry retrieval</Button></div>}

    {viewer && <>
      <header className="border-b border-border pb-5">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Document viewer</p>
        <h1 className="break-words font-editorial text-3xl leading-tight tracking-tight sm:text-4xl">{viewer.document.name}</h1>
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground sm:text-sm">
          <div><dt className="sr-only">File type</dt><dd>{viewer.document.mimeType}</dd></div>
          <div><dt className="sr-only">File size</dt><dd>{formatDocumentSize(viewer.document.sizeBytes)}</dd></div>
          <div><dt className="sr-only">Uploaded</dt><dd>Uploaded {formatDiscoverDate(viewer.document.createdAt)}</dd></div>
          <div><dt className="sr-only">Processing status</dt><dd><Badge variant={documentStatusVariant(viewer.document.status)}>Service status · {documentStatusLabel(viewer.document.status)}</Badge></dd></div>
           {viewer.viewer.pageReference && <div className="min-w-0 basis-full pt-1 sm:basis-auto sm:pt-0"><dt className="sr-only">Page reference</dt><dd><Badge variant="info" className="max-w-full whitespace-normal break-words">Current page · {viewer.viewer.pageReference}</Badge></dd></div>}
        </dl>
        {viewer.document.failureMessage && viewer.document.status === "failed" && <p role="alert" className="mt-3 text-sm text-destructive">{viewer.document.failureMessage}</p>}
      </header>

      <div className="sticky top-[var(--header-height)] z-20 mt-4 flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card/95 p-3 shadow-sm backdrop-blur sm:p-4 lg:top-0">
        <div className="flex flex-wrap items-center gap-2">
          {canRenderContent && pageCount !== null && pageCount > 1 && <div className="flex items-center gap-1" role="group" aria-label="Page navigation"><Button type="button" variant="outline" size="icon" aria-label="Previous page" disabled={pageNumber <= 1} onClick={() => goToPage(pageNumber - 1)}><ChevronLeft aria-hidden="true" /></Button><Badge variant="outline" className="min-w-24 justify-center tabular-nums">Page {pageNumber} of {pageCount}</Badge><Button type="button" variant="outline" size="icon" aria-label="Next page" disabled={pageNumber >= pageCount} onClick={() => goToPage(pageNumber + 1)}><ChevronRight aria-hidden="true" /></Button></div>}
          {canRenderContent && pageCount === 1 && <Badge variant="outline" className="tabular-nums">Page 1 of 1</Badge>}
          {canRenderContent && viewer.capabilities.zoom && <div className="flex items-center gap-1 border-l border-border pl-2" role="group" aria-label="Zoom controls"><Button type="button" variant="outline" size="icon" aria-label="Zoom out" disabled={zoomPercent <= 50} onClick={() => setZoomPercent((value) => Math.max(50, value - 25))}><Minus aria-hidden="true" /></Button><span className="min-w-12 text-center text-xs tabular-nums">{zoomPercent}%</span><Button type="button" variant="outline" size="icon" aria-label="Zoom in" disabled={zoomPercent >= 200} onClick={() => setZoomPercent((value) => Math.min(200, value + 25))}><Plus aria-hidden="true" /></Button></div>}
          {canRenderContent && viewer.capabilities.fitToWidth && <Button type="button" variant={fitToWidth ? "secondary" : "outline"} size="sm" aria-pressed={fitToWidth} onClick={() => setFitToWidth((value) => !value)}><Shrink aria-hidden="true" />Fit to width</Button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild type="button" variant="outline" size="sm"><Link href={`/app/notes?resourceType=document&resourceId=${encodeURIComponent(documentId)}&pageNumber=${pageNumber}${viewer.viewer.pageReference ? `&pageReference=${encodeURIComponent(viewer.viewer.pageReference)}` : ""}`}><BookMarked aria-hidden="true" />Notes &amp; Highlights</Link></Button>
          {viewer.download && <Button asChild type="button" variant="outline" size="sm"><a href={viewer.download.url} download={viewer.download.filename} target="_blank" rel="noreferrer"><Download aria-hidden="true" />Download</a></Button>}
        </div>
      </div>

      {viewer.capabilities.search && <section aria-labelledby="document-search-title" className="mt-4 rounded-lg border border-border bg-card p-3 sm:p-4"><form onSubmit={searchDocument} className="flex flex-col gap-2 sm:flex-row"><label htmlFor="document-search" id="document-search-title" className="sr-only">Search within document</label><Input id="document-search" type="search" maxLength={200} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search within document" /><Button type="submit" variant="outline" disabled={searchStatus === "loading" || !searchQuery.trim()}>{searchStatus === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Search aria-hidden="true" />}Search document</Button></form>
        {searchError && <p role="alert" className="mt-3 text-sm text-destructive">{searchError}</p>}
        {searchStatus === "ready" && searchMatches.length === 0 && <p role="status" className="mt-3 text-sm text-muted-foreground">No matches were returned for this document.</p>}
         {searchMatches.length > 0 && <ol aria-label="Document search results" className="mt-3 divide-y divide-border rounded-md border border-border">{searchMatches.map((match, index) => <li key={`${match.pageNumber}-${index}`} className="min-w-0"><button type="button" className="w-full min-w-0 p-3 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => goToPage(match.pageNumber)}><Badge variant="info" className="max-w-full whitespace-normal break-words">{match.pageReference ?? `Page ${match.pageNumber}`}</Badge><span className="mt-2 block break-words whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{match.snippet}</span></button></li>)}</ol>}
      </section>}

       <section aria-label="Document content" className="mt-4 min-h-[50vh] min-w-0 overflow-hidden rounded-lg border border-border bg-muted/20 p-2 sm:p-4">
        {loadState === "loading" && <p role="status" className="p-4 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading requested page...</p>}
        {viewer.document.status === "failed" && <div role="alert" className="mx-auto max-w-reading px-4 py-12 text-center"><h2 className="font-editorial text-xl">Document processing failed</h2><p className="mt-2 text-sm text-muted-foreground">{viewer.document.failureMessage ?? "The document service reported a processing failure."}</p></div>}
        {viewer.document.status !== "failed" && viewer.viewer.type === "unsupported" && <div role="status" className="mx-auto max-w-reading px-4 py-12 text-center"><h2 className="font-editorial text-xl">Preview unavailable</h2><p className="mt-2 text-sm text-muted-foreground">{viewer.viewer.unsupportedReason ?? "This document format does not have a supported preview."}</p>{!viewer.download && <p className="mt-2 text-xs text-muted-foreground">No authorized download action was provided.</p>}</div>}
        {viewer.document.status !== "failed" && viewer.viewer.type === "text" && <div className={`mx-auto min-w-0 rounded-md border border-border bg-card p-4 shadow-sm sm:p-8 ${fitToWidth && viewer.capabilities.fitToWidth ? "w-full max-w-none" : "max-w-[76ch]"} ${viewer.capabilities.textSelection ? "select-text" : "select-none"}`}>
          {viewer.viewer.pageCount === null && <p className="mb-4 text-xs text-muted-foreground">Page count was not provided by the document service.</p>}
          {loadState === "ready" && viewer.viewer.pageNumber === pageNumber && viewer.viewer.text !== null && viewer.viewer.text.length > 0 ? <pre className="whitespace-pre-wrap break-words font-sans leading-relaxed" style={{ fontSize: `${zoomPercent}%` }}>{viewer.viewer.text}</pre> : loadState === "ready" && viewer.viewer.pageNumber === pageNumber ? <p role="status" className="py-8 text-center text-sm text-muted-foreground">No page text was returned for this reference.</p> : null}
           {viewer.viewer.pageReference && <p className="mt-8 break-words border-t border-border pt-3 text-right text-xs text-muted-foreground [overflow-wrap:anywhere]">{viewer.viewer.pageReference}</p>}
        </div>}
        {viewer.document.status !== "failed" && pdfView}
      </section>
      <DocumentChat key={documentId} documentId={documentId} documentName={viewer.document.name} pageCount={pageCount} onCitation={goToPage} />
    </>}
  </div>;
}
