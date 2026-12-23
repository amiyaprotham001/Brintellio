import { describe, expect, it, vi } from "vitest";
import type { SignedStorageUrl, StorageAccess, StorageAdapter, StorageAsset } from "../../src/storage/contracts.js";
import { AudioJobProcessor, type AudioJob, type AudioJobRepository, type AudioProvider } from "../../src/storage/audio-processing.js";
import { StorageDeletionProcessor } from "../../src/storage/deletion-processing.js";
import { DocumentProcessor, type DocumentExtractor, type DocumentProcessingDependencies, type ProcessingJob } from "../../src/storage/document-processing.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const assetId = "30000000-0000-4000-8000-000000000003";
const textBytes = new TextEncoder().encode("A clean document that contains enough text for extraction and indexing.");
const access: StorageAccess = { ownerId, accessToken: "worker-token", apiKey: "anon-key" };

const documentAsset = (overrides: Partial<StorageAsset> = {}): StorageAsset => ({
  id: assetId,
  ownerId,
  workspaceId,
  providerId: "supabase-storage",
  bucket: "brintellio-private-assets",
  objectKey: `${ownerId}/${workspaceId}/${assetId}/notes.txt`,
  kind: "document",
  privacy: "private",
  originalFilename: "notes.txt",
  declaredMimeType: "text/plain",
  expectedBytes: textBytes.byteLength,
  actualBytes: textBytes.byteLength,
  sha256: null,
  detectedMimeType: null,
  status: "queued",
  processingVersion: "document-v1",
  createdAt: new Date().toISOString(),
  ...overrides,
});

const documentJob: ProcessingJob = { id: "40000000-0000-4000-8000-000000000004", leaseOwnerId: "40000000-0000-4000-8000-000000000005", ownerId, workspaceId, assetId, processingVersion: "document-v1", requireEmbeddings: false };

function documentHarness(options: { bytes?: Uint8Array; scan?: "clean" | "infected" | "unavailable"; scannerConfigured?: boolean; pages?: { pageNumber: number; text: string }[]; cache?: { pages: { pageNumber: number; text: string }[]; sections: { sectionNumber: number; pageStart: number; pageEnd: number; text: string }[] } | null; ocr?: boolean } = {}) {
  const repository = {
    loadLeasedAsset: vi.fn(async () => documentAsset()),
    markProcessing: vi.fn(async () => {}),
    findReusableExtraction: vi.fn(async () => options.cache ?? null),
    commitDocumentResult: vi.fn(async () => {}),
    markProcessingRetryable: vi.fn(async () => {}),
    markProcessingFailed: vi.fn(async () => {}),
  };
  const storage: StorageAdapter = {
    providerId: "supabase-storage",
    upload: vi.fn(async () => ({ size: 0, contentType: "text/plain", etag: null })),
    download: vi.fn(async () => options.bytes ?? textBytes),
    delete: vi.fn(async () => {}),
    head: vi.fn(async () => ({ size: 0, contentType: "text/plain", etag: null })),
    createSignedUploadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "/upload", method: "PUT", headers: {}, expiresAt: new Date().toISOString() })),
    createSignedDownloadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "https://storage.example/signed", method: "GET", headers: {}, expiresAt: new Date().toISOString() })),
  };
  const extractor: DocumentExtractor = {
    version: "txt-v1",
    extract: vi.fn(async () => options.pages ?? [{ pageNumber: 1, text: new TextDecoder().decode(textBytes) }]),
  };
  const ocr = { version: "ocr-v1", recognizePdf: vi.fn(async () => [{ pageNumber: 1, text: "OCR output recognized from scanned page." }]) };
  const dependencies: DocumentProcessingDependencies = {
    repository,
    scanners: new Map(options.scannerConfigured === false ? [] : [["default", { version: "scan-v1", scan: vi.fn(async () => options.scan ?? "clean") }]]),
    extractors: new Map([["text/plain", extractor], ["application/pdf", extractor]]),
    ...(options.ocr ? { ocr } : {}),
    storageProviders: new Map([[storage.providerId, storage]]),
    workerAccess: vi.fn(async () => access),
  };
  return { processor: new DocumentProcessor(dependencies), repository, storage, extractor, ocr };
}

