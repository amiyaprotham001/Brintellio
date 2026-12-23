import type { AssetKind, StorageAccess, StorageAdapter, StorageAsset } from "./contracts.js";
import { MAX_UPLOAD_BYTES, sha256, validateFileContent } from "./file-validation.js";

const MAX_PAGES = 200;
const MAX_EXTRACTED_CHARACTERS = 1_000_000;
const SECTION_CHARACTERS = 8_000;
const SECTION_OVERLAP = 400;
const OCR_MIN_TEXT_CHARACTERS = 40;
const terminalAdapterErrors = new Set([
  "FILE_SIGNATURE_MISMATCH", "TEXT_EXTRACTION_UNAVAILABLE", "TEXT_EXTRACTION_LIMIT",
  "PDF_EXTRACTION_UNAVAILABLE", "PDF_PAGE_LIMIT", "PDF_TEXT_LIMIT",
  "DOCUMENT_OCR_RESPONSE_TOO_LARGE", "DOCUMENT_OCR_RESPONSE_INVALID",
]);

export type ProcessingJob = {
  id: string;
  leaseOwnerId: string;
  ownerId: string;
  workspaceId: string;
  assetId: string;
  processingVersion: string;
  requireEmbeddings: boolean;
};

export type ExtractedPage = { pageNumber: number; text: string };
export type DocumentSection = { sectionNumber: number; pageStart: number; pageEnd: number; text: string };
export type CachedExtraction = {
  pages: readonly ExtractedPage[];
  sections: readonly DocumentSection[];
  embeddings?: readonly (readonly number[])[] | null;
};

export interface MalwareScanner {
  readonly version: string;
  scan(bytes: Uint8Array, filename: string, signal?: AbortSignal): Promise<"clean" | "infected" | "unavailable">;
}

export interface DocumentExtractor {
  readonly version: string;
  extract(bytes: Uint8Array, mimeType: string, maxPages: number, signal?: AbortSignal): Promise<readonly ExtractedPage[]>;
}

export interface DocumentOcr {
  readonly version: string;
  recognizePdf(bytes: Uint8Array, maxPages: number, signal?: AbortSignal): Promise<readonly ExtractedPage[]>;
}

export interface DocumentEmbedder {
  readonly providerId: string;
  readonly modelId: string;
  readonly modelVersion: string;
  embed(sections: readonly DocumentSection[], signal?: AbortSignal): Promise<readonly (readonly number[])[]>;
}

export type DocumentProcessingRepository = {
  loadLeasedAsset(job: ProcessingJob): Promise<StorageAsset | null>;
  markProcessing(ownerId: string, assetId: string, jobId: string, leaseOwnerId: string): Promise<void>;
  findReusableExtraction(ownerId: string, workspaceId: string, sha256: string, version: string): Promise<CachedExtraction | null>;
  commitDocumentResult(input: {
    jobId: string;
    leaseOwnerId: string;
    ownerId: string;
    workspaceId: string;
    assetId: string;
    sha256: string;
    detectedMimeType: string;
    processingVersion: string;
    pages: readonly ExtractedPage[];
    sections: readonly DocumentSection[];
    embeddings: readonly (readonly number[])[] | null;
  }): Promise<void>;
  markProcessingRetryable(input: { ownerId: string; workspaceId: string; assetId: string; jobId: string; leaseOwnerId: string; code: string }): Promise<void>;
  markProcessingFailed(input: { ownerId: string; workspaceId: string; assetId: string; jobId: string; leaseOwnerId: string; status: "quarantined" | "failed"; code: string }): Promise<void>;
};

export type DocumentProcessingDependencies = {
  repository: DocumentProcessingRepository;
  scanners: ReadonlyMap<string, MalwareScanner>;
  extractors: ReadonlyMap<string, DocumentExtractor>;
  ocr?: DocumentOcr;
  embedder?: DocumentEmbedder;
  storageProviders: ReadonlyMap<string, StorageAdapter>;
  workerAccess(ownerId: string, workspaceId: string): Promise<StorageAccess>;
  now?: () => number;
};

export class DocumentProcessingError extends Error {
  constructor(readonly code: string, readonly quarantined = false, readonly retryable = false) { super(code); }
}

export class DocumentProcessor {
  private readonly now: () => number;

  constructor(private readonly dependencies: DocumentProcessingDependencies) {
    this.now = dependencies.now ?? Date.now;
  }

