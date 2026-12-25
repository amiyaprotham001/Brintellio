import { z } from "zod";
import type { AppConfig } from "./config.js";
import type { ContentFeatureAdapter, ContentFeatureRequest } from "./content-feature-routes.js";
import type { DocumentRagRepository } from "./document-rag.js";
import type { StorageAccess, StorageAsset } from "./storage/contracts.js";
import { MAX_UPLOAD_BYTES } from "./storage/file-validation.js";
import { StorageService, StorageServiceError } from "./storage/service.js";

const uuid = z.string().uuid();
const assetRow = z.object({
  id: uuid,
  owner_id: uuid,
  workspace_id: uuid,
  provider_id: z.enum(["supabase-storage", "cloudinary-images"]),
  bucket: z.string(),
  object_key: z.string(),
  kind: z.enum(["document", "image", "audio"]),
  privacy: z.enum(["private", "public-approved"]),
  original_filename: z.string(),
  declared_mime_type: z.string(),
  detected_mime_type: z.string().nullable(),
  expected_bytes: z.number().int().positive(),
  actual_bytes: z.number().int().nonnegative().nullable(),
  sha256: z.string().nullable(),
  status: z.enum(["pending_upload", "queued", "processing", "ready", "quarantined", "failed", "deleting"]),
  processing_version: z.string().nullable(),
  created_at: z.string(),
}).passthrough();
const pageRow = z.object({ page_number: z.number().int().positive().max(200), text_content: z.string() }).strict();
const pageIndexRow = z.object({ page_number: z.number().int().positive().max(200) }).strict();
const workspaceRow = z.object({ id: uuid }).strict();
const retryCursor = z.object({ createdAt: z.string().datetime(), id: uuid }).strict();
const PAGE_SIZE = 50;

export type DocumentPage = { pageNumber: number; text: string };
export type DocumentListFilters = { q?: string; status?: string; mimeType?: string; cursor?: string };
export type DocumentApiRepository = {
  getPersonalWorkspaceId(ownerId: string): Promise<string | null>;
  getOwnedDocument(ownerId: string, documentId: string): Promise<StorageAsset | null>;
  listDocuments(ownerId: string, workspaceId: string, filters: DocumentListFilters): Promise<{ assets: StorageAsset[]; nextCursor: string | null }>;
  getPage(ownerId: string, asset: StorageAsset, pageNumber: number): Promise<DocumentPage | null>;
  getPageCount(ownerId: string, asset: StorageAsset): Promise<number>;
  retryFailedDocument(ownerId: string, accessToken: string, documentId: string): Promise<StorageAsset | null>;
};

