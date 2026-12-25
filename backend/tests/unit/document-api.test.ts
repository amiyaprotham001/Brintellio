import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import type { DocumentRagRepository } from "../../src/document-rag.js";
import {
  createDocumentApiAdapters,
  SupabaseDocumentApiRepository,
  type DocumentApiRepository,
} from "../../src/document-api.js";
import type { StorageAsset } from "../../src/storage/contracts.js";
import type { StorageService } from "../../src/storage/service.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const otherOwnerId = "10000000-0000-4000-8000-000000000009";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const documentId = "30000000-0000-4000-8000-000000000003";
const sectionId = "40000000-0000-4000-8000-000000000004";
const config = loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" });

const readyAsset: StorageAsset = {
  id: documentId,
  ownerId,
  workspaceId,
  providerId: "supabase-storage",
  bucket: "brintellio-private-assets",
  objectKey: `${ownerId}/${workspaceId}/${documentId}/report.txt`,
  kind: "document",
  privacy: "private",
  originalFilename: "report.txt",
  declaredMimeType: "text/plain",
  detectedMimeType: "text/plain",
  expectedBytes: 18,
  actualBytes: 18,
  sha256: "a".repeat(64),
  status: "ready",
  processingVersion: "document-v1:clamav-v1:utf8-v1",
  createdAt: "2026-12-24T10:00:00.000Z",
};

function makeHarness(status: StorageAsset["status"] = "ready") {
  const asset = { ...readyAsset, status };
  const repository: DocumentApiRepository = {
    getPersonalWorkspaceId: vi.fn(async (actorId) => actorId === ownerId ? workspaceId : null),
    getOwnedDocument: vi.fn(async (actorId, id) => actorId === ownerId && id === documentId ? asset : null),
    listDocuments: vi.fn(async (actorId, selectedWorkspace) => actorId === ownerId && selectedWorkspace === workspaceId
      ? { assets: [asset], nextCursor: null }
      : { assets: [], nextCursor: null }),
    getPage: vi.fn(async (_actorId, _asset, pageNumber) => pageNumber === 1 ? { pageNumber: 1, text: "Private page text." } : null),
    getPageCount: vi.fn(async () => 1),
    retryFailedDocument: vi.fn(async (actorId: string): Promise<StorageAsset | null> => actorId === ownerId ? { ...asset, status: "queued" } : null),
  };
  const ragRepository = {
    getReadyDocument: vi.fn(async (actorId) => actorId === ownerId ? {
      id: documentId, owner_id: ownerId, workspace_id: workspaceId, original_filename: "report.txt",
      status: "ready" as const, kind: "document" as const, privacy: "private" as const, processing_version: "document-v1:clamav-v1:utf8-v1",
    } : null),
    searchSections: vi.fn(async () => [{
      id: sectionId, owner_id: ownerId, workspace_id: workspaceId, asset_id: documentId,
      content_hash: "a".repeat(64), processing_version: "document-v1:clamav-v1:utf8-v1",
      section_number: 0, page_start: 1, page_end: 1, text_content: "Private matching passage.",
    }]),
  } as unknown as Pick<DocumentRagRepository, "getReadyDocument" | "searchSections">;
  const storageService = {
    canProcessDocuments: vi.fn(() => true),
    createUploadGrant: vi.fn(async () => ({
      assetId: documentId,
      upload: { url: `/api/v1/storage/uploads/${documentId}`, method: "PUT" as const, headers: { "content-type": "text/plain", "x-storage-upload-grant": "signed-upload-token" }, expiresAt: new Date(Date.now() + 30_000).toISOString() },
    })),
    finalizeUploadWithGrant: vi.fn(async () => ({ assetId: documentId, status: "queued" as const })),
    downloadDocument: vi.fn(async () => ({ asset, bytes: new TextEncoder().encode("Private page text.") })),
    deleteAsset: vi.fn(async () => ({ assetId: documentId, status: "deleting" as const })),
  } as unknown as StorageService;
  const app = createApp({
    config,
    verifyAccessToken: async (token) => ({ authenticated: true, actorId: token === "owner" ? ownerId : otherOwnerId }),
    contentFeatureDependencies: { adapters: createDocumentApiAdapters({ config, repository, ragRepository, storageService }) },
  });
  return { app, repository, ragRepository, storageService, asset };
}