  async process(job: ProcessingJob, signal?: AbortSignal): Promise<{ assetId: string; reused: boolean; pages: number; sections: number }> {
    if (!job.id || !job.leaseOwnerId || !job.ownerId || !job.workspaceId || !job.assetId || !job.processingVersion) {
      throw new DocumentProcessingError("INVALID_JOB");
    }
    const asset = await this.dependencies.repository.loadLeasedAsset(job);
    if (!asset || asset.ownerId !== job.ownerId || asset.workspaceId !== job.workspaceId || asset.id !== job.assetId
      || (asset.status !== "queued" && asset.status !== "processing") || asset.kind !== "document" || asset.privacy !== "private") {
      throw new DocumentProcessingError("ASSET_NOT_PROCESSABLE");
    }
    await this.dependencies.repository.markProcessing(job.ownerId, job.assetId, job.id, job.leaseOwnerId);

    try {
      if (!Number.isSafeInteger(asset.expectedBytes) || asset.expectedBytes < 1 || asset.expectedBytes > MAX_UPLOAD_BYTES) {
        throw new DocumentProcessingError("DOCUMENT_SIZE_LIMIT");
      }
      const storage = this.dependencies.storageProviders.get(asset.providerId);
      if (!storage) throw new DocumentProcessingError("STORAGE_PROVIDER_UNAVAILABLE");
      const access = await this.dependencies.workerAccess(job.ownerId, job.workspaceId);
      const bytes = await storage.download(access, asset.bucket, asset.objectKey, MAX_UPLOAD_BYTES, signal);
      if (bytes.byteLength !== asset.expectedBytes) throw new DocumentProcessingError("DOCUMENT_SIZE_MISMATCH", true);
      const detectedMimeType = validateFileContent(bytes, asset.declaredMimeType, "document");

      const scanner = this.dependencies.scanners.get(asset.providerId) ?? this.dependencies.scanners.get("default");
      if (!scanner) throw new DocumentProcessingError("MALWARE_SCANNER_UNAVAILABLE");
      let scan: "clean" | "infected" | "unavailable";
      try {
        scan = await scanner.scan(bytes, asset.originalFilename, signal);
      } catch {
        throw new DocumentProcessingError("MALWARE_SCAN_UNAVAILABLE", false, true);
      }
      if (scan === "infected") throw new DocumentProcessingError("MALICIOUS_FILE", true);
      if (scan !== "clean") throw new DocumentProcessingError("MALWARE_SCAN_UNAVAILABLE", false, true);

      const digest = sha256(bytes);
      const extractor = this.dependencies.extractors.get(detectedMimeType);
      if (!extractor) throw new DocumentProcessingError("DOCUMENT_EXTRACTOR_UNAVAILABLE");
      const embeddingVersion = job.requireEmbeddings
        ? `:${this.dependencies.embedder?.providerId ?? "missing"}:${this.dependencies.embedder?.modelId ?? "missing"}:${this.dependencies.embedder?.modelVersion ?? "missing"}`
        : "";
      const version = `${job.processingVersion}:${scanner.version}:${extractor.version}${this.dependencies.ocr ? `:${this.dependencies.ocr.version}` : ""}${embeddingVersion}`;
      const cached = await this.dependencies.repository.findReusableExtraction(job.ownerId, job.workspaceId, digest, version);
      if (cached) {
        const embeddings = job.requireEmbeddings
          ? cached.embeddings ?? await this.embed(cached.sections, signal)
          : null;
        await this.dependencies.repository.commitDocumentResult({
          jobId: job.id,
          leaseOwnerId: job.leaseOwnerId,
          ownerId: job.ownerId,
          workspaceId: job.workspaceId,
          assetId: job.assetId,
          sha256: digest,
          detectedMimeType,
          processingVersion: version,
          pages: cached.pages,
          sections: cached.sections,
          embeddings,
        });
        return { assetId: asset.id, reused: true, pages: cached.pages.length, sections: cached.sections.length };
      }

      let pages = await extractor.extract(bytes, detectedMimeType, MAX_PAGES, signal);
      this.validatePages(pages);
      const extractedLength = pages.reduce((sum, page) => sum + page.text.trim().length, 0);
      if (detectedMimeType === "application/pdf" && extractedLength < OCR_MIN_TEXT_CHARACTERS && this.dependencies.ocr) {
        pages = await this.dependencies.ocr.recognizePdf(bytes, MAX_PAGES, signal);
        this.validatePages(pages);
      } else if (detectedMimeType === "application/pdf" && extractedLength < OCR_MIN_TEXT_CHARACTERS) {
        throw new DocumentProcessingError("OCR_REQUIRED_BUT_UNAVAILABLE");
      }
      if (pages.every((page) => page.text.trim().length === 0)) throw new DocumentProcessingError("EMPTY_DOCUMENT_EXTRACTION");

      const sections = chunkPages(pages);
      const embeddings = job.requireEmbeddings ? await this.embed(sections, signal) : null;
      await this.dependencies.repository.commitDocumentResult({
        jobId: job.id,
        leaseOwnerId: job.leaseOwnerId,
        ownerId: job.ownerId,
        workspaceId: job.workspaceId,
        assetId: job.assetId,
        sha256: digest,
        detectedMimeType,
        processingVersion: version,
        pages,
        sections,
        embeddings,
      });
      return { assetId: asset.id, reused: false, pages: pages.length, sections: sections.length };
    } catch (error) {
      const processingError = error instanceof DocumentProcessingError
        ? error
        : (() => {
          const code = signal?.aborted ? "PROCESSING_CANCELLED"
            : error instanceof Error && /^[A-Z0-9_]{1,80}$/.test(error.message) ? error.message
              : "DOCUMENT_PROCESSING_FAILED";
          return new DocumentProcessingError(code, code === "FILE_SIGNATURE_MISMATCH", signal?.aborted === true || !terminalAdapterErrors.has(code));
        })();
      if (processingError.retryable) {
        await this.dependencies.repository.markProcessingRetryable({
          ownerId: job.ownerId, workspaceId: job.workspaceId, assetId: job.assetId, jobId: job.id,
          leaseOwnerId: job.leaseOwnerId, code: processingError.code,
        });
      } else {
        await this.dependencies.repository.markProcessingFailed({
          ownerId: job.ownerId, workspaceId: job.workspaceId, assetId: job.assetId, jobId: job.id,
          leaseOwnerId: job.leaseOwnerId, status: processingError.quarantined ? "quarantined" : "failed", code: processingError.code,
        });
      }
      throw processingError;
    }
  }

