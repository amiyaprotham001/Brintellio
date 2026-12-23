import type { AppConfig } from "../config.js";
import type { AssetKind } from "./contracts.js";
import { StorageService } from "./service.js";
import { SupabaseStorageAdapter } from "./supabase-storage.js";
import { SupabaseStorageRepository } from "./supabase-repository.js";

export function createSupabaseStorageService(
  config: AppConfig,
  fetcher: typeof fetch = fetch,
  processingAvailable: boolean | (() => boolean) = false,
  enabledKinds: ReadonlySet<AssetKind> = new Set<AssetKind>(["document", "image", "audio"]),
  deletionAvailable = false,
): StorageService {
  const adapter = new SupabaseStorageAdapter(config, fetcher);
  const repository = new SupabaseStorageRepository(config, fetcher);
  return new StorageService(repository, new Map([[adapter.providerId, adapter]]), () => new Date().toISOString(), undefined,
    config.STORAGE_UPLOAD_SIGNING_SECRET, config.SUPABASE_ANON_KEY, config.SUPABASE_SERVICE_ROLE_KEY, processingAvailable, enabledKinds, deletionAvailable);
}
