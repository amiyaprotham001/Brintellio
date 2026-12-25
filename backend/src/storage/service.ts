import { randomUUID } from "node:crypto";
import type { AssetKind, StorageAccess, StorageAdapter, StorageAsset, StorageRepository, UploadAuthorization } from "./contracts.js";
import { isSupportedDeclaration, MAX_UPLOAD_BYTES, privateBucket, safeFilename, validateFileContent } from "./file-validation.js";
import { verifyUploadGrant } from "./upload-grant.js";

const UPLOAD_URL_TTL_SECONDS = 60;
const DOWNLOAD_URL_TTL_SECONDS = 60;

export class StorageServiceError extends Error {
  constructor(readonly code: string) { super(code); }
}

export class StorageService {
  constructor(
    private readonly repository: StorageRepository,
    private readonly providers: ReadonlyMap<string, StorageAdapter>,
    private readonly now = () => new Date().toISOString(),
    private readonly maxUploadBytes = MAX_UPLOAD_BYTES,
    private readonly uploadSigningSecret?: string,
    private readonly apiKey = "",
    private readonly serviceRoleKey?: string,
    private readonly processingAvailable: boolean | (() => boolean) = true,
    private readonly enabledKinds: ReadonlySet<AssetKind> = new Set<AssetKind>(["document", "image", "audio"]),
    private readonly deletionAvailable: boolean | (() => boolean) = processingAvailable,
  ) {}

  canProcessDocuments(): boolean {
    return this.enabledKinds.has("document") && this.isProcessingAvailable();
  }

  async createUploadGrant(
    authorization: UploadAuthorization,
    input: { workspaceId: string; kind: AssetKind; filename: string; contentType: string; expectedBytes: number },
  ) {
    if (!this.isProcessingAvailable() || !this.enabledKinds.has(input.kind)) throw new StorageServiceError("PROCESSING_UNAVAILABLE");
    this.assertIdentity(authorization);
    if (input.workspaceId !== authorization.workspaceId
      || !await this.repository.assertWorkspaceOwner(authorization.ownerId, input.workspaceId, authorization.access)) {
      throw new StorageServiceError("WORKSPACE_ACCESS_DENIED");
    }
    if (!isSupportedDeclaration(input.kind, input.contentType)) throw new StorageServiceError("UNSUPPORTED_MEDIA_TYPE");
    if (!Number.isSafeInteger(input.expectedBytes) || input.expectedBytes < 1 || input.expectedBytes > this.maxUploadBytes) {
      throw new StorageServiceError("UPLOAD_SIZE_LIMIT");
    }

    const adapter = this.providers.get("supabase-storage");
    if (!adapter) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
    if (!this.uploadSigningSecret || !this.serviceRoleKey) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
    const id = randomUUID();
    const filename = safeFilename(input.filename, input.contentType);
    const objectKey = `${authorization.ownerId}/${input.workspaceId}/${id}/${filename}`;
    const asset: StorageAsset = {
      id,
      ownerId: authorization.ownerId,
      workspaceId: input.workspaceId,
      providerId: adapter.providerId,
      bucket: privateBucket,
      objectKey,
      kind: input.kind,
      privacy: "private",
      originalFilename: filename,
      declaredMimeType: input.contentType,
      expectedBytes: input.expectedBytes,
      actualBytes: null,
      sha256: null,
      detectedMimeType: null,
      status: "pending_upload",
      processingVersion: null,
      createdAt: this.now(),
    };

    await this.repository.createPendingAfterQuotaCheck(asset, authorization.access);
    try {
      const signed = await adapter.createSignedUploadUrl(authorization.access, asset.bucket, asset.objectKey, asset.declaredMimeType, UPLOAD_URL_TTL_SECONDS);
      this.assertShortLived(signed.expiresAt, UPLOAD_URL_TTL_SECONDS);
      await this.repository.recordUsage(asset.ownerId, asset.id, asset.expectedBytes, "upload_grant", authorization.access);
      return { assetId: asset.id, upload: { ...signed, method: "PUT" as const } };
    } catch {
      await this.repository.markFailed(asset.ownerId, asset.id, "UPLOAD_GRANT_FAILED", authorization.access);
      throw new StorageServiceError("UPLOAD_GRANT_FAILED");
    }
  }

