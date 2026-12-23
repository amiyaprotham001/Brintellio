import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { ProcessingJob, DocumentProcessingRepository, CachedExtraction } from "./document-processing.js";
import type { StorageAsset } from "./contracts.js";

const uuid = z.string().uuid();
const assetRow = z.object({
  id: uuid, owner_id: uuid, workspace_id: uuid, provider_id: z.string(), bucket: z.string(), object_key: z.string(),
  kind: z.enum(["document", "image", "audio"]), privacy: z.enum(["private", "public-approved"]), original_filename: z.string(),
  declared_mime_type: z.string(), detected_mime_type: z.string().nullable(), expected_bytes: z.number().int().positive(),
  actual_bytes: z.number().int().nonnegative().nullable(), sha256: z.string().nullable(),
  status: z.enum(["pending_upload", "queued", "processing", "ready", "quarantined", "failed", "deleting"]),
  processing_version: z.string().nullable(), created_at: z.string(),
}).passthrough();
const jobRow = z.object({ id: uuid, owner_id: uuid, workspace_id: uuid, asset_id: uuid, job_type: z.literal("document_process"), processing_version: z.string(), status: z.literal("leased"), lease_owner: uuid, lease_expires_at: z.string() }).passthrough();
const cacheRow = z.object({ pages: z.array(z.object({ pageNumber: z.number().int().positive(), text: z.string() }).strict()), sections: z.array(z.object({ sectionNumber: z.number().int().nonnegative(), pageStart: z.number().int().positive(), pageEnd: z.number().int().positive(), text: z.string() }).strict()), embeddings: z.array(z.array(z.number().finite())).nullable() }).strict();

export class SupabaseDocumentProcessingRepository implements DocumentProcessingRepository {
  private readonly baseUrl: string;

  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("DOCUMENT_PROCESSING_DATABASE_NOT_CONFIGURED");
    this.baseUrl = `${config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  }

  async loadLeasedAsset(job: ProcessingJob): Promise<StorageAsset | null> {
    const jobs = await this.select("storage_processing_jobs", {
      select: "id,owner_id,workspace_id,asset_id,job_type,processing_version,status,lease_owner,lease_expires_at",
      id: `eq.${job.id}`, owner_id: `eq.${job.ownerId}`, workspace_id: `eq.${job.workspaceId}`, asset_id: `eq.${job.assetId}`,
      job_type: "eq.document_process", status: "eq.leased", lease_owner: `eq.${job.leaseOwnerId}`, limit: "1",
    });
    const parsedJob = z.array(jobRow).safeParse(jobs);
    if (!parsedJob.success || !parsedJob.data[0] || Date.parse(parsedJob.data[0].lease_expires_at) <= Date.now()
      || parsedJob.data[0].processing_version !== job.processingVersion) return null;
    const rows = await this.select("storage_assets", {
      select: "id,owner_id,workspace_id,provider_id,bucket,object_key,kind,privacy,original_filename,declared_mime_type,detected_mime_type,expected_bytes,actual_bytes,sha256,status,processing_version,created_at",
      id: `eq.${job.assetId}`, owner_id: `eq.${job.ownerId}`, workspace_id: `eq.${job.workspaceId}`, kind: "eq.document", privacy: "eq.private", status: "in.(queued,processing)", limit: "1",
    });
    const parsed = z.array(assetRow).safeParse(rows);
    const row = parsed.success ? parsed.data[0] : undefined;
    return row ? toAsset(row) : null;
  }

  async markProcessing(ownerId: string, assetId: string, jobId: string, leaseOwnerId: string): Promise<void> {
    await this.rpc("start_document_processing", { p_job_id: jobId, p_lease_owner: leaseOwnerId, p_owner_id: ownerId, p_asset_id: assetId });
  }

  async findReusableExtraction(ownerId: string, workspaceId: string, sha256: string, version: string): Promise<CachedExtraction | null> {
    const rows = await this.select("document_processing_cache", {
      select: "pages,sections,embeddings", owner_id: `eq.${ownerId}`, workspace_id: `eq.${workspaceId}`,
      content_hash: `eq.${sha256}`, processing_version: `eq.${version}`, limit: "1",
    });
    const parsed = z.array(cacheRow).safeParse(rows);
    return parsed.success ? parsed.data[0] ?? null : null;
  }

  async commitDocumentResult(input: Parameters<DocumentProcessingRepository["commitDocumentResult"]>[0]): Promise<void> {
    await this.rpc("complete_document_processing", {
      p_job_id: input.jobId,
      p_lease_owner: input.leaseOwnerId,
      p_owner_id: input.ownerId,
      p_workspace_id: input.workspaceId,
      p_asset_id: input.assetId,
      p_sha256: input.sha256,
      p_detected_mime_type: input.detectedMimeType,
      p_processing_version: input.processingVersion,
      p_pages: input.pages,
      p_sections: input.sections,
      p_embeddings: input.embeddings,
    });
  }

  async markProcessingFailed(input: Parameters<DocumentProcessingRepository["markProcessingFailed"]>[0]): Promise<void> {
    await this.rpc("fail_document_processing", {
      p_job_id: input.jobId, p_lease_owner: input.leaseOwnerId, p_owner_id: input.ownerId,
      p_workspace_id: input.workspaceId, p_asset_id: input.assetId,
      p_status: input.status, p_error_code: input.code,
    });
  }

  async markProcessingRetryable(input: Parameters<DocumentProcessingRepository["markProcessingRetryable"]>[0]): Promise<void> {
    await this.rpc("retry_document_processing", {
      p_job_id: input.jobId, p_lease_owner: input.leaseOwnerId, p_owner_id: input.ownerId,
      p_workspace_id: input.workspaceId, p_asset_id: input.assetId, p_error_code: input.code,
    });
  }

  private async select(table: string, query: Record<string, string>): Promise<unknown> {
    const url = new URL(`${this.baseUrl}/${table}`);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const response = await this.request(url, { method: "GET", headers: { accept: "application/json" } });
    return response.json() as Promise<unknown>;
  }

  private async rpc(name: string, body: Record<string, unknown>): Promise<void> {
    const response = await this.request(new URL(`${this.baseUrl}/rpc/${name}`), {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body),
    });
    if (response.status !== 204 && !response.ok) throw new Error("DOCUMENT_PROCESSING_COMMIT_FAILED");
  }

  private request(url: URL, init: RequestInit): Promise<Response> {
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY!;
    return this.fetcher(url, {
      ...init,
      headers: { apikey: key, authorization: `Bearer ${key}`, ...init.headers },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
  }
}

function toAsset(row: z.infer<typeof assetRow>): StorageAsset {
  return {
    id: row.id, ownerId: row.owner_id, workspaceId: row.workspace_id, providerId: row.provider_id,
    bucket: row.bucket, objectKey: row.object_key, kind: row.kind, privacy: row.privacy,
    originalFilename: row.original_filename, declaredMimeType: row.declared_mime_type,
    detectedMimeType: row.detected_mime_type, expectedBytes: row.expected_bytes, actualBytes: row.actual_bytes,
    sha256: row.sha256, status: row.status, processingVersion: row.processing_version, createdAt: row.created_at,
  };
}
