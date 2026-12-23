import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { readBoundedUpload } from "../../src/storage/routes.js";
import type { AssetKind, SignedStorageUrl, StorageAccess, StorageAdapter, StorageAsset, StorageRepository } from "../../src/storage/contracts.js";
import { StorageService } from "../../src/storage/service.js";
import { SupabaseStorageAdapter } from "../../src/storage/supabase-storage.js";
import { verifyUploadGrant } from "../../src/storage/upload-grant.js";
import { detectFileMimeType } from "../../src/storage/file-validation.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const assetId = "30000000-0000-4000-8000-000000000003";
const key = `${ownerId}/${workspaceId}/${assetId}/paper.txt`;
const secret = "test-only-storage-grant-signing-secret-32chars";
const access: StorageAccess = { ownerId, accessToken: "user-jwt", apiKey: "anon-key" };
const config = loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key", SUPABASE_SERVICE_ROLE_KEY: "service-role-key", STORAGE_UPLOAD_SIGNING_SECRET: secret });

const makeAsset = (overrides: Partial<StorageAsset> = {}): StorageAsset => ({
  id: assetId,
  ownerId,
  workspaceId,
  providerId: "supabase-storage",
  bucket: "brintellio-private-assets",
  objectKey: key,
  kind: "document",
  privacy: "private",
  originalFilename: "paper.txt",
  declaredMimeType: "text/plain",
  expectedBytes: 11,
  actualBytes: null,
  sha256: null,
  detectedMimeType: null,
  status: "pending_upload",
  processingVersion: null,
  createdAt: new Date().toISOString(),
  ...overrides,
});

function serviceHarness(options: { asset?: StorageAsset; head?: () => Promise<{ size: number; contentType: string; etag: null }>; upload?: () => Promise<{ size: number; contentType: string; etag: null }>; now?: () => string; processingAvailable?: boolean | (() => boolean); enabledKinds?: ReadonlySet<AssetKind> } = {}) {
  const repo: StorageRepository = {
    assertWorkspaceOwner: vi.fn(async (actor, workspace) => actor === ownerId && workspace === workspaceId),
    createPendingAfterQuotaCheck: vi.fn(async () => {}),
    getOwnedAsset: vi.fn(async (actor) => actor === ownerId ? options.asset ?? makeAsset() : null),
    enqueueProcessing: vi.fn(async () => {}),
    markDeleting: vi.fn(async (actor) => actor === ownerId ? makeAsset({ status: "deleting" }) : null),
    markFailed: vi.fn(async () => {}),
    recordUsage: vi.fn(async () => {}),
  };
  const adapter: StorageAdapter = {
    providerId: "supabase-storage",
    upload: vi.fn(async () => options.upload ? options.upload() : ({ size: 11, contentType: "text/plain", etag: null })),
    download: vi.fn(async () => new Uint8Array()),
    delete: vi.fn(async () => {}),
    head: vi.fn(async () => options.head ? options.head() : ({ size: 11, contentType: "text/plain", etag: null })),
    createSignedUploadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "/api/v1/storage/uploads/asset", method: "PUT", headers: {}, expiresAt: new Date(Date.now() + 60_000).toISOString() })),
    createSignedDownloadUrl: vi.fn(async (): Promise<SignedStorageUrl> => ({ url: "https://project.supabase.co/signed", method: "GET", headers: {}, expiresAt: new Date(Date.now() + 60_000).toISOString() })),
  };
  const service = new StorageService(repo, new Map([[adapter.providerId, adapter]]), options.now, undefined, secret, "anon-key", "service-role-key", options.processingAvailable, options.enabledKinds);
  return { service, repo, adapter };
}