  private validatePages(pages: readonly ExtractedPage[]) {
    if (!Array.isArray(pages) || pages.length < 1 || pages.length > MAX_PAGES) throw new DocumentProcessingError("DOCUMENT_PAGE_LIMIT");
    let totalCharacters = 0;
    for (const page of pages) {
      if (!Number.isSafeInteger(page.pageNumber) || page.pageNumber < 1 || typeof page.text !== "string") {
        throw new DocumentProcessingError("DOCUMENT_EXTRACTION_INVALID");
      }
      totalCharacters += page.text.length;
      if (totalCharacters > MAX_EXTRACTED_CHARACTERS) throw new DocumentProcessingError("DOCUMENT_TEXT_LIMIT");
    }
  }

  private async embed(sections: readonly DocumentSection[], signal?: AbortSignal): Promise<readonly (readonly number[])[]> {
    if (!this.dependencies.embedder) throw new DocumentProcessingError("EMBEDDING_PROVIDER_UNAVAILABLE");
    const vectors = await this.dependencies.embedder.embed(sections, signal);
    if (vectors.length !== sections.length || vectors.some((vector) => vector.length < 1 || vector.length > 32_768 || vector.some((value) => !Number.isFinite(value)))) {
      throw new DocumentProcessingError("EMBEDDING_RESULT_INVALID");
    }
    return vectors;
  }
}

export function chunkPages(pages: readonly ExtractedPage[]): DocumentSection[] {
  const sections: DocumentSection[] = [];
  for (const page of pages) {
    const normalized = page.text.replace(/\r\n?/g, "\n").trim();
    let offset = 0;
    while (offset < normalized.length) {
      let end = Math.min(offset + SECTION_CHARACTERS, normalized.length);
      if (end < normalized.length) {
        const boundary = normalized.lastIndexOf("\n", end);
        if (boundary > offset + Math.floor(SECTION_CHARACTERS / 2)) end = boundary;
      }
      const text = normalized.slice(offset, end).trim();
      if (text) sections.push({ sectionNumber: sections.length, pageStart: page.pageNumber, pageEnd: page.pageNumber, text });
      if (end >= normalized.length) break;
      offset = Math.max(offset + 1, end - SECTION_OVERLAP);
    }
  }
  return sections;
}

export function isDocumentKind(kind: AssetKind): boolean { return kind === "document"; }
