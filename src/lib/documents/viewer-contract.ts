import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";
import { isAllowedDocumentStorageOrigin } from "./contracts";

export type DocumentViewerResponse = {
  document: {
    id: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
    status: string;
    createdAt: string;
    failureMessage: string | null;
  };
  viewer: {
    type: "pdf" | "text" | "unsupported";
    pageNumber: number;
    pageCount: number | null;
    pageReference: string | null;
    text: string | null;
    contentUrl: string | null;
    unsupportedReason: string | null;
  };
  capabilities: { zoom: boolean; fitToWidth: boolean; search: boolean; textSelection: boolean };
  download: { url: string; filename: string } | null;
};

export type DocumentSearchMatch = { pageNumber: number; pageReference: string | null; snippet: string };

export function safeDocumentResourceUrl(value: unknown, documentId: string, origin: string, externalHttps = false) {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value, origin);
    if (url.username || url.password || url.hash) return null;
    if (url.origin === origin) {
      const prefixes = [
        `/api/v1/documents/${encodeURIComponent(documentId)}/`,
        `/api/backend/v1/documents/${encodeURIComponent(documentId)}/`,
      ];
      const prefix = prefixes.find((candidate) => url.pathname.startsWith(candidate));
      if (prefix && !/%(?:25|2f|5c|2e)/i.test(url.pathname.slice(prefix.length))) return url.toString();
      return null;
    }
    if (externalHttps && url.protocol === "https:" && isAllowedDocumentStorageOrigin(url.origin, origin)) return url.toString();
    return null;
  } catch {
    return null;
  }
}

export function parseDocumentViewer(value: unknown, documentId: string, origin: string): DocumentViewerResponse | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  const data = value.data;
  const document = isRecord(data.document) ? data.document : null;
  const viewer = isRecord(data.viewer) ? data.viewer : null;
  const caps = isRecord(data.capabilities) ? data.capabilities : null;
  if (!document || document.id !== documentId || typeof document.name !== "string" || typeof document.mimeType !== "string" || typeof document.sizeBytes !== "number" || !Number.isFinite(document.sizeBytes) || document.sizeBytes < 0 || typeof document.status !== "string" || !validDate(document.createdAt) || !viewer || !caps) return null;

  const type = viewer.type === "pdf" || viewer.type === "text" ? viewer.type : "unsupported";
  const pageNumber = typeof viewer.pageNumber === "number" ? viewer.pageNumber : 1;
  const pageCount = typeof viewer.pageCount === "number" ? viewer.pageCount : null;
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || (type !== "unsupported" && pageCount === null) || (pageCount !== null && (!Number.isSafeInteger(pageCount) || pageCount < pageNumber))) return null;

  const contentUrl = type === "pdf" ? safeDocumentResourceUrl(viewer.contentUrl, documentId, origin) : null;
  const resolvedType = type === "pdf" && !contentUrl ? "unsupported" : type;
  const downloadUrl = caps.download === true ? safeDocumentResourceUrl(data.downloadUrl, documentId, origin, true) : null;
  return {
    document: {
      id: document.id,
      name: document.name,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      status: document.status,
      createdAt: validDate(document.createdAt) as string,
      failureMessage: document.status === "failed" ? "The document service reported a processing failure. Details are not available here." : null,
    },
    viewer: {
      type: resolvedType,
      pageNumber,
      pageCount: typeof pageCount === "number" ? pageCount : null,
      pageReference: optionalText(viewer.pageReference),
      text: typeof viewer.text === "string" ? viewer.text : null,
      contentUrl,
      unsupportedReason: optionalText(viewer.unsupportedReason) ?? (type === "pdf" && !contentUrl ? "An authorized same-origin PDF stream was not provided." : null),
    },
    capabilities: {
      zoom: caps.zoom === true,
      fitToWidth: caps.fitToWidth === true,
      search: caps.search === true,
      textSelection: caps.textSelection === true,
    },
    download: downloadUrl ? { url: downloadUrl, filename: optionalText(isRecord(data.download) ? data.download.filename : null) ?? document.name } : null,
  };
}

export function parseDocumentSearch(value: unknown, pageCount: number | null = null): DocumentSearchMatch[] | null {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.matches)) return null;
  const matches = value.data.matches.flatMap((item): DocumentSearchMatch[] => {
    if (!isRecord(item) || typeof item.pageNumber !== "number" || !Number.isSafeInteger(item.pageNumber) || item.pageNumber < 1 || item.pageNumber > 10_000 || (pageCount !== null && item.pageNumber > pageCount) || typeof item.snippet !== "string") return [];
    return [{ pageNumber: item.pageNumber, pageReference: optionalText(item.pageReference), snippet: item.snippet }];
  });
  if (matches.length !== value.data.matches.length) return null;
  return matches;
}