describe("Supabase private storage adapter", () => {
  it("creates a first-party upload grant that expires in 60 seconds and is asset-scoped", async () => {
    const adapter = new SupabaseStorageAdapter(config);
    const grant = await adapter.createSignedUploadUrl(access, "brintellio-private-assets", key, "text/plain", 60);
    expect(grant).toMatchObject({ url: `/api/v1/storage/uploads/${assetId}`, method: "PUT" });
    expect(Date.parse(grant.expiresAt) - Date.now()).toBeLessThanOrEqual(60_000);
    const claims = verifyUploadGrant(grant.headers["x-storage-upload-grant"]!, secret);
    expect(claims).toMatchObject({ ownerId, workspaceId, assetId, bucket: "brintellio-private-assets", key, contentType: "text/plain" });
    expect(claims).not.toHaveProperty("accessToken");
  });

  it("rejects unsupported buckets, unsafe object paths, and expired upload grants", async () => {
    const adapter = new SupabaseStorageAdapter(config);
    await expect(adapter.createSignedUploadUrl(access, "public", key, "text/plain", 60)).rejects.toThrow("PRIVATE_BUCKET_REQUIRED");
    await expect(adapter.head(access, "brintellio-private-assets", `${ownerId}/../${assetId}/paper.txt`)).rejects.toThrow("INVALID_OBJECT_KEY");
    const grant = await adapter.createSignedUploadUrl(access, "brintellio-private-assets", key, "text/plain", 60);
    expect(verifyUploadGrant(grant.headers["x-storage-upload-grant"]!, secret, Date.now() + 61_000)).toBeNull();
  });

  it("uses an explicit bounded TTL for signed downloads", async () => {
    const fetcher = vi.fn(async (input: URL | Request, init?: RequestInit) => {
      void input;
      void init;
      expect(JSON.parse(String(init?.body))).toEqual({ expiresIn: 60 });
      return Response.json({ signedURL: "/storage/v1/object/sign/brintellio-private-assets/path?token=signed" });
    });
    const adapter = new SupabaseStorageAdapter(config, fetcher as typeof fetch);
    const result = await adapter.createSignedDownloadUrl(access, "brintellio-private-assets", key, 60);
    expect(result.url).toBe("https://project.supabase.co/storage/v1/object/sign/brintellio-private-assets/path?token=signed");
    await expect(adapter.createSignedDownloadUrl(access, "brintellio-private-assets", key, 121)).rejects.toThrow("SIGNED_URL_TTL_OUT_OF_RANGE");
  });

  it("rejects redirects and caps streamed downloads", async () => {
    const fetcher = vi.fn(async (input: URL | Request, init?: RequestInit) => {
      void input;
      void init;
      return new Response(new Uint8Array(8), { headers: { "content-length": "8" } });
    });
    const adapter = new SupabaseStorageAdapter(config, fetcher as typeof fetch);
    await expect(adapter.download(access, "brintellio-private-assets", key, 4)).rejects.toThrow("OBJECT_EXCEEDS_LIMIT");
    expect(fetcher).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ redirect: "error", cache: "no-store" }));
  });
});

