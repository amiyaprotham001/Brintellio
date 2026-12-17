import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { StorageAccess, StorageAsset, StorageRepository } from "./contracts.js";
import { privateBucket } from "./file-validation.js";

const assetRow = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  workspace_id: z.string().uuid(),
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

export class SupabaseStorageRepository implements StorageRepository {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) throw new Error("SUPABASE_STORAGE_NOT_CONFIGURED");
  }

  async assertWorkspaceOwner(ownerId: string, workspaceId: string, access: StorageAccess): Promise<boolean> {
    this.assertActor(ownerId, access);
    const rows = await this.table(access, "personal_workspaces", {
      select: "id",
      id: `eq.${workspaceId}`,
      owner_id: `eq.${ownerId}`,
      limit: "1",
    });
    return Array.isArray(rows) && rows.length === 1;
  }

  async createPendingAfterQuotaCheck(asset: StorageAsset, access: StorageAccess): Promise<void> {
    this.assertActor(asset.ownerId, access);
    if (asset.providerId !== "supabase-storage" || asset.bucket !== privateBucket || asset.privacy !== "private") throw new Error("PRIVATE_STORAGE_POLICY_VIOLATION");
    const result = await this.rpc(access, "create_storage_asset", {
      p_asset_id: asset.id,
      p_workspace_id: asset.workspaceId,
      p_kind: asset.kind,
      p_filename: asset.originalFilename,
      p_mime_type: asset.declaredMimeType,
      p_expected_bytes: asset.expectedBytes,
    });
    const row = Array.isArray(result) ? result[0] : result;
    const parsed = assetRow.safeParse(row);
    if (!parsed.success || parsed.data.id !== asset.id || parsed.data.owner_id !== asset.ownerId || parsed.data.object_key !== asset.objectKey) {
      throw new Error("STORAGE_ASSET_CREATE_FAILED");
    }
  }

  async getOwnedAsset(ownerId: string, assetId: string, access: StorageAccess): Promise<StorageAsset | null> {
    this.assertActor(ownerId, access);
    const rows = await this.table(access, "storage_assets", {
      select: "id,owner_id,workspace_id,provider_id,bucket,object_key,kind,privacy,original_filename,declared_mime_type,detected_mime_type,expected_bytes,actual_bytes,sha256,status,processing_version,created_at",
      id: `eq.${assetId}`,
      owner_id: `eq.${ownerId}`,
      limit: "1",
    });
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const parsed = assetRow.safeParse(rows[0]);
    if (!parsed.success) throw new Error("STORAGE_ASSET_READ_FAILED");
    return toAsset(parsed.data);
  }

  async enqueueProcessing(asset: StorageAsset, access: StorageAccess, processingVersion: string): Promise<void> {
    this.assertActor(asset.ownerId, access);
    await this.rpc(access, "finalize_storage_upload", { p_asset_id: asset.id, p_processing_version: processingVersion });
  }

  async markDeleting(ownerId: string, assetId: string, access: StorageAccess): Promise<StorageAsset | null> {
    this.assertActor(ownerId, access);
    const result = await this.rpc(access, "request_storage_asset_delete", { p_asset_id: assetId });
    const row = Array.isArray(result) ? result[0] : result;
    if (row === null || row === undefined) return null;
    const parsed = assetRow.safeParse(row);
    if (!parsed.success || parsed.data.owner_id !== ownerId) return null;
    return toAsset(parsed.data);
  }

  async markFailed(ownerId: string, assetId: string, reasonCode: string, access: StorageAccess): Promise<void> {
    this.assertActor(ownerId, access);
    await this.rpc(access, "fail_storage_upload", { p_asset_id: assetId, p_reason_code: reasonCode.slice(0, 80) });
  }

  async recordUsage(ownerId: string, assetId: string, bytes: number, operation: "upload_grant" | "download_grant", access: StorageAccess): Promise<void> {
    this.assertActor(ownerId, access);
    await this.rpc(access, "record_storage_usage", { p_asset_id: assetId, p_bytes: bytes, p_operation: operation });
  }

  private assertActor(ownerId: string, access: StorageAccess) {
    if (!ownerId || access.ownerId !== ownerId || !access.accessToken || !access.apiKey) throw new Error("STORAGE_AUTH_REQUIRED");
  }

  private async table(access: StorageAccess, name: "personal_workspaces" | "storage_assets", query: Record<string, string>): Promise<unknown> {
    const url = new URL(`/rest/v1/${name}`, this.config.SUPABASE_URL);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return this.send(access, url, { method: "GET", headers: { accept: "application/json" } });
  }

  private async rpc(access: StorageAccess, functionName: string, body: Record<string, unknown>): Promise<unknown> {
    return this.send(access, new URL(`/rest/v1/rpc/${functionName}`, this.config.SUPABASE_URL), {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
  }

  private async send(access: StorageAccess, url: URL, init: RequestInit): Promise<unknown> {
    const response = await this.fetcher(url, {
      ...init,
      headers: {
        apikey: access.apiKey,
        authorization: `Bearer ${access.accessToken}`,
        ...init.headers,
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error("STORAGE_DATABASE_OPERATION_FAILED");
    if (response.status === 204) return null;
    return response.json() as Promise<unknown>;
  }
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
