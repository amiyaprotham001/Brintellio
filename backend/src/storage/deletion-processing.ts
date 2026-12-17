import type { StorageAccess, StorageAdapter, StorageAsset } from "./contracts.js";

export type DeletionJob = { id: string; ownerId: string; workspaceId: string; assetId: string };

export type DeletionRepository = {
  loadLeasedAsset(job: DeletionJob): Promise<StorageAsset | null>;
  completeDeletion(ownerId: string, assetId: string, jobId: string): Promise<void>;
  failDeletion(ownerId: string, assetId: string, jobId: string, code: string): Promise<void>;
};

export class StorageDeletionProcessor {
  constructor(
    private readonly repository: DeletionRepository,
    private readonly providers: ReadonlyMap<string, StorageAdapter>,
    private readonly workerAccess: (ownerId: string, workspaceId: string) => Promise<StorageAccess>,
  ) {}

  async process(job: DeletionJob, signal?: AbortSignal): Promise<{ assetId: string; deleted: true }> {
    const asset = await this.repository.loadLeasedAsset(job);
    if (!asset || asset.id !== job.assetId || asset.ownerId !== job.ownerId || asset.workspaceId !== job.workspaceId
      || !["deleting", "failed"].includes(asset.status)) throw new Error("DELETION_JOB_UNAVAILABLE");
    const adapter = this.providers.get(asset.providerId);
    if (!adapter) throw new Error("STORAGE_PROVIDER_UNAVAILABLE");
    try {
      const access = await this.workerAccess(job.ownerId, job.workspaceId);
      await adapter.delete(access, asset.bucket, asset.objectKey, signal);
      await this.repository.completeDeletion(job.ownerId, asset.id, job.id);
      return { assetId: asset.id, deleted: true };
    } catch {
      await this.repository.failDeletion(job.ownerId, asset.id, job.id, signal?.aborted ? "DELETION_CANCELLED" : "STORAGE_DELETE_FAILED");
      throw new Error("STORAGE_DELETE_FAILED");
    }
  }
}
