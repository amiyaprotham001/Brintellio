import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/config.js";
import { SupabaseDocumentProcessingRepository } from "../../src/storage/supabase-document-processing.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const workspaceId = "20000000-0000-4000-8000-000000000002";
const assetId = "30000000-0000-4000-8000-000000000003";
const jobId = "40000000-0000-4000-8000-000000000004";
const leaseOwnerId = "50000000-0000-4000-8000-000000000005";
const config = loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" });

describe("Supabase document processing repository", () => {
  it("loads only the matching active lease and queued private document", async () => {
    const urls: URL[] = [];
    const fetcher = vi.fn(async (input: URL | Request | string) => {
      const url = new URL(input instanceof URL ? input : String(input));
      urls.push(url);
      const value = url.pathname.endsWith("storage_processing_jobs") ? [{
        id: jobId, owner_id: ownerId, workspace_id: workspaceId, asset_id: assetId, job_type: "document_process",
        processing_version: "document-v1", status: "leased", lease_owner: leaseOwnerId,
        lease_expires_at: new Date(Date.now() + 60_000).toISOString(),
      }] : [{
        id: assetId, owner_id: ownerId, workspace_id: workspaceId, provider_id: "supabase-storage",
        bucket: "brintellio-private-assets", object_key: `${ownerId}/${workspaceId}/${assetId}/notes.txt`,
        kind: "document", privacy: "private", original_filename: "notes.txt", declared_mime_type: "text/plain",
        detected_mime_type: null, expected_bytes: 24, actual_bytes: 24, sha256: null,
        status: "queued", processing_version: "document-v1", created_at: new Date().toISOString(),
      }];
      return new Response(JSON.stringify(value), { status: 200 });
    }) as typeof fetch;
    const repository = new SupabaseDocumentProcessingRepository(config, fetcher);
    const loaded = await repository.loadLeasedAsset({ id: jobId, leaseOwnerId, ownerId, workspaceId, assetId, processingVersion: "document-v1", requireEmbeddings: false });
    expect(loaded).toMatchObject({ id: assetId, ownerId, workspaceId, status: "queued", kind: "document", privacy: "private" });
    expect(urls[0]?.searchParams.get("lease_owner")).toBe(`eq.${leaseOwnerId}`);
    expect(urls[0]?.searchParams.get("status")).toBe("eq.leased");
    expect(urls[1]?.searchParams.get("owner_id")).toBe(`eq.${ownerId}`);
    expect(urls[1]?.searchParams.get("workspace_id")).toBe(`eq.${workspaceId}`);
    expect(urls[1]?.searchParams.get("status")).toBe("in.(queued,processing)");
  });

  it("commits successful results and failure states through lease-checked database RPCs", async () => {
    const calls: Array<{ url: URL; body: unknown }> = [];
    const fetcher = vi.fn(async (input: URL | Request | string, init?: RequestInit) => {
      const url = new URL(input instanceof URL ? input : String(input));
      calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const repository = new SupabaseDocumentProcessingRepository(config, fetcher);
    const page = { pageNumber: 1, text: "Extracted and validated page." };
    const section = { sectionNumber: 0, pageStart: 1, pageEnd: 1, text: page.text };
    await repository.commitDocumentResult({
      jobId, leaseOwnerId, ownerId, workspaceId, assetId, sha256: "a".repeat(64), detectedMimeType: "text/plain",
      processingVersion: "document-v1:scan-v2:text-v1", pages: [page], sections: [section], embeddings: null,
    });
    await repository.markProcessingFailed({ ownerId, workspaceId, assetId, jobId, leaseOwnerId, status: "quarantined", code: "MALICIOUS_FILE" });
    await repository.markProcessingRetryable({ ownerId, workspaceId, assetId, jobId, leaseOwnerId, code: "MALWARE_SCAN_UNAVAILABLE" });
    expect(calls.map(({ url }) => url.pathname.split("/").at(-1))).toEqual(["complete_document_processing", "fail_document_processing", "retry_document_processing"]);
    expect(calls[0]?.body).toMatchObject({ p_job_id: jobId, p_lease_owner: leaseOwnerId, p_owner_id: ownerId, p_workspace_id: workspaceId, p_asset_id: assetId, p_sections: [section] });
    expect(calls[1]?.body).toEqual({ p_job_id: jobId, p_lease_owner: leaseOwnerId, p_owner_id: ownerId, p_workspace_id: workspaceId, p_asset_id: assetId, p_status: "quarantined", p_error_code: "MALICIOUS_FILE" });
    expect(calls[2]?.body).toEqual({ p_job_id: jobId, p_lease_owner: leaseOwnerId, p_owner_id: ownerId, p_workspace_id: workspaceId, p_asset_id: assetId, p_error_code: "MALWARE_SCAN_UNAVAILABLE" });
    expect(calls.every(({ url }) => url.origin === "https://project.supabase.co")).toBe(true);
  });
});