  async finalizeUpload(authorization: UploadAuthorization, assetId: string, signal?: AbortSignal): Promise<{ assetId: string; status: "queued" }> {
    if (!this.isProcessingAvailable()) throw new StorageServiceError("PROCESSING_UNAVAILABLE");
    this.assertIdentity(authorization);
    const asset = await this.repository.getOwnedAsset(authorization.ownerId, assetId, authorization.access);
    if (!asset || asset.workspaceId !== authorization.workspaceId) throw new StorageServiceError("ASSET_NOT_FOUND");
    if (!this.enabledKinds.has(asset.kind)) throw new StorageServiceError("PROCESSING_UNAVAILABLE");
    if (asset.status !== "pending_upload") throw new StorageServiceError("ASSET_STATE_CONFLICT");
    const adapter = this.providers.get(asset.providerId);
    if (!adapter) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
    const privilegedAccess = this.storageAccess(asset.ownerId, authorization.access);

    try {
      const object = await adapter.head(privilegedAccess, asset.bucket, asset.objectKey, signal);
      if (object.size !== asset.expectedBytes || object.size > this.maxUploadBytes
        || object.contentType.split(";")[0]?.trim().toLowerCase() !== asset.declaredMimeType.toLowerCase()) {
        await this.repository.markFailed(asset.ownerId, asset.id, "UPLOAD_METADATA_MISMATCH", authorization.access);
        throw new StorageServiceError("UPLOAD_METADATA_MISMATCH");
      }
      const processingVersion = asset.kind === "document" ? "document-v1" : asset.kind === "audio" ? "audio-v1" : "image-v1";
      await this.repository.enqueueProcessing(asset, authorization.access, processingVersion);
      return { assetId, status: "queued" };
    } catch (error) {
      if (error instanceof StorageServiceError) throw error;
      throw new StorageServiceError("UPLOAD_FINALIZE_FAILED");
    }
  }

  async finalizeUploadWithGrant(authorization: UploadAuthorization, assetId: string, token: string, signal?: AbortSignal): Promise<{ assetId: string; status: "queued" }> {
    const claims = this.uploadSigningSecret ? verifyUploadGrant(token, this.uploadSigningSecret) : null;
    if (!claims || claims.assetId !== assetId || claims.ownerId !== authorization.ownerId
      || claims.workspaceId !== authorization.workspaceId) throw new StorageServiceError("UPLOAD_GRANT_INVALID");
    return this.finalizeUpload(authorization, assetId, signal);
  }

  async uploadWithGrant(assetId: string, token: string, bytes: Uint8Array, contentType: string, signal?: AbortSignal): Promise<void> {
    const { claims, access, asset } = await this.loadUploadGrant(assetId, token);
    if (bytes.byteLength > this.maxUploadBytes) throw new StorageServiceError("UPLOAD_GRANT_INVALID");
    if (bytes.byteLength !== asset.expectedBytes || contentType !== asset.declaredMimeType || claims.contentType !== asset.declaredMimeType) {
      await this.repository.markFailed(asset.ownerId, asset.id, "UPLOAD_METADATA_MISMATCH", access);
      throw new StorageServiceError("UPLOAD_METADATA_MISMATCH");
    }
    try {
      validateFileContent(bytes, asset.declaredMimeType, asset.kind);
      const adapter = this.providers.get(asset.providerId);
      if (!adapter) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
      const uploaded = await adapter.upload(access, { bucket: asset.bucket, key: asset.objectKey, bytes, contentType }, signal);
      if (uploaded.size !== bytes.byteLength || uploaded.contentType.split(";")[0]?.trim().toLowerCase() !== asset.declaredMimeType) {
        await this.repository.markFailed(asset.ownerId, asset.id, "UPLOAD_METADATA_MISMATCH", access);
        throw new StorageServiceError("UPLOAD_METADATA_MISMATCH");
      }
    } catch (error) {
      if (error instanceof StorageServiceError) throw error;
      if (error instanceof Error && error.message === "FILE_SIGNATURE_MISMATCH") {
        await this.repository.markFailed(asset.ownerId, asset.id, "FILE_SIGNATURE_MISMATCH", access);
        throw new StorageServiceError("FILE_SIGNATURE_MISMATCH");
      }
      throw new StorageServiceError("UPLOAD_FAILED");
    }
  }

  async authorizeUploadGrant(assetId: string, token: string, expectedBytes?: number, contentType?: string): Promise<void> {
    const { claims, asset } = await this.loadUploadGrant(assetId, token);
    if ((expectedBytes !== undefined && expectedBytes !== asset.expectedBytes)
      || (contentType !== undefined && (contentType !== asset.declaredMimeType || contentType !== claims.contentType))) {
      throw new StorageServiceError("UPLOAD_METADATA_MISMATCH");
    }
  }

  async createDownloadGrant(authorization: UploadAuthorization, assetId: string): Promise<{ assetId: string; download: { url: string; expiresAt: string } }> {
    this.assertIdentity(authorization);
    const asset = await this.repository.getOwnedAsset(authorization.ownerId, assetId, authorization.access);
    if (!asset || asset.workspaceId !== authorization.workspaceId) throw new StorageServiceError("ASSET_NOT_FOUND");
    if (asset.status !== "ready" || asset.privacy !== "private") throw new StorageServiceError("ASSET_NOT_READY");
    const adapter = this.providers.get(asset.providerId);
    if (!adapter) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
    try {
      const signed = await adapter.createSignedDownloadUrl(authorization.access, asset.bucket, asset.objectKey, DOWNLOAD_URL_TTL_SECONDS);
      this.assertShortLived(signed.expiresAt, DOWNLOAD_URL_TTL_SECONDS);
      await this.repository.recordUsage(asset.ownerId, asset.id, asset.actualBytes ?? 0, "download_grant", authorization.access);
      return { assetId, download: { url: signed.url, expiresAt: signed.expiresAt } };
    } catch {
      throw new StorageServiceError("DOWNLOAD_GRANT_FAILED");
    }
  }