export class SupabaseDocumentApiRepository implements DocumentApiRepository {
  private readonly restUrl: string;

  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY || !config.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("DOCUMENT_API_DATABASE_NOT_CONFIGURED");
    }
    this.restUrl = `${config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  }

  async getPersonalWorkspaceId(ownerId: string): Promise<string | null> {
    if (!uuid.safeParse(ownerId).success) return null;
    const rows = await this.select("personal_workspaces", { select: "id", owner_id: `eq.${ownerId}`, limit: "1" });
    const parsed = z.array(workspaceRow).safeParse(rows);
    return parsed.success ? parsed.data[0]?.id ?? null : null;
  }

  async getOwnedDocument(ownerId: string, documentId: string): Promise<StorageAsset | null> {
    if (!uuid.safeParse(ownerId).success || !uuid.safeParse(documentId).success) return null;
    const rows = await this.select("storage_assets", {
      select: assetSelect,
      id: `eq.${documentId}`,
      owner_id: `eq.${ownerId}`,
      kind: "eq.document",
      privacy: "eq.private",
      limit: "1",
    });
    return parseAssetRows(rows)[0] ?? null;
  }

  async listDocuments(ownerId: string, workspaceId: string, filters: DocumentListFilters): Promise<{ assets: StorageAsset[]; nextCursor: string | null }> {
    if (!uuid.safeParse(ownerId).success || !uuid.safeParse(workspaceId).success) return { assets: [], nextCursor: null };
    if (filters.status === "deleted" || filters.status === "uploaded") return { assets: [], nextCursor: null };
    const after = decodeCursor(filters.cursor);
    const statusFilter = filters.status === "failed" ? "in.(failed,quarantined)"
      : filters.status === "awaiting_upload" ? "eq.pending_upload"
        : filters.status === "delete_requested" ? "eq.deleting"
          : filters.status ? `eq.${filters.status}` : undefined;
    const searchText = filters.q?.normalize("NFKC").replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().replace(/\s+/g, " ").slice(0, 200);
    const rows = await this.select("storage_assets", {
      select: assetSelect,
      owner_id: `eq.${ownerId}`,
      workspace_id: `eq.${workspaceId}`,
      kind: "eq.document",
      privacy: "eq.private",
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(filters.mimeType ? { declared_mime_type: `eq.${filters.mimeType}` } : {}),
      ...(searchText ? { original_filename: `ilike.*${searchText}*` } : {}),
      ...(after ? { or: `(created_at.lt.${after.createdAt},and(created_at.eq.${after.createdAt},id.lt.${after.id}))` } : {}),
      order: "created_at.desc,id.desc",
      limit: String(PAGE_SIZE + 1),
    });
    const assets = parseAssetRows(rows);
    const hasMore = assets.length > PAGE_SIZE;
    const visible = assets.slice(0, PAGE_SIZE);
    const last = visible.at(-1);
    return {
      assets: visible,
      nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
    };
  }

  async getPage(ownerId: string, asset: StorageAsset, pageNumber: number): Promise<DocumentPage | null> {
    if (!uuid.safeParse(ownerId).success || !asset.processingVersion || !Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 200) return null;
    const rows = await this.select("document_pages", {
      select: "page_number,text_content",
      owner_id: `eq.${ownerId}`,
      workspace_id: `eq.${asset.workspaceId}`,
      asset_id: `eq.${asset.id}`,
      processing_version: `eq.${asset.processingVersion}`,
      page_number: `eq.${pageNumber}`,
      limit: "1",
    });
    const parsed = z.array(pageRow).safeParse(rows);
    if (!parsed.success) throw new Error("DOCUMENT_PAGE_RESPONSE_INVALID");
    const row = parsed.data[0];
    return row ? { pageNumber: row.page_number, text: row.text_content } : null;
  }

  async getPageCount(ownerId: string, asset: StorageAsset): Promise<number> {
    if (!uuid.safeParse(ownerId).success || !asset.processingVersion) return 0;
    const rows = await this.select("document_pages", {
      select: "page_number",
      owner_id: `eq.${ownerId}`,
      workspace_id: `eq.${asset.workspaceId}`,
      asset_id: `eq.${asset.id}`,
      processing_version: `eq.${asset.processingVersion}`,
      order: "page_number.asc",
      limit: "200",
    });
    const parsed = z.array(pageIndexRow).safeParse(rows);
    if (!parsed.success) throw new Error("DOCUMENT_PAGE_INDEX_RESPONSE_INVALID");
    return parsed.data.length;
  }

  async retryFailedDocument(ownerId: string, accessToken: string, documentId: string): Promise<StorageAsset | null> {
    if (!uuid.safeParse(ownerId).success || !uuid.safeParse(documentId).success || !accessToken || !this.config.SUPABASE_ANON_KEY) return null;
    const response = await this.fetcher(new URL(`${this.restUrl}/rpc/retry_failed_document_processing`), {
      method: "POST",
      headers: {
        apikey: this.config.SUPABASE_ANON_KEY,
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ p_asset_id: documentId }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (response.status === 204) return null;
    if (!response.ok) throw new Error("DOCUMENT_RETRY_FAILED");
    const result: unknown = await response.json();
    const rows = Array.isArray(result) ? result : result ? [result] : [];
    const asset = parseAssetRows(rows)[0] ?? null;
    return asset?.ownerId === ownerId && asset.id === documentId ? asset : null;
  }

  private async select(table: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(`${this.restUrl}/${table}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    const response = await this.fetcher(url, {
      method: "GET",
      headers: { apikey: key, authorization: `Bearer ${key}`, accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error("DOCUMENT_API_DATABASE_READ_FAILED");
    return response.json() as Promise<unknown>;
  }
}

const assetSelect = "id,owner_id,workspace_id,provider_id,bucket,object_key,kind,privacy,original_filename,declared_mime_type,detected_mime_type,expected_bytes,actual_bytes,sha256,status,processing_version,created_at";

function parseAssetRows(value: unknown): StorageAsset[] {
  const parsed = z.array(assetRow).safeParse(value);
  if (!parsed.success) throw new Error("DOCUMENT_ASSET_RESPONSE_INVALID");
  return parsed.data.map(toAsset);
}

function toAsset(row: z.infer<typeof assetRow>): StorageAsset {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    providerId: row.provider_id,
    bucket: row.bucket,
    objectKey: row.object_key,
    kind: row.kind,
    privacy: row.privacy,
    originalFilename: row.original_filename,
    declaredMimeType: row.declared_mime_type,
    expectedBytes: row.expected_bytes,
    actualBytes: row.actual_bytes,
    sha256: row.sha256,
    detectedMimeType: row.detected_mime_type,
    status: row.status,
    processingVersion: row.processing_version,
    createdAt: row.created_at,
  };
}