describe("document processing", () => {
  it("scans, extracts, chunks, hashes, and commits only verified private content", async () => {
    const state = documentHarness();
    const result = await state.processor.process(documentJob);
    expect(result).toMatchObject({ assetId, reused: false, pages: 1, sections: 1 });
    expect(state.repository.commitDocumentResult).toHaveBeenCalledWith(expect.objectContaining({
      ownerId,
      workspaceId,
      assetId,
      detectedMimeType: "text/plain",
      pages: expect.any(Array),
      sections: expect.any(Array),
      embeddings: null,
    }));
  });

  it("does not expose results for another owner's job", async () => {
    const state = documentHarness();
    vi.mocked(state.repository.loadLeasedAsset).mockResolvedValueOnce(documentAsset({ ownerId: "50000000-0000-4000-8000-000000000005" }));
    await expect(state.processor.process(documentJob)).rejects.toMatchObject({ code: "ASSET_NOT_PROCESSABLE" });
    expect(state.repository.commitDocumentResult).not.toHaveBeenCalled();
  });

  it("quarantines malicious files and retries scanner outages without extraction", async () => {
    const infected = documentHarness({ scan: "infected" });
    await expect(infected.processor.process(documentJob)).rejects.toMatchObject({ code: "MALICIOUS_FILE", quarantined: true });
    expect(infected.repository.markProcessingFailed).toHaveBeenCalledWith(expect.objectContaining({ ownerId, assetId, leaseOwnerId: documentJob.leaseOwnerId, status: "quarantined", code: "MALICIOUS_FILE" }));
    expect(infected.extractor.extract).not.toHaveBeenCalled();

    const unavailable = documentHarness({ scan: "unavailable" });
    await expect(unavailable.processor.process(documentJob)).rejects.toMatchObject({ code: "MALWARE_SCAN_UNAVAILABLE", retryable: true });
    expect(unavailable.repository.markProcessingRetryable).toHaveBeenCalledWith(expect.objectContaining({ code: "MALWARE_SCAN_UNAVAILABLE" }));
    expect(unavailable.repository.markProcessingFailed).not.toHaveBeenCalled();
    expect(unavailable.repository.commitDocumentResult).not.toHaveBeenCalled();

    const notConfigured = documentHarness({ scannerConfigured: false });
    await expect(notConfigured.processor.process(documentJob)).rejects.toMatchObject({ code: "MALWARE_SCANNER_UNAVAILABLE", quarantined: false, retryable: false });
    expect(notConfigured.repository.markProcessingFailed).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", code: "MALWARE_SCANNER_UNAVAILABLE" }));
  });

  it("reuses owner-scoped extraction and performs OCR only for low-text PDF pages", async () => {
    const cached = documentHarness({ cache: { pages: [{ pageNumber: 1, text: "Cached text" }], sections: [{ sectionNumber: 0, pageStart: 1, pageEnd: 1, text: "Cached text" }] } });
    await expect(cached.processor.process(documentJob)).resolves.toMatchObject({ reused: true });
    expect(cached.extractor.extract).not.toHaveBeenCalled();

    const pdf = new TextEncoder().encode("%PDF-1.7" + "x".repeat(20));
    const ocrState = documentHarness({ bytes: pdf, pages: [{ pageNumber: 1, text: "" }], ocr: true });
    vi.mocked(ocrState.storage.download).mockResolvedValueOnce(pdf);
    vi.mocked(ocrState.repository.loadLeasedAsset).mockResolvedValueOnce(documentAsset({ declaredMimeType: "application/pdf", expectedBytes: pdf.byteLength }));
    await expect(ocrState.processor.process(documentJob)).resolves.toMatchObject({ reused: false, pages: 1 });
    expect(ocrState.ocr.recognizePdf).toHaveBeenCalledOnce();
  });

  it("fails closed on size mismatch, extraction failure, and missing OCR", async () => {
    const mismatch = documentHarness({ bytes: new TextEncoder().encode("short") });
    await expect(mismatch.processor.process(documentJob)).rejects.toMatchObject({ code: "DOCUMENT_SIZE_MISMATCH", quarantined: true });

    const invalidContent = documentHarness({ bytes: new Uint8Array(textBytes.byteLength) });
    await expect(invalidContent.processor.process(documentJob)).rejects.toMatchObject({ code: "FILE_SIGNATURE_MISMATCH", quarantined: true, retryable: false });
    expect(invalidContent.repository.markProcessingFailed).toHaveBeenCalledWith(expect.objectContaining({ status: "quarantined", code: "FILE_SIGNATURE_MISMATCH" }));

    const extractionFailure = documentHarness();
    vi.mocked(extractionFailure.extractor.extract).mockRejectedValueOnce(new Error("parser details"));
    await expect(extractionFailure.processor.process(documentJob)).rejects.toMatchObject({ code: "DOCUMENT_PROCESSING_FAILED", retryable: true });
    expect(JSON.stringify(extractionFailure.repository.markProcessingRetryable.mock.calls)).not.toContain("parser details");

    const pdf = new TextEncoder().encode("%PDF-1.7" + "x".repeat(20));
    const noOcr = documentHarness({ bytes: pdf, pages: [{ pageNumber: 1, text: "" }] });
    vi.mocked(noOcr.storage.download).mockResolvedValueOnce(pdf);
    vi.mocked(noOcr.repository.loadLeasedAsset).mockResolvedValueOnce(documentAsset({ declaredMimeType: "application/pdf", expectedBytes: pdf.byteLength }));
    await expect(noOcr.processor.process(documentJob)).rejects.toMatchObject({ code: "OCR_REQUIRED_BUT_UNAVAILABLE" });
    expect(noOcr.repository.markProcessingFailed).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", code: "OCR_REQUIRED_BUT_UNAVAILABLE" }));
  });

  it("retries an active extraction cancelled by worker shutdown", async () => {
    const state = documentHarness();
    const controller = new AbortController();
    vi.mocked(state.extractor.extract).mockImplementationOnce((_bytes, _mimeType, _maxPages, signal) => new Promise<readonly { pageNumber: number; text: string }[]>((_, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    }));
    const processing = state.processor.process(documentJob, controller.signal);
    await vi.waitFor(() => expect(state.extractor.extract).toHaveBeenCalledOnce());
    controller.abort(new Error("DOCUMENT_PROCESSING_CANCELLED"));

    await expect(processing).rejects.toMatchObject({ code: "PROCESSING_CANCELLED", retryable: true });
    expect(state.repository.markProcessingRetryable).toHaveBeenCalledWith(expect.objectContaining({ code: "PROCESSING_CANCELLED" }));
    expect(state.repository.markProcessingFailed).not.toHaveBeenCalled();
  });
});

