import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/config.js";
import { SupabaseDocumentProcessingWorker } from "../../src/storage/document-worker.js";
import type { DocumentProcessor } from "../../src/storage/document-processing.js";

const job = {
  id: "40000000-0000-4000-8000-000000000004",
  owner_id: "10000000-0000-4000-8000-000000000001",
  workspace_id: "20000000-0000-4000-8000-000000000002",
  asset_id: "30000000-0000-4000-8000-000000000003",
  job_type: "document_process",
  processing_version: "document-v1",
  status: "leased",
  lease_owner: "50000000-0000-4000-8000-000000000005",
  lease_expires_at: new Date(Date.now() + 180_000).toISOString(),
};

describe("Supabase document processing worker", () => {
  it("claims a document job and passes its lease identity to the processor", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      return url.pathname.endsWith("claim_document_processing_job") ? Response.json([job]) : Response.json(true);
    });
    const process = vi.fn(async () => ({ assetId: job.asset_id, reused: false, pages: 1, sections: 1 }));
    const worker = new SupabaseDocumentProcessingWorker(
      loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" }),
      { process } as unknown as DocumentProcessor,
      pino({ enabled: false }),
      fetcher,
    );
    await expect(worker.runOnce()).resolves.toBe(true);
    expect(worker.isReady).toBe(true);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("claim_document_processing_job");
    expect(process).toHaveBeenCalledWith({
      id: job.id, leaseOwnerId: job.lease_owner, ownerId: job.owner_id, workspaceId: job.workspace_id,
      assetId: job.asset_id, processingVersion: job.processing_version, requireEmbeddings: false,
    }, expect.any(AbortSignal));
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("does no work when the claim result is empty", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([]));
    const worker = new SupabaseDocumentProcessingWorker(
      loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" }),
      { process: vi.fn() } as unknown as DocumentProcessor,
      pino({ enabled: false }),
      fetcher,
    );
    await expect(worker.runOnce()).resolves.toBe(false);
    expect(worker.isReady).toBe(true);
  });

  it("aborts an active document job during graceful shutdown", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([job]));
    let processSignal: AbortSignal | undefined;
    const process = vi.fn(async (_job: unknown, signal: AbortSignal) => {
      processSignal = signal;
      await new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      return { assetId: job.asset_id, reused: false, pages: 1, sections: 1 };
    });
    const worker = new SupabaseDocumentProcessingWorker(
      loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" }),
      { process } as unknown as DocumentProcessor,
      pino({ enabled: false }),
      fetcher,
    );
    const active = worker.runOnce();
    await vi.waitFor(() => expect(process).toHaveBeenCalledOnce());
    worker.stop();
    await expect(active).resolves.toBe(true);
    expect(processSignal?.aborted).toBe(true);
  });

  it("releases a claimed lease if shutdown starts while the claim request is pending", async () => {
    let resolveClaim!: (response: Response) => void;
    const claimResponse = new Promise<Response>((resolve) => { resolveClaim = resolve; });
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/claim_document_processing_job")) return claimResponse;
      if (url.pathname.endsWith("/release_document_processing_claim")) return new Response(null, { status: 204 });
      throw new Error("unexpected RPC");
    });
    const process = vi.fn();
    const worker = new SupabaseDocumentProcessingWorker(
      loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" }),
      { process } as unknown as DocumentProcessor,
      pino({ enabled: false }),
      fetcher,
    );
    const active = worker.runOnce();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    worker.stop();
    resolveClaim(Response.json([job]));

    await expect(active).resolves.toBe(false);
    expect(fetcher.mock.calls.map(([input]) => new URL(String(input)).pathname.split("/").at(-1)))
      .toEqual(["claim_document_processing_job", "release_document_processing_claim"]);
    expect(process).not.toHaveBeenCalled();
  });

  it("stays unavailable when the processing migration RPC is unreachable", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("missing RPC", { status: 404 }));
    const worker = new SupabaseDocumentProcessingWorker(
      loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" }),
      { process: vi.fn() } as unknown as DocumentProcessor,
      pino({ enabled: false }),
      fetcher,
    );
    await expect(worker.runOnce()).rejects.toThrow("DOCUMENT_JOB_RPC_FAILED");
    expect(worker.isReady).toBe(false);
  });

  it("does not poll the database or enable uploads while scanner readiness fails", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const checkDependencies = vi.fn(async () => { throw new Error("DOCUMENT_SCANNER_NOT_READY"); });
    const worker = new SupabaseDocumentProcessingWorker(
      loadConfig({ NODE_ENV: "test", SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" }),
      { process: vi.fn() } as unknown as DocumentProcessor,
      pino({ enabled: false }),
      fetcher,
      checkDependencies,
    );
    const task = worker.start();
    await vi.waitFor(() => expect(checkDependencies).toHaveBeenCalledOnce());
    expect(worker.isReady).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    worker.stop();
    await task;
  });
});