describe("storage service", () => {
  it("keeps storage routes registered but unavailable when runtime service wiring is absent", async () => {
    const app = createApp({
      config,
      verifyAccessToken: async (token) => token === "valid-token"
        ? { authenticated: true, actorId: ownerId }
        : { authenticated: false, unavailable: false },
    });
    const authorized = (path: string, init: RequestInit = {}) => app.request(new Request(`https://backend.test${path}`, {
      ...init,
      headers: { authorization: "Bearer valid-token", ...(init.headers ?? {}) },
    }));

    const unauthenticated = await app.request(`/api/v1/workspaces/${workspaceId}/assets/${assetId}`);
    expect(unauthenticated.status).toBe(401);

    const status = await authorized(`/api/v1/workspaces/${workspaceId}/assets/${assetId}`);
    expect(status.status).toBe(503);
    expect(await status.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });

    const grant = await authorized(`/api/v1/workspaces/${workspaceId}/assets/upload-grants`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "document", filename: "paper.txt", contentType: "text/plain", expectedBytes: 11 }),
    });
    expect(grant.status).toBe(503);
    expect(await grant.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });

    const upload = await app.request(`/api/v1/storage/uploads/${assetId}`, { method: "PUT" });
    expect(upload.status).toBe(503);
    expect(await upload.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });
  });

  it("rejects unauthorized workspace uploads, unsupported types, and oversized declarations", async () => {
    const { service, repo } = serviceHarness();
    await expect(service.createUploadGrant({ ownerId, workspaceId: "foreign", access }, { workspaceId: "foreign", kind: "document", filename: "paper.pdf", contentType: "application/pdf", expectedBytes: 100 }))
      .rejects.toMatchObject({ code: "WORKSPACE_ACCESS_DENIED" });
    await expect(service.createUploadGrant({ ownerId, workspaceId, access }, { workspaceId, kind: "document", filename: "paper.pdf", contentType: "image/png", expectedBytes: 10 }))
      .rejects.toMatchObject({ code: "UNSUPPORTED_MEDIA_TYPE" });
    await expect(service.createUploadGrant({ ownerId, workspaceId, access }, { workspaceId, kind: "document", filename: "paper.txt", contentType: "text/plain", expectedBytes: 25 * 1024 * 1024 + 1 }))
      .rejects.toMatchObject({ code: "UPLOAD_SIZE_LIMIT" });
    expect(repo.createPendingAfterQuotaCheck).not.toHaveBeenCalled();
  });

  it("keeps upload grants disabled until the document worker passes readiness checks", async () => {
    let ready = false;
    const { service, repo } = serviceHarness({ processingAvailable: () => ready });
    await expect(service.createUploadGrant({ ownerId, workspaceId, access }, {
      workspaceId, kind: "document", filename: "paper.txt", contentType: "text/plain", expectedBytes: 11,
    })).rejects.toMatchObject({ code: "PROCESSING_UNAVAILABLE" });
    expect(repo.createPendingAfterQuotaCheck).not.toHaveBeenCalled();

    ready = true;
    await expect(service.createUploadGrant({ ownerId, workspaceId, access }, {
      workspaceId, kind: "document", filename: "paper.txt", contentType: "text/plain", expectedBytes: 11,
    })).resolves.toMatchObject({ assetId: expect.any(String), upload: { method: "PUT" } });
  });

  it("normalizes filenames and creates private short-lived upload grants", async () => {
    const { service, repo, adapter } = serviceHarness();
    const result = await service.createUploadGrant({ ownerId, workspaceId, access }, { workspaceId, kind: "document", filename: "../../My file.pdf", contentType: "text/plain", expectedBytes: 11 });
    expect(repo.createPendingAfterQuotaCheck).toHaveBeenCalledWith(expect.objectContaining({ privacy: "private", originalFilename: "My_file.txt" }), access);
    expect(adapter.createSignedUploadUrl).toHaveBeenCalledWith(access, "brintellio-private-assets", expect.stringMatching(/\/My_file\.txt$/), "text/plain", 60);
    expect(result.upload.method).toBe("PUT");
  });

  it("rejects expired, mismatched, and cross-user upload grants before writing", async () => {
    const { service, adapter } = serviceHarness();
    const expired = `${Buffer.from(JSON.stringify({ ownerId, workspaceId, assetId, bucket: "brintellio-private-assets", key, contentType: "text/plain", expiresAt: new Date(Date.now() - 1).toISOString() })).toString("base64url")}.bad`;
    await expect(service.uploadWithGrant(assetId, expired, new TextEncoder().encode("hello world"), "text/plain")).rejects.toMatchObject({ code: "UPLOAD_GRANT_INVALID" });
    const grant = await new SupabaseStorageAdapter(config).createSignedUploadUrl(access, "brintellio-private-assets", key, "text/plain", 60);
    await expect(service.uploadWithGrant("40000000-0000-4000-8000-000000000004", grant.headers["x-storage-upload-grant"]!, new TextEncoder().encode("hello world"), "text/plain"))
      .rejects.toMatchObject({ code: "UPLOAD_GRANT_INVALID" });
    expect(adapter.upload).not.toHaveBeenCalled();
  });

  it("validates an upload grant before consuming the request body", async () => {
    const { service } = serviceHarness();
    let bodyRead = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        bodyRead = true;
        controller.enqueue(new TextEncoder().encode("hello world"));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const app = createApp({ config, storageService: service });
    const request = new Request(`https://backend.test/api/v1/storage/uploads/${assetId}`, {
      method: "PUT",
      headers: { "content-type": "text/plain", "content-length": "11", "x-storage-upload-grant": "invalid" },
      body,
      duplex: "half",
    } as RequestInit);

    const response = await app.fetch(request);
    expect(response.status).toBe(403);
    expect(bodyRead).toBe(false);
  });

  it("rejects granted uploads whose declared length differs from the reserved asset size", async () => {
    const { service } = serviceHarness();
    const grant = await new SupabaseStorageAdapter(config).createSignedUploadUrl(access, "brintellio-private-assets", key, "text/plain", 60);
    let bodyRead = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        bodyRead = true;
        controller.enqueue(new TextEncoder().encode("hello world"));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const app = createApp({ config, storageService: service });
    const request = new Request(`https://backend.test/api/v1/storage/uploads/${assetId}`, {
      method: "PUT",
      headers: { "content-type": "text/plain", "content-length": "20", "x-storage-upload-grant": grant.headers["x-storage-upload-grant"]! },
      body,
      duplex: "half",
    } as RequestInit);

    const response = await app.fetch(request);
    expect(response.status).toBe(400);
    expect(bodyRead).toBe(false);
  });

  it("cancels request bodies that exceed the upload read deadline", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull() {},
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    const request = new Request("https://backend.test/upload", {
      method: "PUT",
      body,
      duplex: "half",
    } as RequestInit);

    await expect(readBoundedUpload(request, 100, 5)).rejects.toThrow("UPLOAD_READ_TIMEOUT");
    expect(cancelled).toBe(true);
  });

  it("checks actual file signatures and records failed uploads", async () => {
    const wrongType = serviceHarness();
    const grant = await new SupabaseStorageAdapter(config).createSignedUploadUrl(access, "brintellio-private-assets", key, "text/plain", 60);
    await expect(wrongType.service.uploadWithGrant(assetId, grant.headers["x-storage-upload-grant"]!, new TextEncoder().encode("%PDF-1.7!!!"), "text/plain"))
      .rejects.toThrow("FILE_SIGNATURE_MISMATCH");
    expect(wrongType.adapter.upload).not.toHaveBeenCalled();
    expect(detectFileMimeType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");

    const failed = serviceHarness({ upload: async () => { throw new Error("provider secret"); } });
    await expect(failed.service.uploadWithGrant(assetId, grant.headers["x-storage-upload-grant"]!, new TextEncoder().encode("hello world"), "text/plain"))
      .rejects.toMatchObject({ code: "UPLOAD_FAILED" });
  });

  it("queues processing after verified upload and returns not-found for another owner", async () => {
    const { service, repo } = serviceHarness();
    await expect(service.finalizeUpload({ ownerId: "40000000-0000-4000-8000-000000000004", workspaceId, access: { ...access, ownerId: "40000000-0000-4000-8000-000000000004" } }, assetId))
      .rejects.toMatchObject({ code: "ASSET_NOT_FOUND" });
    await expect(service.finalizeUpload({ ownerId, workspaceId, access }, assetId)).resolves.toEqual({ assetId, status: "queued" });
    expect(repo.enqueueProcessing).toHaveBeenCalledWith(expect.anything(), access, "document-v1");
  });

  it("refuses uploads and deletion when no processor can consume the durable queue", async () => {
    const { service, repo, adapter } = serviceHarness({ processingAvailable: false });
    await expect(service.createUploadGrant({ ownerId, workspaceId, access }, {
      workspaceId, kind: "document", filename: "paper.txt", contentType: "text/plain", expectedBytes: 11,
    })).rejects.toMatchObject({ code: "PROCESSING_UNAVAILABLE" });
    await expect(service.finalizeUpload({ ownerId, workspaceId, access }, assetId)).rejects.toMatchObject({ code: "PROCESSING_UNAVAILABLE" });
    await expect(service.deleteAsset({ ownerId, workspaceId, access }, assetId)).rejects.toMatchObject({ code: "PROCESSING_UNAVAILABLE" });
    expect(repo.createPendingAfterQuotaCheck).not.toHaveBeenCalled();
    expect(repo.enqueueProcessing).not.toHaveBeenCalled();
    expect(repo.markDeleting).not.toHaveBeenCalled();
    expect(adapter.upload).not.toHaveBeenCalled();
  });

  it("does not accept audio or image assets when only the document worker is enabled", async () => {
    const { service, repo } = serviceHarness({ processingAvailable: true, enabledKinds: new Set(["document"]) });
    await expect(service.createUploadGrant({ ownerId, workspaceId, access }, {
      workspaceId, kind: "audio", filename: "voice.mp3", contentType: "audio/mpeg", expectedBytes: 100,
    })).rejects.toMatchObject({ code: "PROCESSING_UNAVAILABLE" });
    expect(repo.createPendingAfterQuotaCheck).not.toHaveBeenCalled();
  });

  it("blocks downloads until ready and safely queues deletion", async () => {
    const { service, repo } = serviceHarness();
    await expect(service.createDownloadGrant({ ownerId, workspaceId, access }, assetId)).rejects.toMatchObject({ code: "ASSET_NOT_READY" });
    await expect(service.deleteAsset({ ownerId, workspaceId, access }, assetId)).resolves.toEqual({ assetId, status: "deleting" });
    expect(repo.markDeleting).toHaveBeenCalledWith(ownerId, assetId, access);
  });
});
