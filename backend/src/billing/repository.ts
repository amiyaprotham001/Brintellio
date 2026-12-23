import type { AppConfig } from "../config.js";

export type BillingEnvironment = "sandbox" | "production";
export type Entitlement = { allowed: boolean; plan_id: string | null; plan_version: number | null; is_paid: boolean | null };
export type BillingState = {
  plan_id: string | null;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
};
export type PolarCustomerState = {
  external_id?: string | null;
  active_subscriptions?: Array<{
    id: string;
    product_id: string;
    status: "active" | "trialing";
    current_period_start: string;
    current_period_end: string;
    cancel_at_period_end: boolean;
  }>;
};

export class BillingRepository {
  constructor(private readonly config: AppConfig, private readonly fetcher: typeof fetch = fetch) {}

  private get baseUrl() {
    if (!this.config.SUPABASE_URL || !this.config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Billing storage is not configured");
    return `${this.config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1`;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.config.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Billing storage is not configured");
    const response = await this.fetcher(`${this.baseUrl}/${path}`, {
      ...init,
      headers: {
        apikey: this.config.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${this.config.SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
        ...init?.headers,
      },
      signal: init?.signal ?? AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Billing storage request failed (${response.status})`);
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  private rpc<T>(name: string, parameters: Record<string, unknown>) {
    return this.request<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(parameters) });
  }

  async planProduct(planId: string, environment: BillingEnvironment): Promise<string | null> {
    const encodedPlan = encodeURIComponent(planId);
    const encodedEnvironment = encodeURIComponent(environment);
    const [mappings, plans, settings] = await Promise.all([
      this.request<Array<{ polar_product_id: string }>>(`billing_product_mappings?select=polar_product_id&environment=eq.${encodedEnvironment}&plan_id=eq.${encodedPlan}&enabled=eq.true&limit=2`),
      this.request<Array<{ plan_id: string }>>(`billing_plan_catalog?select=plan_id&plan_id=eq.${encodedPlan}&enabled=eq.true&effective_from=lte.${encodeURIComponent(new Date().toISOString())}&or=(effective_until.is.null,effective_until.gt.${encodeURIComponent(new Date().toISOString())})&limit=1`),
      this.request<Array<{ polar_enabled: boolean }>>("billing_platform_settings?select=polar_enabled&singleton_id=eq.1&limit=1"),
    ]);
    if (!settings[0]?.polar_enabled || plans.length !== 1 || mappings.length !== 1) return null;
    return mappings[0]?.polar_product_id ?? null;
  }

  async availablePaidPlans(environment: BillingEnvironment): Promise<string[]> {
    const encodedEnvironment = encodeURIComponent(environment);
    const now = encodeURIComponent(new Date().toISOString());
    const [plans, mappings, settings] = await Promise.all([
      this.request<Array<{ plan_id: string }>>(`billing_plan_catalog?select=plan_id&enabled=eq.true&is_paid=eq.true&effective_from=lte.${now}&or=(effective_until.is.null,effective_until.gt.${now})`),
      this.request<Array<{ plan_id: string }>>(`billing_product_mappings?select=plan_id&environment=eq.${encodedEnvironment}&enabled=eq.true`),
      this.request<Array<{ polar_enabled: boolean }>>("billing_platform_settings?select=polar_enabled&singleton_id=eq.1&limit=1"),
    ]);
    if (!settings[0]?.polar_enabled) return [];
    const mappingCounts = new Map<string, number>();
    for (const mapping of mappings) mappingCounts.set(mapping.plan_id, (mappingCounts.get(mapping.plan_id) ?? 0) + 1);
    return plans.filter((plan) => mappingCounts.get(plan.plan_id) === 1).map((plan) => plan.plan_id).sort();
  }

  async prorationBehavior(): Promise<"invoice" | "prorate" | "next_period" | null> {
    const rows = await this.request<Array<{ subscription_proration_behavior: "invoice" | "prorate" | "next_period" | null }>>(
      "billing_platform_settings?select=subscription_proration_behavior&singleton_id=eq.1&limit=1",
    );
    return rows[0]?.subscription_proration_behavior ?? null;
  }

  async accountState(ownerId: string): Promise<BillingState | null> {
    await this.rpc<string>("ensure_billing_account", { p_owner_id: ownerId });
    const rows = await this.request<BillingState[]>(`billing_account_state?select=plan_id,status,current_period_end,cancel_at_period_end&owner_id=eq.${encodeURIComponent(ownerId)}&limit=1`);
    return rows[0] ?? null;
  }

  async subscriptionId(ownerId: string): Promise<string | null> {
    const rows = await this.request<Array<{ polar_subscription_id: string | null }>>(
      `billing_account_state?select=polar_subscription_id&owner_id=eq.${encodeURIComponent(ownerId)}&limit=1`,
    );
    return rows[0]?.polar_subscription_id ?? null;
  }

  async entitlement(ownerId: string, featureKey: string): Promise<Entitlement> {
    const rows = await this.rpc<Entitlement[]>("billing_entitlement", { p_owner_id: ownerId, p_feature_key: featureKey });
    return rows[0] ?? { allowed: false, plan_id: null, plan_version: null, is_paid: null };
  }

  async modelAllowed(ownerId: string, modelId: string): Promise<boolean> {
    const account = await this.accountState(ownerId);
    if (!account?.plan_id || !["free", "active", "trialing"].includes(account.status)
      || account.current_period_end && new Date(account.current_period_end).getTime() <= Date.now()) return false;
    const plan = await this.request<Array<{ plan_id: string }>>(
      `billing_plan_catalog?select=plan_id&plan_id=eq.${encodeURIComponent(account.plan_id)}&enabled=eq.true&effective_from=lte.${encodeURIComponent(new Date().toISOString())}&or=(effective_until.is.null,effective_until.gt.${encodeURIComponent(new Date().toISOString())})&limit=1`,
    );
    if (plan.length !== 1) return false;
    const rows = await this.request<Array<{ enabled: boolean }>>(
      `billing_plan_models?select=enabled&plan_id=eq.${encodeURIComponent(account.plan_id)}&model_id=eq.${encodeURIComponent(modelId)}&enabled=eq.true&limit=1`,
    );
    return rows.length === 1;
  }

  async applyPolarEvent(input: {
    eventId: string; eventType: string; apiVersion: string; environment: BillingEnvironment;
    externalCustomerId: string | null; eventAt: string; customerState?: PolarCustomerState | null;
    order?: unknown; refund?: unknown;
  }) {
    return this.rpc<Array<{ duplicate: boolean; outcome: string }>>("apply_polar_billing_event", {
      p_event_id: input.eventId,
      p_event_type: input.eventType,
      p_api_version: input.apiVersion,
      p_environment: input.environment,
      p_external_customer_id: input.externalCustomerId,
      p_provider_event_at: input.eventAt,
      p_customer_state: input.customerState ?? null,
      p_order: input.order ?? null,
      p_refund: input.refund ?? null,
    });
  }

  grantPaidOrderCredits(input: {
    eventId: string; environment: BillingEnvironment; externalCustomerId: string; order: unknown;
  }) {
    return this.rpc<Array<{ outcome: string; grants_applied: number }>>("grant_polar_paid_order_credits", {
      p_event_id: input.eventId,
      p_environment: input.environment,
      p_external_customer_id: input.externalCustomerId,
      p_order: input.order,
    });
  }

  async ownerForSubscription(subscriptionId: string): Promise<string | null> {
    const rows = await this.request<Array<{ owner_id: string }>>(
      `billing_account_state?select=owner_id&polar_subscription_id=eq.${encodeURIComponent(subscriptionId)}&limit=1`,
    );
    return rows[0]?.owner_id ?? null;
  }

  beginRefund(input: { orderId: string; amount: number; reason: string; idempotencyKey: string }) {
    return this.rpc<Array<{ request_id: string; duplicate: boolean; status: string; currency: string }>>("begin_polar_refund", {
      p_order_id: input.orderId, p_amount: input.amount, p_reason: input.reason, p_idempotency_key: input.idempotencyKey,
    });
  }

  finishRefund(requestId: string, refundId: string | null, status: "succeeded" | "failed" | "unknown") {
    return this.rpc<string>("finish_polar_refund", { p_request_id: requestId, p_refund_id: refundId, p_status: status });
  }

  async recordConsent(ownerId: string, granted: boolean, policyVersion: string): Promise<void> {
    await this.rpc<string>("record_monetag_consent", { p_owner_id: ownerId, p_granted: granted, p_policy_version: policyVersion });
  }

  async adPlacement(ownerId: string, path: string): Promise<{ eligible: boolean; zone_id: string | null; ad_format: string | null }> {
    await this.rpc<string>("ensure_billing_account", { p_owner_id: ownerId });
    const rows = await this.rpc<Array<{ eligible: boolean; zone_id: string | null; ad_format: string | null }>>(
      "monetag_placement_eligible", { p_owner_id: ownerId, p_route_path: path },
    );
    return rows[0] ?? { eligible: false, zone_id: null, ad_format: null };
  }

  reserveCredits(input: { ownerId: string; scopeKind: "user" | "workspace"; scopeId: string; unit: string; units: number; idempotencyKey: string }) {
    return this.rpc("reserve_usage_credits", {
      p_owner_id: input.ownerId, p_scope_kind: input.scopeKind, p_scope_id: input.scopeId,
      p_unit: input.unit, p_units: input.units, p_idempotency_key: input.idempotencyKey,
    });
  }

  grantCredits(input: { ownerId: string; scopeKind: "user" | "workspace"; scopeId: string; unit: string; units: number; idempotencyKey: string; sourceRef?: string }) {
    return this.rpc<Array<{ duplicate: boolean; available_units: number }>>("grant_usage_credits", {
      p_owner_id: input.ownerId, p_scope_kind: input.scopeKind, p_scope_id: input.scopeId,
      p_unit: input.unit, p_units: input.units, p_idempotency_key: input.idempotencyKey, p_source_ref: input.sourceRef ?? null,
    });
  }

  settleCredits(input: { ownerId: string; reservationId: string; actualUnits: number; settlementKey: string }) {
    return this.rpc("settle_usage_credits", {
      p_owner_id: input.ownerId, p_reservation_id: input.reservationId,
      p_actual_units: input.actualUnits, p_settlement_key: input.settlementKey,
    });
  }

  releaseCredits(input: { ownerId: string; reservationId: string; releaseKey: string }) {
    return this.rpc("release_usage_credits", {
      p_owner_id: input.ownerId, p_reservation_id: input.reservationId, p_release_key: input.releaseKey,
    });
  }

  reverseCredits(input: { ownerId: string; entryId: string; units: number; idempotencyKey: string; sourceRef?: string }) {
    return this.rpc("reverse_usage_credits", {
      p_owner_id: input.ownerId, p_entry_id: input.entryId, p_units: input.units,
      p_idempotency_key: input.idempotencyKey, p_source_ref: input.sourceRef ?? null,
    });
  }

  reconcileCredits(input: { ownerId: string; scopeKind: "user" | "workspace"; scopeId: string; unit: string }) {
    return this.rpc<Array<{ available_units: number; reserved_units: number; spent_units: number; repaired: boolean }>>("reconcile_usage_credit_account", {
      p_owner_id: input.ownerId, p_scope_kind: input.scopeKind, p_scope_id: input.scopeId, p_unit: input.unit,
    });
  }

  reserveUsage(input: { ownerId: string; scopeKind: "user" | "workspace"; scopeId: string; limitKey: string; units: number; idempotencyKey: string }) {
    return this.rpc<Array<{ reservation_id: string; duplicate: boolean; remaining_units: number; unit: string; window_start: string }>>("reserve_billing_usage", {
      p_owner_id: input.ownerId, p_scope_kind: input.scopeKind, p_scope_id: input.scopeId,
      p_limit_key: input.limitKey, p_units: input.units, p_idempotency_key: input.idempotencyKey,
    });
  }

  settleUsage(ownerId: string, reservationId: string, actualUnits: number) {
    return this.rpc<Array<{ duplicate: boolean; consumed_units: number; reserved_units: number }>>(
      "settle_billing_usage", { p_owner_id: ownerId, p_reservation_id: reservationId, p_actual_units: actualUnits },
    );
  }

  reconcileUsage(input: { ownerId: string; scopeKind: "user" | "workspace"; scopeId: string; limitKey: string; windowStart: string }) {
    return this.rpc("reconcile_billing_usage", {
      p_owner_id: input.ownerId, p_scope_kind: input.scopeKind, p_scope_id: input.scopeId,
      p_limit_key: input.limitKey, p_window_start: input.windowStart,
    });
  }
}
