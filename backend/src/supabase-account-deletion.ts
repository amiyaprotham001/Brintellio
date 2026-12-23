import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AppConfig } from "./config.js";
import { AccountDeletionError, type AccountDeletionPhase, type AccountDeletionProvider, type AccountDeletionRepository, type AccountDeletionRequest } from "./account-deletion.js";
import { privateBucket } from "./storage/file-validation.js";

const uuid = z.string().uuid();
const requestRow = z.object({ request_id: uuid, request_status: z.string() }).strict();
const deletionRow = z.object({
  id: uuid,
  owner_id: uuid,
  phase: z.enum(["quiesce", "retain_billing", "delete_storage", "purge_private_data", "delete_auth"]),
  attempts: z.number().int().nonnegative(),
}).passthrough();

export class SupabaseAccountDeletionRepository implements AccountDeletionRepository {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY || !config.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("ACCOUNT_DELETION_DATABASE_NOT_CONFIGURED");
    }
  }

  async request(ownerId: string, accessToken: string): Promise<{ id: string; status: string }> {
    if (!uuid.safeParse(ownerId).success || !accessToken) throw new AccountDeletionError("ACCOUNT_DELETION_AUTH_REQUIRED");
    const result = await this.rpc("request_account_deletion", {}, accessToken);
    const row = requestRow.safeParse(Array.isArray(result) ? result[0] : result);
    if (!row.success) throw new AccountDeletionError("ACCOUNT_DELETION_REQUEST_INVALID");
    return { id: row.data.request_id, status: row.data.request_status };
  }

  async claim(workerId: string): Promise<AccountDeletionRequest | null> {
    const result = await this.rpc("claim_account_deletion_request", { p_worker_id: workerId });
    const value = Array.isArray(result) ? result[0] : result;
    if (value == null) return null;
    const row = deletionRow.safeParse(value);
    if (!row.success) throw new AccountDeletionError("ACCOUNT_DELETION_RESPONSE_INVALID");
    return { id: row.data.id, ownerId: row.data.owner_id, phase: row.data.phase, attempts: row.data.attempts };
  }

  async heartbeat(requestId: string, workerId: string) {
    if (!this.boolean(await this.rpc("heartbeat_account_deletion_request", { p_request_id: requestId, p_worker_id: workerId }))) {
      throw new AccountDeletionError("ACCOUNT_DELETION_LEASE_LOST");
    }
  }

  async prepare(requestId: string, workerId: string) {
    return this.boolean(await this.rpc("prepare_account_deletion", { p_request_id: requestId, p_worker_id: workerId }));
  }

  async retainBilling(requestId: string, workerId: string) {
    await this.rpc("retain_account_billing_for_deletion", { p_request_id: requestId, p_worker_id: workerId });
  }

  async purgePrivateData(requestId: string, workerId: string) {
    await this.rpc("purge_account_private_records", { p_request_id: requestId, p_worker_id: workerId });
  }

  async setPhase(requestId: string, workerId: string, phase: Exclude<AccountDeletionPhase, "quiesce">) {
    if (!this.boolean(await this.rpc("set_account_deletion_phase", { p_request_id: requestId, p_worker_id: workerId, p_phase: phase }))) {
      throw new AccountDeletionError("ACCOUNT_DELETION_LEASE_LOST");
    }
  }

  async defer(requestId: string, workerId: string, seconds: number) {
    if (!this.boolean(await this.rpc("defer_account_deletion_request", { p_request_id: requestId, p_worker_id: workerId, p_wait_seconds: seconds }))) {
      throw new AccountDeletionError("ACCOUNT_DELETION_LEASE_LOST");
    }
  }

  async fail(requestId: string, workerId: string, code: string, retrySeconds: number) {
    await this.rpc("fail_account_deletion_request", {
      p_request_id: requestId, p_worker_id: workerId, p_error_code: code, p_retry_seconds: retrySeconds,
    });
  }

  async complete(requestId: string, workerId: string) {
    if (!this.boolean(await this.rpc("complete_account_deletion_request", { p_request_id: requestId, p_worker_id: workerId }))) {
      throw new AccountDeletionError("ACCOUNT_DELETION_LEASE_LOST");
    }
  }

  async purgeExpiredBillingRecords() {
    await this.rpc("purge_expired_account_deletion_billing_records", {});
  }

  private boolean(value: unknown): boolean {
    return value === true || (Array.isArray(value) && value[0] === true);
  }

  private async rpc(functionName: string, body: Record<string, unknown>, accessToken?: string): Promise<unknown> {
    const url = new URL(`/rest/v1/rpc/${functionName}`, this.config.SUPABASE_URL);
    const key = accessToken ? this.config.SUPABASE_ANON_KEY! : this.config.SUPABASE_SERVICE_ROLE_KEY!;
    const response = await this.fetcher(url, {
      method: "POST",
      headers: {
        apikey: key,
        authorization: `Bearer ${accessToken ?? this.config.SUPABASE_SERVICE_ROLE_KEY!}`,
        "content-type": "application/json",
        accept: "application/json",
        "accept-profile": "public",
        "content-profile": "public",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (!response.ok) {
      const errorBody = await response.json().catch(() => null) as { message?: unknown } | null;
      if (errorBody?.message === "BILLING_RETENTION_POLICY_REQUIRED" || errorBody?.message === "EXTERNAL_STORAGE_CLEANUP_REQUIRED") {
        throw new AccountDeletionError(errorBody.message);
      }
      throw new AccountDeletionError("ACCOUNT_DELETION_DATABASE_UNAVAILABLE");
    }
    if (response.status === 204) return null;
    return response.json() as Promise<unknown>;
  }
}

export class SupabaseAccountDeletionProvider implements AccountDeletionProvider {
  private readonly client: SupabaseClient;

  constructor(config: AppConfig, fetcher: typeof fetch = fetch) {
    if (!config.SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("ACCOUNT_DELETION_PROVIDER_NOT_CONFIGURED");
    this.client = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(config.SUPABASE_REST_TIMEOUT_MS) }) },
    });
  }

  async blockUser(ownerId: string) {
    const { data, error } = await this.client.auth.admin.getUserById(ownerId);
    if (error) {
      if (error.status === 404) return;
      throw new AccountDeletionError("ACCOUNT_DELETION_AUTH_UNAVAILABLE");
    }
    const { error: updateError } = await this.client.auth.admin.updateUserById(ownerId, {
      app_metadata: { ...data.user.app_metadata, account_deletion_pending: true },
      ban_duration: "876000h",
    });
    if (updateError) throw new AccountDeletionError("ACCOUNT_DELETION_AUTH_UNAVAILABLE");
  }

  async deleteAuthUser(ownerId: string) {
    const { error } = await this.client.auth.admin.deleteUser(ownerId);
    if (error && error.status !== 404) throw new AccountDeletionError("ACCOUNT_DELETION_AUTH_UNAVAILABLE");
  }

  async deleteOwnerObjects(ownerId: string) {
    await this.deleteFolder(ownerId);
  }

  private async deleteFolder(folder: string): Promise<void> {
    const objects: string[] = [];
    const folders: string[] = [];
    let offset = 0;
    while (true) {
      const { data, error } = await this.client.storage.from(privateBucket).list(folder, {
        limit: 100,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw new AccountDeletionError("ACCOUNT_DELETION_STORAGE_UNAVAILABLE");
      for (const entry of data ?? []) {
        const path = `${folder}/${entry.name}`;
        if (entry.id === null) folders.push(path);
        else objects.push(path);
      }
      if (!data || data.length < 100) break;
      offset += data.length;
    }
    for (const child of folders) await this.deleteFolder(child);
    for (let offset = 0; offset < objects.length; offset += 100) {
      const { error } = await this.client.storage.from(privateBucket).remove(objects.slice(offset, offset + 100));
      if (error) throw new AccountDeletionError("ACCOUNT_DELETION_STORAGE_UNAVAILABLE");
    }
  }
}
