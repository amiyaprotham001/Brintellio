import type { AiEntitlements, AiUsageStore, AiStoredResult, PlanUsageStore } from "./ai-gateway.js";
import type { AiUsageEvent } from "./ai-accounting.js";
import type { AppConfig } from "./config.js";
import type { ByokRepository, StoredCredential } from "./byok.js";
import type { BillingRepository } from "./billing/repository.js";

type ReservationRow = { reservation_id: string; duplicate: boolean };

class SupabaseServiceRoleRest {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {}

  private get baseUrl() {
    if (!this.config.SUPABASE_URL || !this.config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("AI storage is not configured");
    return `${this.config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  }

  protected async request<T>(path: string, init?: RequestInit): Promise<T> {
    const key = this.config.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error("AI storage is not configured");
    const response = await this.fetcher(`${this.baseUrl}/${path}`, {
      ...init,
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        ...init?.headers,
      },
      signal: init?.signal ?? AbortSignal.timeout(this.config.SUPABASE_REST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`AI storage request failed (${response.status})`);
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  protected rpc<T>(name: string, parameters: Record<string, unknown>) {
    return this.request<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(parameters) });
  }

  select<T>(path: string) {
    return this.request<T>(path);
  }
}

export class SupabaseAiUsageStore extends SupabaseServiceRoleRest implements AiUsageStore {
  async reserve(input: Parameters<AiUsageStore["reserve"]>[0]) {
    const rows = await this.rpc<ReservationRow[]>("reserve_ai_usage", {
      p_owner_id: input.actorId,
      p_request_id: input.requestId,
      p_workspace_id: input.workspaceId,
      p_estimated_cost_micros_usd: input.estimatedCostMicrosUsd,
      p_key_mode: input.keyMode,
    });
    const row = rows[0];
    if (!row?.reservation_id) throw new Error("AI usage reservation returned no row");
    return { id: row.reservation_id, duplicate: row.duplicate };
  }

  async settle(input: Parameters<AiUsageStore["settle"]>[0]) {
    await this.rpc("settle_ai_usage", {
      p_owner_id: input.ownerId,
      p_reservation_id: input.reservationId,
      p_settled_cost_micros_usd: input.settledCostMicrosUsd,
      p_settlement_source: input.settlementSource,
      p_status: input.status,
    });
  }

  async record(event: AiUsageEvent) {
    await this.rpc("record_ai_usage_event", { p_event: event });
  }

  async saveResult(input: { reservationId: string; result: AiStoredResult }) {
    await this.rpc("save_ai_usage_result", {
      p_owner_id: input.result.event.actorId,
      p_reservation_id: input.reservationId,
      p_result: input.result,
    });
  }

  async getResult(actorId: string, requestId: string) {
    return this.rpc<AiStoredResult | null>("get_ai_usage_result", { p_owner_id: actorId, p_request_id: requestId });
  }
}

export class SupabaseAiPlanUsageStore extends SupabaseServiceRoleRest implements PlanUsageStore {
  async reserve(input: Parameters<PlanUsageStore["reserve"]>[0]) {
    const scopeKind = input.workspaceId ? "workspace" : "user";
    const rows = await this.rpc<ReservationRow[]>("reserve_billing_usage", {
      p_owner_id: input.actorId,
      p_scope_kind: scopeKind,
      p_scope_id: input.workspaceId ?? input.actorId,
      p_limit_key: input.limitKey,
      p_units: input.units,
      p_idempotency_key: input.idempotencyKey,
    });
    const row = rows[0];
    if (!row?.reservation_id) throw new Error("AI plan usage reservation returned no row");
    return { id: row.reservation_id, duplicate: row.duplicate };
  }

  async settle(input: Parameters<PlanUsageStore["settle"]>[0]) {
    await this.rpc("settle_billing_usage", {
      p_owner_id: input.ownerId,
      p_reservation_id: input.reservationId,
      p_actual_units: input.units,
    });
  }
}

export class SupabaseAiEntitlements implements AiEntitlements {
  constructor(private readonly billing: BillingRepository) {}

  async allowsFeature(actorId: string, featureKey: string) {
    return (await this.billing.entitlement(actorId, featureKey)).allowed;
  }

  allowsModel(actorId: string, modelId: string) {
    return this.billing.modelAllowed(actorId, modelId);
  }
}

export function createSupabaseAiAuthorizer(config: AppConfig, fetcher: typeof fetch = fetch) {
  const rest = new SupabaseServiceRoleRest(config, fetcher);
  return async (actorId: string, workspaceId: string | null) => {
    if (!workspaceId) return { permissionVersion: `personal:${actorId}` };
    const rows = await rest.select<Array<{ id: string; updated_at: string }>>(
      `personal_workspaces?select=id,updated_at&id=eq.${encodeURIComponent(workspaceId)}&owner_id=eq.${encodeURIComponent(actorId)}&limit=1`,
    );
    const workspace = rows[0];
    return workspace ? { permissionVersion: `workspace:${workspace.id}:${workspace.updated_at}` } : null;
  };
}

type ByokRow = {
  owner_id: string;
  provider_id: string;
  ciphertext: string | null;
  key_version: number;
  credential_version: number;
  status: "active" | "revoked";
  updated_at: string;
};

export class SupabaseByokRepository extends SupabaseServiceRoleRest implements ByokRepository {
  async get(ownerId: string, providerId: string): Promise<StoredCredential | null> {
    const rows = await this.request<ByokRow[]>(`ai_byok_credentials?select=owner_id,provider_id,ciphertext,key_version,credential_version,status,updated_at&owner_id=eq.${encodeURIComponent(ownerId)}&provider_id=eq.${encodeURIComponent(providerId)}&limit=1`);
    const row = rows[0];
    return row ? {
      ownerId: row.owner_id,
      providerId: row.provider_id,
      ciphertext: row.ciphertext,
      keyVersion: row.key_version,
      credentialVersion: row.credential_version,
      status: row.status,
      updatedAt: row.updated_at,
    } : null;
  }

  async put(credential: StoredCredential): Promise<void> {
    await this.request("ai_byok_credentials?on_conflict=owner_id,provider_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        owner_id: credential.ownerId,
        provider_id: credential.providerId,
        ciphertext: credential.ciphertext,
        key_version: credential.keyVersion,
        credential_version: credential.credentialVersion,
        status: credential.status,
        updated_at: credential.updatedAt,
      }),
    });
  }

  async revoke(ownerId: string, providerId: string, updatedAt: string): Promise<void> {
    await this.request(`ai_byok_credentials?owner_id=eq.${encodeURIComponent(ownerId)}&provider_id=eq.${encodeURIComponent(providerId)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ status: "revoked", ciphertext: null, updated_at: updatedAt }),
    });
  }

  async delete(ownerId: string, providerId: string): Promise<void> {
    await this.request(`ai_byok_credentials?owner_id=eq.${encodeURIComponent(ownerId)}&provider_id=eq.${encodeURIComponent(providerId)}`, {
      method: "DELETE",
      headers: { Prefer: "return=minimal" },
    });
  }
}
