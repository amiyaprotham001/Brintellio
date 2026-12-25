"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { FileText, LoaderCircle, RefreshCw, Upload } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shell/page-header";
import { formatDiscoverDate, isRecord } from "@/lib/discover/contracts";
import { documentListUrl, documentStatusLabel, documentStatusVariant, formatDocumentSize, isAllowedDocumentStorageOrigin, parseDocumentCapabilities, parseDocumentList, validateDocumentFile, type DocumentCapabilities, type DocumentItem } from "@/lib/documents/contracts";
import { fetchCursorPages, MAX_URL_PAGE, parseUrlPage, setUrlPage, useBrowserUrlState } from "@/lib/url-state";

type Filters = { query: string; status: string; mimeType: string };
type UploadGrant = { id: string; uploadToken: string; url: string; expiresAt: string; headers: Record<string, string> };
type UploadProgress = { name: string; phase: "requesting" | "transferring" | "finalizing"; percent: number | null };

const emptyFilters: Filters = { query: "", status: "all", mimeType: "all" };
function requestError(status: number) {
  if (status === 404) return "unavailable";
  if (status === 401) return "session";
  if (status === 403) return "permission";
  if (status === 413) return "size";
  if (status === 415) return "type";
  if (status === 429) return "quota";
  return "request";
}

function requestErrorMessage(reason: string, subject: string) {
  if (reason === "unavailable") return subject === "Upload capabilities" ? "Upload capabilities are not connected yet." : subject === "Documents" ? "The document list is not connected yet." : `${subject} is not connected yet.`;
  if (reason === "session") return "Your session could not be verified. Sign in again to manage private documents.";
  if (reason === "permission") return "Your account is not authorized to manage these private documents.";
  if (reason === "size") return "The document service rejected the file because it exceeds the configured size limit.";
  if (reason === "type") return "The document service rejected this file type after verification.";
  if (reason === "quota") return "The document service rejected this upload because the account quota is unavailable or exceeded.";
  if (reason === "response") return "The document service returned an unreadable response.";
  return `${subject} could not be confirmed. Refresh the document list to check its current state.`;
}

function safeUploadUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.startsWith("//")) return null;
  try {
    const url = new URL(value, window.location.origin);
    const localHttp = process.env.NODE_ENV === "development" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !localHttp) || url.username || url.password || url.hash || !isAllowedDocumentStorageOrigin(url.origin, window.location.origin)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function parseUploadGrant(value: unknown): UploadGrant | null {
  if (!isRecord(value)) return null;
  const data = isRecord(value.data) ? value.data : null;
  const upload = data && isRecord(data.upload) ? data.upload : null;
  if (!data || typeof data.id !== "string" || !data.id || typeof data.uploadToken !== "string" || !data.uploadToken || !upload || upload.method !== "PUT" || typeof upload.expiresAt !== "string" || !Number.isFinite(Date.parse(upload.expiresAt)) || Date.parse(upload.expiresAt) <= Date.now() || !isRecord(upload.headers)) return null;
  const url = safeUploadUrl(upload.url);
  if (!url) return null;
  const headers: Record<string, string> = {};
  for (const [name, headerValue] of Object.entries(upload.headers)) {
    if (!/^[A-Za-z0-9-]+$/.test(name) || /^(authorization|cookie|host|origin|referer|content-length)$/i.test(name) || typeof headerValue !== "string" || /[\r\n]/.test(headerValue)) return null;
    headers[name] = headerValue;
  }
  return { id: data.id, uploadToken: data.uploadToken, url, expiresAt: upload.expiresAt, headers };
}

function transferToPrivateStorage(grant: UploadGrant, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", grant.url, true);
    xhr.withCredentials = false;
    for (const [name, value] of Object.entries(grant.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100))));
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(xhr.status === 0 ? "upload_network" : `upload_${xhr.status}`));
    });
    xhr.addEventListener("error", () => reject(new Error("upload_network")));
    xhr.addEventListener("abort", () => reject(new Error("upload_aborted")));
    xhr.send(file);
  });
}