function encodeCursor(cursor: { createdAt: string; id: string }): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | undefined) {
  if (!cursor || cursor.length > 2_048 || !/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  try {
    const parsed = retryCursor.safeParse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createDocumentApiAdapters(input: {
  config: AppConfig;
  repository: DocumentApiRepository;
  ragRepository: Pick<DocumentRagRepository, "getReadyDocument" | "searchSections">;
  storageService: StorageService;
}): Partial<Record<ContentFeatureRequest["operation"], ContentFeatureAdapter>> {
  const { config, repository, ragRepository, storageService } = input;
  const ready = async (request: ContentFeatureRequest) => {
    if (!request.resourceId) return null;
    const document = await repository.getOwnedDocument(request.actorId, request.resourceId);
    return document?.status === "ready" ? document : null;
  };
  const capabilities: ContentFeatureAdapter = async () => storageService.canProcessDocuments()
    ? { body: { data: {
      maxFileSizeBytes: MAX_UPLOAD_BYTES,
      duplicateBehavior: "allow",
      formats: [
        { mimeType: "application/pdf", extensions: ["pdf"], label: "PDF" },
        { mimeType: "text/plain", extensions: ["txt"], label: "Plain text" },
      ],
    } } }
    : unavailable("DOCUMENT_PROCESSING_UNAVAILABLE", "Document upload and processing are not currently available.");
  const list: ContentFeatureAdapter = async (request) => {
    if (request.query.cursor && !decodeCursor(request.query.cursor)) {
      return { status: 400, body: { error: { code: "INVALID_DOCUMENT_CURSOR", message: "The document page cursor is invalid." } } };
    }
    const workspaceId = await repository.getPersonalWorkspaceId(request.actorId);
    if (!workspaceId) return notFound("DOCUMENT_WORKSPACE_NOT_FOUND", "The personal workspace was not found.");
    const result = await repository.listDocuments(request.actorId, workspaceId, request.query);
    return { body: { data: result.assets.map((asset) => mapDocument(asset, storageService.canProcessDocuments())), page: { nextCursor: result.nextCursor } } };
  };
  const upload: ContentFeatureAdapter = async (request) => {
    const body = request.body as { name: string; mime: string; size: number };
    const workspaceId = await repository.getPersonalWorkspaceId(request.actorId);
    if (!workspaceId) return notFound("DOCUMENT_WORKSPACE_NOT_FOUND", "The personal workspace was not found.");
    const access = storageAccess(request, config);
    const grant = await storageService.createUploadGrant({ ownerId: request.actorId, workspaceId, access }, {
      workspaceId,
      kind: "document",
      filename: body.name,
      contentType: body.mime,
      expectedBytes: body.size,
    });
    const uploadToken = grant.upload.headers["x-storage-upload-grant"];
    if (!uploadToken) return unavailable("UPLOAD_GRANT_INVALID", "The storage service returned an incomplete upload grant.");
    return { status: 201, body: { data: {
      id: grant.assetId,
      uploadToken,
      upload: { ...grant.upload, url: `/api/backend/v1/storage/uploads/${encodeURIComponent(grant.assetId)}` },
    } } };
  };
  const completeUpload: ContentFeatureAdapter = async (request) => {
    const documentId = request.resourceId ?? "";
    const body = request.body as { uploadToken: string };
    const document = await repository.getOwnedDocument(request.actorId, documentId);
    if (!document) return notFound();
    const result = await storageService.finalizeUploadWithGrant({
      ownerId: request.actorId,
      workspaceId: document.workspaceId,
      access: storageAccess(request, config),
    }, documentId, body.uploadToken, request.signal);
    return { status: 202, body: { data: { id: result.assetId, status: result.status } } };
  };
  const retry: ContentFeatureAdapter = async (request) => {
    if (!storageService.canProcessDocuments()) return unavailable("DOCUMENT_PROCESSING_UNAVAILABLE", "Document processing is not currently available.");
    const document = await repository.getOwnedDocument(request.actorId, request.resourceId ?? "");
    if (!document) return notFound();
    if (document.status !== "failed") return conflict("DOCUMENT_NOT_RETRYABLE", "The document is not in a retryable state.");
    const asset = await repository.retryFailedDocument(request.actorId, request.accessToken, request.resourceId ?? "");
    if (!asset) return conflict("DOCUMENT_RETRY_LIMIT_REACHED", "The document cannot be retried again.");
    return { status: 202, body: { data: { id: asset.id, status: mapStatus(asset.status) } } };
  };
  const remove: ContentFeatureAdapter = async (request) => {
    const asset = await repository.getOwnedDocument(request.actorId, request.resourceId ?? "");
    if (!asset) return notFound();
    try {
      const result = await storageService.deleteAsset({ ownerId: request.actorId, workspaceId: asset.workspaceId, access: storageAccess(request, config) }, asset.id);
      return { status: 202, body: { data: { id: result.assetId, status: mapStatus(result.status) } } };
    } catch (error) {
      if (error instanceof StorageServiceError && error.code === "PROCESSING_UNAVAILABLE") return unavailable(error.code, "Document removal is not currently available.");
      throw error;
    }
  };
  const viewer: ContentFeatureAdapter = async (request) => {
    const asset = await repository.getOwnedDocument(request.actorId, request.resourceId ?? "");
    if (!asset) return notFound();
    const status = mapStatus(asset.status);
    const isReady = status === "ready";
    const pageNumber = Number(request.query.page ?? "1");
    const pageCount = isReady ? await repository.getPageCount(request.actorId, asset) : null;
    const page = isReady ? await repository.getPage(request.actorId, asset, pageNumber) : null;
    if (isReady && !page) return notFound("DOCUMENT_PAGE_NOT_FOUND", "The requested document page was not found.");
    const isPdf = asset.detectedMimeType === "application/pdf" || asset.declaredMimeType === "application/pdf";
    return { body: { data: {
      document: mapDocument(asset),
      viewer: {
        type: isReady ? isPdf ? "pdf" : "text" : "unsupported",
        pageNumber,
        pageCount,
        pageReference: isReady ? `Page ${pageNumber}` : null,
        text: isReady && !isPdf ? page?.text ?? "" : null,
        contentUrl: isReady && isPdf ? `/api/backend/v1/documents/${encodeURIComponent(asset.id)}/content` : null,
        unsupportedReason: isReady ? null : status === "failed" ? "Document processing failed." : "Document processing has not completed.",
      },
      capabilities: {
        zoom: isReady && isPdf,
        fitToWidth: isReady,
        search: isReady,
        textSelection: isReady && !isPdf,
        download: isReady,
      },
      downloadUrl: isReady ? `/api/backend/v1/documents/${encodeURIComponent(asset.id)}/download` : null,
      download: { filename: asset.originalFilename },
    } } };
  };
  const search: ContentFeatureAdapter = async (request) => {
    const document = await ready(request);
    if (!document) return notFound();
    const ragDocument = await ragRepository.getReadyDocument(request.actorId, document.id);
    if (!ragDocument) return notFound();
    const sections = await ragRepository.searchSections(request.actorId, document.workspaceId, ragDocument, request.query.q ?? "");
    const matches = sections.map((section) => ({
      pageNumber: section.page_start,
      pageReference: section.page_start === section.page_end ? `Page ${section.page_start}` : `Pages ${section.page_start}-${section.page_end}`,
      snippet: section.text_content.slice(0, 1_200),
    }));
    return { body: { data: { matches } } };
  };
  const content = (attachment: boolean): ContentFeatureAdapter => async (request) => {
    const asset = await ready(request);
    if (!asset) return notFound();
    const result = await storageService.downloadDocument({
      ownerId: request.actorId,
      workspaceId: asset.workspaceId,
      access: storageAccess(request, config),
    }, asset.id, request.signal);
    const mime = result.asset.detectedMimeType ?? result.asset.declaredMimeType;
    if (mime !== "application/pdf" && mime !== "text/plain") return notFound();
    const filename = safeDispositionFilename(result.asset.originalFilename);
    return new Response(toArrayBuffer(result.bytes), {
      status: 200,
      headers: {
        "content-type": mime,
        "content-length": String(result.bytes.byteLength),
        "content-disposition": `${attachment ? "attachment" : "inline"}; filename="${filename}"`,
        "x-content-type-options": "nosniff",
      },
    });
  };
  const download = content(true);
  const stream = content(false);
  const protectStorage: (handler: ContentFeatureAdapter) => ContentFeatureAdapter = (handler) => async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      if (error instanceof StorageServiceError) return storageFailure(error);
      throw error;
    }
  };

  return {
    "documents.capabilities": capabilities,
    "documents.list": list,
    "documents.upload": protectStorage(upload),
    "documents.completeUpload": protectStorage(completeUpload),
    "documents.retry": retry,
    "documents.remove": protectStorage(remove),
    "documents.viewer": viewer,
    "documents.search": search,
    "documents.content": protectStorage(stream),
    "documents.download": protectStorage(download),
  };
}

function mapDocument(asset: StorageAsset, processingAvailable = false) {
  const status = mapStatus(asset.status);
  return {
    id: asset.id,
    name: asset.originalFilename,
    mimeType: asset.detectedMimeType ?? asset.declaredMimeType,
    sizeBytes: asset.actualBytes ?? asset.expectedBytes,
    status,
    createdAt: asset.createdAt,
    progress: status === "queued" || status === "processing" ? { stage: status, percent: null } : null,
    actions: { retry: processingAvailable && asset.status === "failed", remove: false },
  };
}

function mapStatus(status: StorageAsset["status"]): string {
  if (status === "pending_upload") return "awaiting_upload";
  if (status === "quarantined") return "failed";
  if (status === "deleting") return "delete_requested";
  return status;
}

function storageAccess(request: ContentFeatureRequest, config: AppConfig): StorageAccess {
  return { ownerId: request.actorId, accessToken: request.accessToken, apiKey: config.SUPABASE_ANON_KEY ?? "" };
}

function safeDispositionFilename(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "document";
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const result = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(result).set(bytes);
  return result;
}

function notFound(code = "DOCUMENT_NOT_FOUND", message = "The document was not found.") {
  return { status: 404, body: { error: { code, message } } };
}

function unavailable(code = "DOCUMENT_UNAVAILABLE", message = "The document service is temporarily unavailable.") {
  return { status: 503, body: { error: { code, message } } };
}

function conflict(code: string, message: string) {
  return { status: 409, body: { error: { code, message } } };
}

function storageFailure(error: StorageServiceError) {
  if (error.code === "STORAGE_AUTH_REQUIRED") return { status: 401, body: { error: { code: error.code, message: "A valid user session is required." } } };
  if (error.code === "WORKSPACE_ACCESS_DENIED") return { status: 403, body: { error: { code: error.code, message: "The workspace operation is not permitted." } } };
  if (error.code === "UPLOAD_SIZE_LIMIT") return { status: 413, body: { error: { code: error.code, message: "The document exceeds the supported upload limit." } } };
  if (error.code === "UNSUPPORTED_MEDIA_TYPE") return { status: 415, body: { error: { code: error.code, message: "The document format is not supported." } } };
  if (["ASSET_NOT_FOUND", "ASSET_NOT_READY"].includes(error.code)) return notFound();
  if (["UPLOAD_GRANT_INVALID", "ASSET_STATE_CONFLICT", "UPLOAD_METADATA_MISMATCH", "FILE_SIGNATURE_MISMATCH"].includes(error.code)) {
    return { status: 400, body: { error: { code: error.code, message: "The document upload request is invalid or has expired." } } };
  }
  return unavailable(error.code, "The document storage service is temporarily unavailable.");
}