const audioJob: AudioJob = { id: "60000000-0000-4000-8000-000000000006", ownerId, workspaceId, task: "text_to_speech", sourceAssetIds: [assetId], language: "en-US", voice: "voice-a", outputFormat: "audio/mpeg", maxDurationMs: 10_000 };

function audioHarness(options: { fail?: boolean } = {}) {
  const repository: AudioJobRepository = {
    loadLeasedJob: vi.fn(async () => audioJob),
    resolveAuthorizedSources: vi.fn(async (actor) => actor === ownerId ? { text: "A short approved briefing." } : { text: "" }),
    storePrivateAudio: vi.fn(async () => ({ assetId: "70000000-0000-4000-8000-000000000007" })),
    discardPrivateAudio: vi.fn(async () => {}),
    saveTranscript: vi.fn(async () => ({ transcriptId: "80000000-0000-4000-8000-000000000008" })),
    complete: vi.fn(async () => {}),
    fail: vi.fn(async () => {}),
    recordUsage: vi.fn(async () => {}),
  };
  const provider: AudioProvider = {
    providerId: "approved-audio-provider",
    modelId: "voice-model-v1",
    textToSpeech: vi.fn(async () => {
      if (options.fail) throw new Error("provider credentials must not leak");
      return { bytes: new Uint8Array([0x49, 0x44, 0x33, 0x04, 0, 0]), mimeType: "audio/mpeg", durationMs: 500, voice: "voice-a", language: "en-US", usage: { inputTokens: 5, outputTokens: 0, estimatedCostMicrosUsd: null, actualCostMicrosUsd: null } };
    }),
    speechToText: vi.fn(async () => ({ text: "Transcript text", language: "en-US", durationMs: 500, usage: { inputTokens: 0, outputTokens: 2, estimatedCostMicrosUsd: null, actualCostMicrosUsd: null } })),
    audioBriefing: vi.fn(async () => { throw new Error("not used"); }),
    audioSummary: vi.fn(async () => { throw new Error("not used"); }),
    podcastGeneration: vi.fn(async () => { throw new Error("not used"); }),
  };
  return { processor: new AudioJobProcessor(repository, new Map([[provider.providerId, provider]])), repository, provider };
}