function uploadErrorMessage(reason: string, phase: UploadProgress["phase"] | null) {
  if (phase === "finalizing") return "The file transfer finished, but the finalization outcome is unknown. Check the document list and its filters before selecting this file again; another upload could create a duplicate.";
  if (reason === "session") return "Your session could not be verified. Sign in again before uploading.";
  if (reason === "permission") return "Your account is not authorized to upload documents to this private workspace.";
  if (reason === "size") return "The document service rejected the file because it exceeds the configured size limit.";
  if (reason === "type") return "The document service rejected this file type after verification.";
  if (reason === "quota") return "The document service rejected this upload because the account quota is unavailable or exceeded.";
  if (reason === "unavailable") return "The secure upload service is not connected. No file was uploaded.";
  if (reason === "response") return "The upload service returned incomplete or invalid instructions. No file transfer was started.";
  if (reason === "upload_network" || reason.startsWith("upload_")) return "The private storage transfer was not confirmed. Finalization was not requested.";
  return "The document could not be uploaded. The service did not confirm a completed upload.";
}

function fileAccept(capabilities: DocumentCapabilities) {
  return capabilities.formats.flatMap((format) => format.extensions.map((extension) => `.${extension}`)).join(",");
}

function duplicateBehaviorLabel(behavior: DocumentCapabilities["duplicateBehavior"]) {
  if (behavior === "reuse") return "reuse existing document when matched";
  if (behavior === "reject") return "reject duplicate content";
  return "allow duplicate documents";
}

function FileMetadata({ document }: { document: DocumentItem }) {
  return <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
    <div className="min-w-0"><dt className="sr-only">File type</dt><dd className="break-all">{document.mimeType}</dd></div>
    <div className="min-w-0"><dt className="sr-only">File size</dt><dd>{formatDocumentSize(document.sizeBytes)}</dd></div>
    <div className="min-w-0"><dt className="sr-only">Created</dt><dd className="break-words">Created {formatDiscoverDate(document.createdAt)}</dd></div>
  </dl>;
}

