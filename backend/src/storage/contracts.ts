export type AssetKind = "document" | "image" | "audio";
export type AssetPrivacy = "private" | "public-approved";
export type AssetStatus = "pending_upload" | "queued" | "processing" | "ready" | "quarantined" | "failed" | "deleting";

export type StorageAccess = {
  ownerId: string;
  accessToken: string;
  apiKey: string;
};

export type StorageObject = {
  bucket: string;
  key: string;
  bytes: Uint8Array;
  contentType: string;
};

export type StorageObjectHead = {
  size: number;
  contentType: string;
  etag: string | null;
};

export type SignedStorageUrl = {
  url: string;
  method: "PUT" | "POST" | "GET";
  headers: Readonly<Record<string, string>>;
  fields?: Readonly<Record<string, string>>;
  expiresAt: string;
};

export interface StorageAdapter {
  readonly providerId: string;
  upload(access: StorageAccess, object: StorageObject, signal?: AbortSignal): Promise<StorageObjectHead>;
  download(access: StorageAccess, bucket: string, key: string, maxBytes: number, signal?: AbortSignal): Promise<Uint8Array>;
  delete(access: StorageAccess, bucket: string, key: string, signal?: AbortSignal): Promise<void>;
  head(access: StorageAccess, bucket: string, key: string, signal?: AbortSignal): Promise<StorageObjectHead>;
  createSignedUploadUrl(access: StorageAccess, bucket: string, key: string, contentType: string, expiresInSeconds: number): Promise<SignedStorageUrl>;
  createSignedDownloadUrl(access: StorageAccess, bucket: string, key: string, expiresInSeconds: number): Promise<SignedStorageUrl>;
}

export type StorageAsset = {
  id: string;
  ownerId: string;
  workspaceId: string;
  providerId: string;
  bucket: string;
  objectKey: string;
  kind: AssetKind;
  privacy: AssetPrivacy;
  originalFilename: string;
  declaredMimeType: string;
  expectedBytes: number;
  actualBytes: number | null;
  sha256: string | null;
  detectedMimeType: string | null;
  status: AssetStatus;
  processingVersion: string | null;
  createdAt: string;
};

export type StorageRepository = {
  assertWorkspaceOwner(ownerId: string, workspaceId: string, access: StorageAccess): Promise<boolean>;
  createPendingAfterQuotaCheck(asset: StorageAsset, access: StorageAccess): Promise<void>;
  getOwnedAsset(ownerId: string, assetId: string, access: StorageAccess): Promise<StorageAsset | null>;
  enqueueProcessing(asset: StorageAsset, access: StorageAccess, processingVersion: string): Promise<void>;
  markDeleting(ownerId: string, assetId: string, access: StorageAccess): Promise<StorageAsset | null>;
  markFailed(ownerId: string, assetId: string, reasonCode: string, access: StorageAccess): Promise<void>;
  recordUsage(ownerId: string, assetId: string, bytes: number, operation: "upload_grant" | "download_grant", access: StorageAccess): Promise<void>;
};

export type UploadAuthorization = {
  ownerId: string;
  workspaceId: string;
  access: StorageAccess;
};