describe("audio processing", () => {
  it("stores generated audio privately and records provider, voice, language, duration and usage", async () => {
    const state = audioHarness();
    const result = await state.processor.process(audioJob.id, "approved-audio-provider");
    expect(result).toMatchObject({ assetId: "70000000-0000-4000-8000-000000000007", durationMs: 500 });
    expect(state.repository.storePrivateAudio).toHaveBeenCalledWith(expect.objectContaining({ ownerId, workspaceId, mimeType: "audio/mpeg" }));
    expect(state.repository.complete).toHaveBeenCalledWith(audioJob.id, expect.objectContaining({
      providerId: "approved-audio-provider", modelId: "voice-model-v1", voice: "voice-a", language: "en-US", durationMs: 500,
    }));
    expect(state.repository.recordUsage).toHaveBeenCalledWith(expect.objectContaining({ status: "succeeded", providerId: "approved-audio-provider" }));
  });

  it("does not fabricate audio on provider outage and saves a safe failure code", async () => {
    const state = audioHarness({ fail: true });
    await expect(state.processor.process(audioJob.id, "approved-audio-provider")).rejects.toThrow("AUDIO_PROCESSING_FAILED");
    expect(state.repository.storePrivateAudio).not.toHaveBeenCalled();
    expect(state.repository.fail).toHaveBeenCalledWith(audioJob.id, "AUDIO_PROCESSING_FAILED");
  });

  it("rejects unavailable providers and validates transcripts from owned sources", async () => {
    const state = audioHarness();
    await expect(state.processor.process(audioJob.id, "missing-provider")).rejects.toThrow("AUDIO_PROVIDER_UNAVAILABLE");
    expect(state.repository.storePrivateAudio).not.toHaveBeenCalled();

    const transcription = audioHarness();
    vi.mocked(transcription.repository.loadLeasedJob).mockResolvedValueOnce({ ...audioJob, task: "speech_to_text", sourceAssetIds: [assetId] });
    vi.mocked(transcription.repository.resolveAuthorizedSources).mockResolvedValueOnce({ text: "", audio: { bytes: new Uint8Array([0x49, 0x44, 0x33, 0x04, 0, 0]), mimeType: "audio/mpeg" } });
    await expect(transcription.processor.process(audioJob.id, "approved-audio-provider")).resolves.toMatchObject({ transcriptId: "80000000-0000-4000-8000-000000000008" });
    expect(transcription.repository.saveTranscript).toHaveBeenCalledWith(expect.objectContaining({ ownerId, workspaceId, text: "Transcript text" }));
  });
});

describe("private asset deletion worker", () => {
  it("deletes only a leased owner-scoped asset and removes metadata after object deletion", async () => {
    const repository = {
      loadLeasedAsset: vi.fn(async () => documentAsset({ status: "deleting" })),
      completeDeletion: vi.fn(async () => {}),
      failDeletion: vi.fn(async () => {}),
    };
    const storage: StorageAdapter = {
      providerId: "supabase-storage",
      upload: vi.fn(async () => ({ size: 0, contentType: "text/plain", etag: null })),
      download: vi.fn(async () => new Uint8Array()),
      delete: vi.fn(async () => {}),
      head: vi.fn(async () => ({ size: 0, contentType: "text/plain", etag: null })),
      createSignedUploadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "/upload", method: "PUT", headers: {}, expiresAt: new Date().toISOString() })),
      createSignedDownloadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "https://storage.example/signed", method: "GET", headers: {}, expiresAt: new Date().toISOString() })),
    };
    const processor = new StorageDeletionProcessor(repository, new Map([[storage.providerId, storage]]), async () => access);
    await expect(processor.process({ id: "90000000-0000-4000-8000-000000000009", ownerId, workspaceId, assetId }))
      .resolves.toEqual({ assetId, deleted: true });
    expect(storage.delete).toHaveBeenCalledWith(access, "brintellio-private-assets", documentAsset().objectKey, undefined);
    expect(repository.completeDeletion).toHaveBeenCalledWith(ownerId, assetId, "90000000-0000-4000-8000-000000000009");
  });

  it("retains metadata and reports a safe code when object deletion fails", async () => {
    const repository = {
      loadLeasedAsset: vi.fn(async () => documentAsset({ status: "deleting" })),
      completeDeletion: vi.fn(async () => {}),
      failDeletion: vi.fn(async () => {}),
    };
    const storage: StorageAdapter = {
      providerId: "supabase-storage",
      upload: vi.fn(async () => ({ size: 0, contentType: "text/plain", etag: null })),
      download: vi.fn(async () => new Uint8Array()),
      delete: vi.fn(async () => { throw new Error("sensitive provider response"); }),
      head: vi.fn(async () => ({ size: 0, contentType: "text/plain", etag: null })),
      createSignedUploadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "/upload", method: "PUT", headers: {}, expiresAt: new Date().toISOString() })),
      createSignedDownloadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "https://storage.example/signed", method: "GET", headers: {}, expiresAt: new Date().toISOString() })),
    };
    const processor = new StorageDeletionProcessor(repository, new Map([[storage.providerId, storage]]), async () => access);
    await expect(processor.process({ id: "90000000-0000-4000-8000-000000000009", ownerId, workspaceId, assetId })).rejects.toThrow("STORAGE_DELETE_FAILED");
    expect(repository.completeDeletion).not.toHaveBeenCalled();
    expect(repository.failDeletion).toHaveBeenCalledWith(ownerId, assetId, "90000000-0000-4000-8000-000000000009", "STORAGE_DELETE_FAILED");
  });
});
