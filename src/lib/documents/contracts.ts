import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";

export type SupportedDocumentFormat = { mimeType: string; extensions: string[]; label: string };
export type DocumentCapabilities = {
  maxFileSizeBytes: number;
  duplicateBehavior: "reject" | "reuse" | "allow";
  formats: SupportedDocumentFormat[];
};
export type DocumentItem = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  createdAt: string;
  failureMessage: string | null;
  progress: { stage: string | null; percent: number | null } | null;
  actions: { retry: boolean; remove: boolean };
};
export type DocumentList = { items: DocumentItem[]; nextCursor: string | null };

export function isAllowedDocumentStorageOrigin(origin: string, appOrigin: string) {
  if (origin === appOrigin) return true;
  const configuredOrigins = process.env.NEXT_PUBLIC_UPLOAD_ORIGINS?.split(",") ?? [];
  return configuredOrigins.some((value) => {
    const candidate = value.trim();
    if (!candidate) return false;
    try {
      const url = new URL(candidate);
      return url.protocol === "https:"
        && !url.username
        && !url.password
        && url.pathname === "/"
        && !url.search
        && !url.hash
        && candidate === url.origin
        && origin === url.origin;
    } catch {
      return false;
    }
  });
}

const documentStatusLabels: Record<string, string> = {
  awaiting_upload: "Awaiting upload",
  uploaded: "Uploaded",
  queued: "Queued",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
  delete_requested: "Removal requested",
  deleted: "Removed",
};

export function documentStatusLabel(status: string) {
  return documentStatusLabels[status] ?? status.replaceAll("_", " ");
}

export function documentStatusVariant(status: string): "info" | "success" | "warning" | "destructive" | "outline" {
  if (status === "ready") return "success";
  if (status === "failed") return "destructive";
  if (status === "delete_requested" || status === "awaiting_upload") return "warning";
  if (status === "deleted") return "outline";
  return "info";
}

export function parseDocumentCapabilities(value: unknown): DocumentCapabilities | null {
  if (!isRecord(value)) return null;
  const data = isRecord(value.data) ? value.data : value;
  if (typeof data.maxFileSizeBytes !== "number" || !Number.isSafeInteger(data.maxFileSizeBytes) || data.maxFileSizeBytes <= 0) return null;
  if (data.duplicateBehavior !== "reject" && data.duplicateBehavior !== "reuse" && data.duplicateBehavior !== "allow") return null;
  if (!Array.isArray(data.formats)) return null;

  const formats = data.formats.flatMap((item): SupportedDocumentFormat[] => {
    if (!isRecord(item) || typeof item.mimeType !== "string" || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9.+-]+$/i.test(item.mimeType)) return [];
    if (!Array.isArray(item.extensions)) return [];
    const extensions = [...new Set(item.extensions.filter((extension): extension is string => typeof extension === "string").map((extension) => extension.trim().replace(/^\./, "").toLowerCase()).filter((extension) => /^[a-z0-9]{1,12}$/.test(extension)))];
    if (!extensions.length) return [];
    return [{ mimeType: item.mimeType.toLowerCase(), extensions, label: optionalText(item.label) ?? extensions.map((extension) => extension.toUpperCase()).join(" / ") }];
  });
  if (!formats.length) return null;
  return { maxFileSizeBytes: data.maxFileSizeBytes, duplicateBehavior: data.duplicateBehavior, formats };
}

function parseDocumentItem(value: unknown): DocumentItem | null {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.name !== "string" || typeof value.mimeType !== "string" || typeof value.sizeBytes !== "number" || !Number.isFinite(value.sizeBytes) || value.sizeBytes < 0 || typeof value.status !== "string") return null;
  const createdAt = validDate(value.createdAt);
  if (!createdAt) return null;
  const progress = isRecord(value.progress) ? value.progress : null;
  const percent = progress?.percent;
  return {
    id: value.id,
    name: value.name,
    mimeType: value.mimeType,
    sizeBytes: value.sizeBytes,
    status: value.status,
    createdAt,
    failureMessage: value.status === "failed" ? "The document service reported a processing failure. Details are not available here." : null,
    progress: progress ? {
      stage: optionalText(progress.stage),
      percent: typeof percent === "number" && Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : null,
    } : null,
    actions: isRecord(value.actions) ? { retry: value.actions.retry === true, remove: value.actions.remove === true } : { retry: false, remove: false },
  };
}

export function parseDocumentList(value: unknown): DocumentList | null {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page)) return null;
  const items = value.data.map(parseDocumentItem);
  const nextCursor = value.page.nextCursor;
  if (items.some((item) => item === null) || (nextCursor !== null && typeof nextCursor !== "string")) return null;
  return { items: items as DocumentItem[], nextCursor: nextCursor as string | null };
}

export function documentListUrl(filters: { query: string; status: string; mimeType: string }, cursor: string | null) {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.mimeType !== "all") params.set("mimeType", filters.mimeType);
  if (cursor) params.set("cursor", cursor);
  return `/api/v1/documents?${params.toString()}`;
}

export function formatDocumentSize(size: number) {
  if (size < 1024) return `${size} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

export function validateDocumentFile(file: File, capabilities: DocumentCapabilities) {
  if (file.size <= 0) return { error: "The selected file is empty." };
  if (file.size > capabilities.maxFileSizeBytes) return { error: `This file exceeds the backend limit of ${formatDocumentSize(capabilities.maxFileSizeBytes)}.` };
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const format = capabilities.formats.find((item) => item.extensions.includes(extension));
  if (!format) return { error: "This file extension is not supported by the configured document service." };
  if (file.type && file.type.toLowerCase() !== format.mimeType) return { error: "The file type does not match a format the document service reports as supported." };
  return { error: "", format };
}