function apiRequest(path: string, token = "owner", init: RequestInit = {}) {
  return new Request(`https://api.example.test${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
}

describe("document API adapters", () => {
  it("maps owner-scoped storage rows to the documents list and reports only wired capabilities", async () => {
    const state = makeHarness("queued");
    const capabilities = await state.app.request(apiRequest("/api/v1/documents/capabilities"));
    expect(capabilities.status).toBe(200);
    expect(await capabilities.json()).toMatchObject({ data: {
      maxFileSizeBytes: 25 * 1024 * 1024,
      duplicateBehavior: "allow",
      formats: [{ mimeType: "application/pdf" }, { mimeType: "text/plain" }],
    } });

    const response = await state.app.request(apiRequest("/api/v1/documents?status=queued"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      data: [{ id: documentId, name: "report.txt", mimeType: "text/plain", status: "queued", progress: { stage: "queued", percent: null }, actions: { retry: false, remove: false } }],
      page: { nextCursor: null },
    });
    expect(state.repository.getPersonalWorkspaceId).toHaveBeenCalledWith(ownerId);
    expect(state.repository.listDocuments).toHaveBeenCalledWith(ownerId, workspaceId, { status: "queued" });

    const invalidCursor = await state.app.request(apiRequest("/api/v1/documents?cursor=not-a-cursor"));
    expect(invalidCursor.status).toBe(400);
    expect(state.repository.listDocuments).toHaveBeenCalledTimes(1);
  });

  it("bridges the UI upload grant to the authenticated BFF and verifies the token at finalization", async () => {
    const state = makeHarness("pending_upload");
    const grantResponse = await state.app.request(apiRequest("/api/v1/documents/upload", "owner", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "report.txt", mime: "text/plain", size: 18 }),
    }));
    expect(grantResponse.status).toBe(201);
    const grant = await grantResponse.json();
    expect(grant).toMatchObject({ data: {
      id: documentId,
      uploadToken: "signed-upload-token",
      upload: { method: "PUT", url: `/api/backend/v1/storage/uploads/${documentId}`, headers: { "x-storage-upload-grant": "signed-upload-token" } },
    } });
    expect(state.storageService.createUploadGrant).toHaveBeenCalledWith({
      ownerId, workspaceId, access: { ownerId, accessToken: "owner", apiKey: "anon" },
    }, { workspaceId, kind: "document", filename: "report.txt", contentType: "text/plain", expectedBytes: 18 });

    const finalized = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/complete-upload`, "owner", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ uploadToken: "signed-upload-token" }),
    }));
    expect(finalized.status).toBe(202);
    expect(await finalized.json()).toEqual({ data: { id: documentId, status: "queued" } });
    expect(state.storageService.finalizeUploadWithGrant).toHaveBeenCalledWith({
      ownerId, workspaceId, access: { ownerId, accessToken: "owner", apiKey: "anon" },
    }, documentId, "signed-upload-token", expect.any(AbortSignal));
  });

  it("keeps viewer and chat retrieval unavailable until storage processing marks the document ready", async () => {
    const state = makeHarness("processing");
    const response = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/viewer?page=1`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: {
      document: { id: documentId, status: "processing" },
      viewer: { type: "unsupported", unsupportedReason: "Document processing has not completed." },
      capabilities: { search: false, download: false },
    } });
    expect(state.repository.getPage).not.toHaveBeenCalled();
    const search = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/search?q=private`));
    expect(search.status).toBe(404);
    expect(state.ragRepository.searchSections).not.toHaveBeenCalled();
  });

  it("returns the authenticated BFF stream paths only for a ready PDF", async () => {
    const state = makeHarness("ready");
    Object.assign(state.asset, { declaredMimeType: "application/pdf", detectedMimeType: "application/pdf", originalFilename: "report.pdf" });
    const response = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/viewer?page=1`));
    expect(await response.json()).toMatchObject({ data: {
      viewer: { type: "pdf", contentUrl: `/api/backend/v1/documents/${documentId}/content` },
      downloadUrl: `/api/backend/v1/documents/${documentId}/download`,
      capabilities: { zoom: true, textSelection: false, download: true },
    } });
  });

  it("advertises and invokes database-backed retry only for a failed document", async () => {
    const state = makeHarness("failed");
    const listed = await state.app.request(apiRequest("/api/v1/documents"));
    expect(await listed.json()).toMatchObject({ data: [{ status: "failed", actions: { retry: true, remove: false } }] });
    const response = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/retry`, "owner", { method: "POST" }));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ data: { id: documentId, status: "queued" } });
    expect(state.repository.retryFailedDocument).toHaveBeenCalledWith(ownerId, "owner", documentId);
  });

  it("serves ready text pages, section search, and private same-origin content/download streams", async () => {
    const state = makeHarness("ready");
    const viewer = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/viewer?page=1`));
    expect(await viewer.json()).toMatchObject({ data: {
      viewer: { type: "text", pageNumber: 1, pageCount: 1, text: "Private page text." },
      capabilities: { search: true, download: true },
      downloadUrl: `/api/backend/v1/documents/${documentId}/download`,
    } });

    const search = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/search?q=private`));
    expect(await search.json()).toMatchObject({ data: { matches: [{ pageNumber: 1, pageReference: "Page 1", snippet: "Private matching passage." }] } });

    for (const path of ["content", "download"]) {
      const response = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/${path}`));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/plain");
      expect(response.headers.get("content-disposition")).toContain(path === "download" ? "attachment" : "inline");
      expect(await response.text()).toBe("Private page text.");
    }
    expect(state.storageService.downloadDocument).toHaveBeenCalledTimes(2);
  });

  it("does not disclose documents to another owner", async () => {
    const state = makeHarness("ready");
    const response = await state.app.request(apiRequest(`/api/v1/documents/${documentId}/viewer?page=1`, "other"));
    expect(response.status).toBe(404);
    expect(state.repository.getPage).not.toHaveBeenCalled();
    expect(state.storageService.downloadDocument).not.toHaveBeenCalled();
  });
});

describe("Supabase document catalog repository", () => {
  it("filters list and page reads by owner, workspace, asset, and processing version", async () => {
    const urls: URL[] = [];
    const rawAsset = {
      id: documentId, owner_id: ownerId, workspace_id: workspaceId, provider_id: "supabase-storage",
      bucket: "brintellio-private-assets", object_key: readyAsset.objectKey, kind: "document", privacy: "private",
      original_filename: readyAsset.originalFilename, declared_mime_type: "text/plain", detected_mime_type: "text/plain",
      expected_bytes: 18, actual_bytes: 18, sha256: "a".repeat(64), status: "ready",
      processing_version: readyAsset.processingVersion, created_at: readyAsset.createdAt,
    };
    const fetcher = vi.fn(async (input: URL | Request | string) => {
      const url = new URL(input instanceof URL ? input : String(input));
      urls.push(url);
      const documentPage = url.pathname.endsWith("document_pages")
        ? url.searchParams.get("select") === "page_number" ? [{ page_number: 1 }] : [{ page_number: 1, text_content: "Private page text." }]
        : [rawAsset];
      return new Response(JSON.stringify(documentPage), { status: 200 });
    }) as typeof fetch;
    const repository = new SupabaseDocumentApiRepository(config, fetcher);
    const listed = await repository.listDocuments(ownerId, workspaceId, { q: "report", status: "ready", mimeType: "text/plain" });
    expect(listed.assets).toHaveLength(1);
    expect(urls[0]?.searchParams.get("owner_id")).toBe(`eq.${ownerId}`);
    expect(urls[0]?.searchParams.get("workspace_id")).toBe(`eq.${workspaceId}`);
    expect(urls[0]?.searchParams.get("status")).toBe("eq.ready");
    expect(urls[0]?.searchParams.get("original_filename")).toBe("ilike.*report*");

    await repository.getPage(ownerId, readyAsset, 1);
    expect(urls[1]?.searchParams.get("owner_id")).toBe(`eq.${ownerId}`);
    expect(urls[1]?.searchParams.get("workspace_id")).toBe(`eq.${workspaceId}`);
    expect(urls[1]?.searchParams.get("asset_id")).toBe(`eq.${documentId}`);
    expect(urls[1]?.searchParams.get("processing_version")).toBe(`eq.${readyAsset.processingVersion}`);
    expect(urls[1]?.searchParams.get("page_number")).toBe("eq.1");
    await repository.getPageCount(ownerId, readyAsset);
    expect(urls[2]?.searchParams.get("select")).toBe("page_number");
    expect(urls[2]?.searchParams.get("owner_id")).toBe(`eq.${ownerId}`);
    expect(urls[2]?.searchParams.get("workspace_id")).toBe(`eq.${workspaceId}`);
  });

  it("sends retry through the user's authenticated RPC rather than the service-role client", async () => {
    const calls: Array<{ url: URL; init?: RequestInit }> = [];
    const fetcher = vi.fn(async (input: URL | Request | string, init?: RequestInit) => {
      const url = new URL(input instanceof URL ? input : String(input));
      calls.push({ url, ...(init ? { init } : {}) });
      return Response.json([{ ...assetToRow(readyAsset), status: "queued" }]);
    }) as typeof fetch;
    const repository = new SupabaseDocumentApiRepository(config, fetcher);
    await expect(repository.retryFailedDocument(ownerId, "user-access-token", documentId)).resolves.toMatchObject({ id: documentId, status: "queued" });
    expect(calls[0]?.url.pathname).toBe("/rest/v1/rpc/retry_failed_document_processing");
    expect(new Headers(calls[0]?.init?.headers).get("authorization")).toBe("Bearer user-access-token");
    expect(new Headers(calls[0]?.init?.headers).get("apikey")).toBe("anon");
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ p_asset_id: documentId }));
  });
});

function assetToRow(asset: StorageAsset) {
  return {
    id: asset.id, owner_id: asset.ownerId, workspace_id: asset.workspaceId, provider_id: asset.providerId,
    bucket: asset.bucket, object_key: asset.objectKey, kind: asset.kind, privacy: asset.privacy,
    original_filename: asset.originalFilename, declared_mime_type: asset.declaredMimeType,
    detected_mime_type: asset.detectedMimeType, expected_bytes: asset.expectedBytes, actual_bytes: asset.actualBytes,
    sha256: asset.sha256, status: asset.status, processing_version: asset.processingVersion, created_at: asset.createdAt,
  };
}