  async downloadDocument(authorization: UploadAuthorization, assetId: string, signal?: AbortSignal): Promise<{ asset: StorageAsset; bytes: Uint8Array }> {
    this.assertIdentity(authorization);
    const asset = await this.repository.getOwnedAsset(authorization.ownerId, assetId, authorization.access);
    if (!asset || asset.workspaceId !== authorization.workspaceId || asset.kind !== "document" || asset.privacy !== "private") {
      throw new StorageServiceError("ASSET_NOT_FOUND");
    }
    if (asset.status !== "ready") throw new StorageServiceError("ASSET_NOT_READY");
    const adapter = this.providers.get(asset.providerId);
    if (!adapter) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
    try {
      const bytes = await adapter.download(authorization.access, asset.bucket, asset.objectKey, this.maxUploadBytes, signal);
      if (bytes.byteLength !== asset.actualBytes || bytes.byteLength > this.maxUploadBytes) {
        throw new StorageServiceError("DOWNLOAD_SIZE_MISMATCH");
      }
      await this.repository.recordUsage(asset.ownerId, asset.id, bytes.byteLength, "download_grant", authorization.access);
      return { asset, bytes };
    } catch (error) {
      if (error instanceof StorageServiceError) throw error;
      throw new StorageServiceError("DOWNLOAD_FAILED");
    }
  }

  async getAssetStatus(authorization: UploadAuthorization, assetId: string) {
    this.assertIdentity(authorization);
    const asset = await this.repository.getOwnedAsset(authorization.ownerId, assetId, authorization.access);
    if (!asset || asset.workspaceId !== authorization.workspaceId) throw new StorageServiceError("ASSET_NOT_FOUND");
    return {
      assetId: asset.id,
      status: asset.status,
      kind: asset.kind,
      filename: asset.originalFilename,
      declaredMimeType: asset.declaredMimeType,
      detectedMimeType: asset.detectedMimeType,
      bytes: asset.actualBytes,
      createdAt: asset.createdAt,
    };
  }

  async deleteAsset(authorization: UploadAuthorization, assetId: string): Promise<{ assetId: string; status: "deleting" }> {
    if (!this.isDeletionAvailable()) throw new StorageServiceError("PROCESSING_UNAVAILABLE");
    this.assertIdentity(authorization);
    const asset = await this.repository.markDeleting(authorization.ownerId, assetId, authorization.access);
    if (!asset || asset.workspaceId !== authorization.workspaceId) throw new StorageServiceError("ASSET_NOT_FOUND");
    return { assetId, status: "deleting" };
  }

  private assertShortLived(expiresAt: string, ttlSeconds: number) {
    const expiry = Date.parse(expiresAt);
    const now = Date.parse(this.now());
    if (!Number.isFinite(expiry) || !Number.isFinite(now) || expiry <= now || expiry > now + (ttlSeconds + 10) * 1_000) {
      throw new StorageServiceError("SIGNED_URL_INVALID_OR_EXPIRED");
    }
  }

  private assertIdentity(authorization: UploadAuthorization) {
    if (!authorization.ownerId || authorization.ownerId !== authorization.access.ownerId
      || !authorization.access.accessToken || !authorization.access.apiKey || !authorization.workspaceId) {
      throw new StorageServiceError("STORAGE_AUTH_REQUIRED");
    }
  }

  private isProcessingAvailable(): boolean {
    return typeof this.processingAvailable === "function" ? this.processingAvailable() : this.processingAvailable;
  }

  private isDeletionAvailable(): boolean {
    return typeof this.deletionAvailable === "function" ? this.deletionAvailable() : this.deletionAvailable;
  }

  private storageAccess(ownerId: string, fallback: StorageAccess): StorageAccess {
    return this.serviceRoleKey
      ? { ownerId, accessToken: this.serviceRoleKey, apiKey: this.apiKey }
      : fallback;
  }

  private async loadUploadGrant(assetId: string, token: string) {
    if (!this.isProcessingAvailable()) throw new StorageServiceError("PROCESSING_UNAVAILABLE");
    const secret = this.uploadSigningSecret;
    if (!secret) throw new StorageServiceError("UPLOAD_GRANT_INVALID");
    const claims = verifyUploadGrant(token, secret);
    if (!claims || claims.assetId !== assetId || claims.bucket !== privateBucket) throw new StorageServiceError("UPLOAD_GRANT_INVALID");
    if (!this.serviceRoleKey) throw new StorageServiceError("PRIVATE_STORAGE_UNAVAILABLE");
    const access: StorageAccess = { ownerId: claims.ownerId, accessToken: this.serviceRoleKey, apiKey: this.apiKey };
    const asset = await this.repository.getOwnedAsset(claims.ownerId, claims.assetId, access);
    if (!asset || asset.workspaceId !== claims.workspaceId || asset.objectKey !== claims.key || asset.bucket !== claims.bucket) {
      throw new StorageServiceError("ASSET_NOT_FOUND");
    }
    if (asset.status !== "pending_upload") throw new StorageServiceError("ASSET_STATE_CONFLICT");
    return { claims, access, asset };
  }

}