export function DocumentsDashboard() {
  const { search, ready, writeSearchParams } = useBrowserUrlState();
  const searchParams = new URLSearchParams(search);
  const allowedStatuses = ["awaiting_upload", "uploaded", "queued", "processing", "ready", "failed", "delete_requested", "deleted"];
  const urlFilters: Filters = {
    query: (searchParams.get("q") ?? "").slice(0, 200),
    status: allowedStatuses.includes(searchParams.get("status") ?? "") ? searchParams.get("status") as string : "all",
    mimeType: (searchParams.get("mimeType") ?? "all").slice(0, 100),
  };
  const urlFilterKey = JSON.stringify(urlFilters);
  const urlPage = parseUrlPage(search);
  const [capabilities, setCapabilities] = useState<DocumentCapabilities | null>(null);
  const [capabilityStatus, setCapabilityStatus] = useState<"loading" | "ready" | "error">("loading");
  const [capabilityError, setCapabilityError] = useState("");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "error">("loading");
  const [listError, setListError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [uploadNotice, setUploadNotice] = useState("");
  const [finalizationUnconfirmed, setFinalizationUnconfirmed] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [mutatingDocumentId, setMutatingDocumentId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadedFilterKey = useRef<string | null>(null);
  const loadedCursors = useRef<(string | null)[]>([]);
  const pollPage = useRef(0);
  const listInFlight = useRef(false);
  useEffect(() => {
    if (ready) setFilters(JSON.parse(urlFilterKey) as Filters);
  }, [ready, urlFilterKey]);

  useEffect(() => {
    const controller = new AbortController();
    setCapabilityStatus("loading");
    void fetch("/api/v1/documents/capabilities", { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(requestError(response.status));
        const result = parseDocumentCapabilities(await response.json());
        if (!result) throw new Error("response");
        if (controller.signal.aborted) return;
        setCapabilities(result);
        setCapabilityStatus("ready");
        setCapabilityError("");
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        const reason = cause instanceof Error ? cause.message : "request";
        setCapabilities(null);
        setCapabilityStatus("error");
        setCapabilityError(requestErrorMessage(reason, "Upload capabilities"));
      });
    return () => controller.abort();
  }, [refreshKey]);

  useEffect(() => {
    if (!ready) return;
    const activeFilters = JSON.parse(urlFilterKey) as Filters;
    const controller = new AbortController();
    const cursors: (string | null)[] = [];
    listInFlight.current = true;
    const refreshing = loadedFilterKey.current === urlFilterKey;
    const continuing = urlPage.page > 1 && refreshing;
    if (!refreshing) {
      loadedFilterKey.current = null;
      setDocuments([]);
      setNextCursor(null);
      setMoreError("");
      setListStatus("loading");
      setListError("");
    } else {
      setMoreError("");
    }
    void fetchCursorPages(urlPage.page, async (cursor) => {
      cursors.push(cursor);
      const response = await fetch(documentListUrl(activeFilters, cursor), { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal });
      if (!response.ok) throw new Error(requestError(response.status));
      const result = parseDocumentList(await response.json());
      if (!result) throw new Error("response");
      return result;
    }, (current, incoming) => ({ items: [...current.items, ...incoming.items], nextCursor: incoming.nextCursor }))
      .then(({ result, loadedPages, cursorLoop }) => {
        if (controller.signal.aborted) return;
        listInFlight.current = false;
        loadedCursors.current = cursors;
        pollPage.current = 0;
        loadedFilterKey.current = urlFilterKey;
        setDocuments(result.items);
        setNextCursor(cursorLoop ? null : result.nextCursor);
        setListStatus("ready");
        setLoadingMore(false);
        setMoreError(cursorLoop ? "The document service returned a repeated pagination cursor. Refresh the list to try again." : "");
        if (loadedPages < urlPage.page) {
          const params = new URLSearchParams(search);
          setUrlPage(params, loadedPages);
          writeSearchParams(params, "replace");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        listInFlight.current = false;
        const reason = cause instanceof Error ? cause.message : "request";
        if (refreshing) {
          setMoreError(`${continuing ? "The next page could not be loaded." : "The document list could not be refreshed."} ${requestErrorMessage(reason, "Documents")}`);
          setListStatus("ready");
        } else {
          setListError(requestErrorMessage(reason, "Documents"));
          setListStatus("error");
        }
        setLoadingMore(false);
      });
    return () => { controller.abort(); listInFlight.current = false; };
  }, [ready, urlFilterKey, search, urlPage.page, listRefreshKey, writeSearchParams]);

  useEffect(() => {
    if (!ready || !urlPage.needsCorrection) return;
    const params = new URLSearchParams(search);
    setUrlPage(params, 1);
    writeSearchParams(params, "replace");
  }, [ready, search, urlPage.needsCorrection, writeSearchParams]);

  const hasProcessingDocuments = documents.some((item) => ["awaiting_upload", "uploaded", "queued", "processing", "delete_requested"].includes(item.status));

  useEffect(() => {
    if (!ready || listStatus !== "ready" || !hasProcessingDocuments || moreError || loadingMore || mutatingDocumentId || uploadProgress || listInFlight.current || loadedFilterKey.current !== urlFilterKey || !loadedCursors.current.length) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const cursor = loadedCursors.current[pollPage.current % loadedCursors.current.length];
      try {
        const response = await fetch(documentListUrl(JSON.parse(urlFilterKey) as Filters, cursor), { cache: "no-store", headers: { Accept: "application/json" }, signal: controller.signal });
        if (!response.ok) throw new Error(requestError(response.status));
        const result = parseDocumentList(await response.json());
        if (!result) throw new Error("response");
        if (controller.signal.aborted || listInFlight.current) return;
        pollPage.current = (pollPage.current + 1) % loadedCursors.current.length;
        const updated = new Map(result.items.map((item) => [item.id, item]));
        setDocuments((current) => current.map((item) => updated.get(item.id) ?? item));
      } catch (cause) {
        if (controller.signal.aborted || listInFlight.current) return;
        const reason = cause instanceof Error ? cause.message : "request";
        setMoreError(`The document list could not be refreshed. ${requestErrorMessage(reason, "Documents")}`);
      }
    }, 5000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ready, documents, hasProcessingDocuments, listStatus, moreError, loadingMore, mutatingDocumentId, uploadProgress, urlFilterKey, search, listRefreshKey]);

  function acceptFile(file: File | undefined) {
    if (!file) return;
    setUploadError("");
    setUploadNotice("");
    if (capabilityStatus !== "ready" || !capabilities) {
      setFileError("The upload service has not provided supported formats or limits. No file was selected for upload.");
      return;
    }
    setFinalizationUnconfirmed(false);
    const validation = validateDocumentFile(file, capabilities);
    if (validation.error) {
      setSelectedFile(null);
      setFileError(validation.error);
      return;
    }
    setFileError("");
    setSelectedFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (uploadProgress) {
      setFileError("Wait for the current upload to finish before selecting another file.");
      return;
    }
    const files = Array.from(event.dataTransfer.files);
    if (files.length !== 1) {
      setSelectedFile(null);
      setFileError(files.length > 1 ? "Upload one document at a time. Choose a single file and try again." : "Drop one file in this area, or choose a file below.");
      return;
    }
    acceptFile(files[0]);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams(search);
    for (const key of ["q", "status", "mimeType"]) params.delete(key);
    if (filters.query.trim()) params.set("q", filters.query.trim());
    if (filters.status !== "all") params.set("status", filters.status);
    if (filters.mimeType.trim() && filters.mimeType !== "all") params.set("mimeType", filters.mimeType.trim());
    setUrlPage(params, 1);
    writeSearchParams(params);
  }

  function loadMore() {
    if (moreError) {
      setLoadingMore(true);
      setMoreError("");
      setListRefreshKey((key) => key + 1);
      return;
    }
    if (!nextCursor || loadingMore || urlPage.page >= MAX_URL_PAGE) return;
    setLoadingMore(true);
    setMoreError("");
    const params = new URLSearchParams(search);
    setUrlPage(params, urlPage.page + 1);
    writeSearchParams(params);
  }

  async function uploadSelectedFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile || capabilityStatus !== "ready" || !capabilities || uploadProgress || finalizationUnconfirmed) return;
    const validation = validateDocumentFile(selectedFile, capabilities);
    if (validation.error || !validation.format) {
      setFileError(validation.error || "This file is not supported.");
      return;
    }

    let phase: UploadProgress["phase"] | null = "requesting";
    let documentId: string | null = null;
    setUploadError("");
    setUploadNotice("");
    setUploadProgress({ name: selectedFile.name, phase, percent: null });
    try {
      const initResponse = await fetch("/api/v1/documents/upload", {
        method: "POST",
        cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ name: selectedFile.name, mime: selectedFile.type || validation.format.mimeType, size: selectedFile.size }),
      });

      if (initResponse.status === 409) {
        const result: unknown = await initResponse.json().catch(() => null);
        const error = isRecord(result) && isRecord(result.error) ? result.error : null;
        if (error?.code === "DUPLICATE_DOCUMENT") {
          const existingId = typeof error.existingDocumentId === "string" ? error.existingDocumentId : null;
          setUploadNotice(existingId ? `The service matched this file to existing document ${existingId}; no second copy was uploaded.` : "The service identified a duplicate. No second copy was uploaded.");
          setSelectedFile(null);
          setListRefreshKey((key) => key + 1);
          return;
        }
        throw new Error("request");
      }
      if (!initResponse.ok) throw new Error(requestError(initResponse.status));
      if (initResponse.status === 200) {
        const result: unknown = await initResponse.json();
        const data = isRecord(result) && isRecord(result.data) ? result.data : null;
        if (data?.duplicate === true && typeof data.id === "string") {
          setUploadNotice(`The service reused existing document ${data.id}; no second copy was uploaded.`);
          setSelectedFile(null);
          setListRefreshKey((key) => key + 1);
          return;
        }
        throw new Error("response");
      }
      if (initResponse.status !== 201) throw new Error("response");
      const grant = parseUploadGrant(await initResponse.json());
      if (!grant) throw new Error("response");
      documentId = grant.id;

      phase = "transferring";
      setUploadProgress({ name: selectedFile.name, phase, percent: null });
      await transferToPrivateStorage(grant, selectedFile, (percent) => setUploadProgress({ name: selectedFile.name, phase: "transferring", percent }));

      phase = "finalizing";
      setUploadProgress({ name: selectedFile.name, phase, percent: null });
      const completeResponse = await fetch(`/api/v1/documents/${encodeURIComponent(grant.id)}/complete-upload`, {
        method: "POST",
        cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ uploadToken: grant.uploadToken }),
      });
      if (completeResponse.status === 409) {
        const result: unknown = await completeResponse.json().catch(() => null);
        const error = isRecord(result) && isRecord(result.error) ? result.error : null;
        if (error?.code === "DUPLICATE_DOCUMENT") {
          const existingId = typeof error.existingDocumentId === "string" ? error.existingDocumentId : null;
          setUploadNotice(existingId ? `The service found an existing copy, document ${existingId}. The uploaded duplicate was rejected.` : "The service found an existing copy and rejected this duplicate upload.");
          setSelectedFile(null);
          setListRefreshKey((key) => key + 1);
          return;
        }
        throw new Error("request");
      }
      if (!completeResponse.ok) throw new Error(requestError(completeResponse.status));
      if (completeResponse.status !== 200 && completeResponse.status !== 202) throw new Error("response");
      const completeResult: unknown = await completeResponse.json();
      const completeData = isRecord(completeResult) && isRecord(completeResult.data) ? completeResult.data : null;
      if (!completeData || typeof completeData.id !== "string" || !completeData.id || typeof completeData.status !== "string" || !allowedStatuses.includes(completeData.status)) throw new Error("response");
      if (completeData.duplicate === true && capabilities.duplicateBehavior === "reuse") {
        setUploadNotice(`The service reused existing document ${completeData.id}; the duplicate was not added as a new document.`);
        setSelectedFile(null);
        setListRefreshKey((key) => key + 1);
        return;
      }
      if (completeData.id !== grant.id) throw new Error("response");

      setUploadNotice(`Upload finalized. Service-reported status: ${completeData.status}.`);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setListRefreshKey((key) => key + 1);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "request";
      setUploadError(`${uploadErrorMessage(reason, phase)}${phase === "finalizing" && documentId ? ` Document ID: ${documentId}.` : ""}`);
      if (phase === "finalizing") {
        setFinalizationUnconfirmed(true);
        setListRefreshKey((key) => key + 1);
      }
    } finally {
      setUploadProgress(null);
    }
  }

  async function retryProcessing(item: DocumentItem) {
    if (mutatingDocumentId) return;
    setMutatingDocumentId(item.id);
    setActionError("");
    setActionNotice("");
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(item.id)}/retry`, { method: "POST", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(requestError(response.status));
      if (response.status !== 200 && response.status !== 202) throw new Error("response");
      const result: unknown = await response.json();
      const data = isRecord(result) && isRecord(result.data) ? result.data : null;
      if (!data || data.id !== item.id || typeof data.status !== "string") throw new Error("response");
      setActionNotice(`Retry accepted. Service-reported status: ${data.status}.`);
      setListRefreshKey((key) => key + 1);
    } catch (cause) {
      setActionError(requestErrorMessage(cause instanceof Error ? cause.message : "request", "Document retry"));
    } finally {
      setMutatingDocumentId(null);
    }
  }

  async function removeDocument(item: DocumentItem) {
    if (mutatingDocumentId) return;
    setMutatingDocumentId(item.id);
    setActionError("");
    setActionNotice("");
    try {
      const response = await fetch(`/api/v1/documents/${encodeURIComponent(item.id)}`, { method: "DELETE", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(requestError(response.status));
      if (response.status === 204) {
        setDocuments((current) => current.filter((document) => document.id !== item.id));
        setActionNotice("The service confirmed document removal.");
      } else if (response.status === 202) {
        const result: unknown = await response.json();
        const data = isRecord(result) && isRecord(result.data) ? result.data : null;
        if (!data || data.id !== item.id || data.status !== "delete_requested") throw new Error("response");
        setActionNotice("Removal requested. The document remains listed until the service confirms deletion.");
        setListRefreshKey((key) => key + 1);
      } else {
        throw new Error("response");
      }
    } catch (cause) {
      setActionError(requestErrorMessage(cause instanceof Error ? cause.message : "request", "Document removal"));
    } finally {
      setMutatingDocumentId(null);
    }
  }

  const currentCapabilities = capabilityStatus === "ready" ? capabilities : null;
  const selectedFileError = selectedFile && currentCapabilities ? validateDocumentFile(selectedFile, currentCapabilities).error : "";
  const displayedFileError = fileError || selectedFileError;
  const accept = currentCapabilities ? fileAccept(currentCapabilities) : undefined;
  const phaseLabel = uploadProgress?.phase === "requesting" ? "Requesting private upload permission" : uploadProgress?.phase === "transferring" ? "Transferring file to private storage" : "Finalizing upload with the document service";

  return (
    <div className="page-container py-8 sm:py-10 lg:py-12">
      <PageHeader eyebrow="Knowledge" title="Documents" description="Upload private files and follow processing reported by the document service." actions={<Button type="button" variant="outline" onClick={() => { setCapabilityStatus("loading"); setRefreshKey((key) => key + 1); setListRefreshKey((key) => key + 1); }} disabled={listStatus === "loading" || capabilityStatus === "loading"}><RefreshCw aria-hidden="true" />Refresh</Button>} />

      <section id="document-upload" aria-labelledby="document-upload-title" className="mt-7 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.7fr)]">
        <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
          <h2 id="document-upload-title" className="font-editorial text-2xl tracking-tight">Upload a document</h2>
          <p className="mt-1 max-w-reading text-sm leading-relaxed text-muted-foreground">When connected, upload uses a service-issued, short-lived transfer grant. A completed transfer does not mean the document is ready to read.</p>

          {capabilityStatus === "loading" && <p role="status" className="mt-4 text-sm text-muted-foreground">Checking document service capabilities...</p>}
          {capabilityStatus === "error" && <div role="alert" className="mt-4 rounded-md border border-border bg-muted/30 p-3 text-sm"><p>{capabilityError}</p><p className="mt-1 text-xs text-muted-foreground">Required API: GET /api/v1/documents/capabilities. No supported formats or size limits are assumed.</p></div>}

          {currentCapabilities && <div className="mt-4 border-l-2 border-primary pl-3 text-sm"><p className="font-medium">Service-supported formats</p><p className="mt-1 text-muted-foreground">{currentCapabilities.formats.map((format) => format.label).join(", ")}</p><p className="mt-1 text-xs text-muted-foreground">Maximum file size: {formatDocumentSize(currentCapabilities.maxFileSizeBytes)} · Duplicate handling: {duplicateBehaviorLabel(currentCapabilities.duplicateBehavior)}</p></div>}

          <form onSubmit={uploadSelectedFile} className="mt-5 space-y-4">
            <div role="group" aria-label="Document drop area" onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; setDragActive(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false); }} onDrop={handleDrop} className={`rounded-lg border border-dashed p-4 transition-colors sm:p-5 ${dragActive ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border bg-muted/20"}`}>
              <div className="flex items-start gap-3"><div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-primary"><Upload aria-hidden="true" className="size-4" /></div><div className="min-w-0 flex-1"><label htmlFor="document-file" className="text-sm font-medium">Choose one file or drag and drop here</label><p id="document-file-help" className="mt-1 text-xs leading-relaxed text-muted-foreground">Choose a file below or drop it here. Browser checks are preliminary; the service must verify the file.</p><Input ref={fileInputRef} id="document-file" type="file" accept={accept} aria-describedby={`document-file-help${displayedFileError ? " document-file-error" : ""}${uploadError ? " document-upload-error" : ""}`} aria-invalid={displayedFileError ? true : undefined} disabled={!currentCapabilities || uploadProgress !== null} className="mt-3 max-w-full file:mr-3 file:rounded file:bg-secondary file:px-2 file:py-1" onChange={(event) => { acceptFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></div></div>
            </div>

            {selectedFile && <div className="rounded-md border border-border px-3 py-2 text-sm"><p className="break-all font-medium">{selectedFile.name}</p><p className="mt-1 text-xs text-muted-foreground">{formatDocumentSize(selectedFile.size)} · {selectedFile.type || "Browser did not report a MIME type"}</p></div>}
            {displayedFileError && <p id="document-file-error" role="alert" className="text-sm text-destructive">{displayedFileError}</p>}
            {uploadError && <p id="document-upload-error" role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{uploadError}</p>}
            {uploadNotice && <p role="status" className="rounded-md border border-border bg-muted/30 p-3 text-sm">{uploadNotice}</p>}

            {uploadProgress && <div className="rounded-md border border-border p-3"><p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />{phaseLabel}: {uploadProgress.name}</p>{uploadProgress.phase === "transferring" && uploadProgress.percent !== null && <div className="mt-3"><div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Bytes transferred</span><span>{uploadProgress.percent}%</span></div><div role="progressbar" aria-label="File upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress.percent} className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${uploadProgress.percent}%` }} /></div></div>}</div>}

            <div className="flex justify-end border-t border-border pt-4"><Button type="submit" disabled={!selectedFile || !currentCapabilities || !!selectedFileError || finalizationUnconfirmed || uploadProgress !== null}>{uploadProgress && <LoaderCircle aria-hidden="true" className="animate-spin" />}{uploadProgress ? "Uploading..." : "Upload document"}</Button></div>
          </form>
        </div>

        <aside className="border-t border-border pt-4 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-1" aria-labelledby="private-processing-title"><h2 id="private-processing-title" className="font-editorial text-xl">Private processing</h2><ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground"><li>Upload requires a short-lived, exact-object storage grant from the service.</li><li>The backend must verify actual size, MIME, file signature, ownership, and processing limits before finalizing.</li><li>A completed transfer is not a successful parse. Processing status comes from the document service.</li></ul></aside>
      </section>

      <section aria-labelledby="document-list-title" className="mt-10 border-t border-border pt-8">
        <div className="mb-4"><h2 id="document-list-title" className="font-editorial text-2xl tracking-tight">Your documents</h2><p className="mt-1 text-sm text-muted-foreground">Private files and metadata returned for your authenticated account.</p></div>

        <form onSubmit={applyFilters} aria-label="Document search and filters" className="mb-4 grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_12rem_14rem_auto] xl:items-end">
          <label className="space-y-1"><span className="text-xs font-medium">Search documents</span><Input value={filters.query} maxLength={200} placeholder="Name or project" onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} /></label>
          <label className="space-y-1"><span className="text-xs font-medium">Processing status</span><select value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">All statuses</option><option value="awaiting_upload">Awaiting upload</option><option value="uploaded">Uploaded</option><option value="queued">Queued</option><option value="processing">Processing</option><option value="ready">Ready</option><option value="failed">Failed</option><option value="delete_requested">Removal requested</option><option value="deleted">Removed</option></select></label>
          <label className="space-y-1"><span className="text-xs font-medium">MIME type</span><Input value={filters.mimeType === "all" ? "" : filters.mimeType} placeholder="e.g. application/pdf" onChange={(event) => setFilters((current) => ({ ...current, mimeType: event.target.value || "all" }))} /></label>
          <Button type="submit" variant="outline" disabled={listStatus === "loading"}>Filter documents</Button>
        </form>

        {actionError && <p role="alert" className="mb-3 text-sm text-destructive">{actionError}</p>}
        {actionNotice && <p role="status" className="mb-3 rounded-md border border-border bg-muted/30 p-3 text-sm">{actionNotice}</p>}
        {listStatus === "ready" && hasProcessingDocuments && !moreError && <p role="status" className="mb-3 text-xs text-muted-foreground">One loaded page is checked every five seconds while documents are active. Shown states are the last reported; moved or missing documents may require a full refresh. No processing progress is estimated.</p>}
        {listStatus === "loading" && <p role="status" className="rounded-md border border-border px-4 py-7 text-center text-sm text-muted-foreground">Loading private documents...</p>}
        {listStatus === "error" && <div role="alert" className="rounded-md border border-border px-4 py-6 text-center"><p className="text-sm">{listError}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/documents</p><Button type="button" variant="outline" className="mt-3" onClick={() => setListRefreshKey((key) => key + 1)}>Retry document list</Button></div>}
        {listStatus === "ready" && documents.length === 0 && !nextCursor && !moreError && <div className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center"><FileText aria-hidden="true" className="mx-auto size-6 text-muted-foreground" /><p className="mt-3 font-editorial text-xl">No documents found</p><p className="mt-2 text-sm text-muted-foreground">{urlFilters.query || urlFilters.status !== "all" || urlFilters.mimeType !== "all" ? "Try changing the search or filters." : currentCapabilities ? "Choose a file above to start an upload." : "Upload is unavailable until the document service provides its capabilities."}</p></div>}

         {listStatus === "ready" && documents.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border bg-card px-4 sm:px-5">{documents.map((item) => <li key={item.id} className="min-w-0 py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
             <div className="flex min-w-0 gap-3"><div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><FileText aria-hidden="true" className="size-4" /></div><div className="min-w-0"><h3 className="break-words text-sm font-medium leading-relaxed [overflow-wrap:anywhere]">{item.name}</h3><FileMetadata document={item} />{item.progress?.stage && <p className="mt-2 break-words text-xs text-muted-foreground">Processing stage reported by service: {item.progress.stage.replaceAll("_", " ")}</p>}{item.progress?.percent !== null && item.progress?.percent !== undefined && <div className="mt-2 max-w-sm"><div className="mb-1 text-xs text-muted-foreground">Service-reported processing progress: {item.progress.percent}%</div><div role="progressbar" aria-label={`Processing progress for ${item.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progress.percent} className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${item.progress.percent}%` }} /></div></div>}{item.status === "failed" && <p role="alert" className="mt-2 text-sm text-destructive">{item.failureMessage ?? "The document service reported a processing failure without an explanation."}</p>}</div></div>
             <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 lg:justify-end"><Badge variant={documentStatusVariant(item.status)} className="max-w-full whitespace-normal break-words">{documentStatusLabel(item.status)}</Badge><Button asChild variant="ghost" size="sm"><Link href={`/app/documents/${encodeURIComponent(item.id)}`}>Open</Link></Button>{item.actions.retry && <Button type="button" variant="outline" size="sm" className="whitespace-normal" disabled={mutatingDocumentId !== null} onClick={() => void retryProcessing(item)}>{mutatingDocumentId === item.id && <LoaderCircle aria-hidden="true" className="animate-spin" />}{mutatingDocumentId === item.id ? "Retrying..." : "Retry processing"}</Button>}{item.actions.remove && <ConfirmationDialog trigger={<Button type="button" variant="outline" size="sm" disabled={mutatingDocumentId !== null}>{mutatingDocumentId === item.id ? "Removing..." : "Remove"}</Button>} title="Remove this document?" description="A removal request will be sent to the document service. Deletion and retention are managed by that service." confirmLabel="Remove document" onConfirm={() => void removeDocument(item)} />}</div>
          </div>
        </li>)}</ul>}

        {moreError && <p role="alert" className="mt-3 text-sm text-destructive">{moreError}</p>}
        {listStatus === "ready" && (moreError || (nextCursor && urlPage.page < MAX_URL_PAGE)) && <div className="mt-4 text-center"><Button type="button" variant="outline" disabled={loadingMore} onClick={loadMore}>{loadingMore && <LoaderCircle aria-hidden="true" className="animate-spin" />}{loadingMore ? "Loading..." : moreError ? "Retry loading documents" : "Load more documents"}</Button></div>}
      </section>
    </div>
  );
}
