import { randomUUID } from "node:crypto";
import type { AppConfig } from "../config.js";
import { BillingRepository, type BillingEnvironment, type PolarCustomerState } from "./repository.js";
import { PolarGateway } from "./polar.js";

type PolarEvent = { type: string; timestamp: string; data: Record<string, unknown> };

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function externalId(data: Record<string, unknown>) {
  const customer = record(data.customer);
  const value = data.external_id ?? data.external_customer_id ?? customer?.external_id;
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value.toLowerCase()
    : null;
}

export class PolarBillingService {
  constructor(
    private readonly config: AppConfig,
    private readonly repository: BillingRepository,
    private readonly polar: PolarGateway,
  ) {}

  async state(ownerId: string) {
    return this.repository.accountState(ownerId);
  }

  async checkout(ownerId: string, planId: string) {
    const productId = await this.repository.planProduct(planId, this.config.POLAR_ENVIRONMENT as BillingEnvironment);
    if (!productId || !this.config.PUBLIC_APP_URL) throw new Error("PLAN_UNAVAILABLE");
    const origin = new URL(this.config.PUBLIC_APP_URL).origin;
    return this.polar.createCheckout({
      productId,
      externalCustomerId: ownerId,
      successUrl: `${origin}/app/settings?checkout=complete&checkout_id={CHECKOUT_ID}`,
    });
  }

  async portal(ownerId: string) {
    if (!this.config.PUBLIC_APP_URL) throw new Error("PORTAL_UNAVAILABLE");
    return this.polar.createCustomerPortal(ownerId, `${new URL(this.config.PUBLIC_APP_URL).origin}/app/settings`);
  }

  async changePlan(ownerId: string, planId: string) {
    const [subscriptionId, productId, proration] = await Promise.all([
      this.repository.subscriptionId(ownerId),
      this.repository.planProduct(planId, this.config.POLAR_ENVIRONMENT as BillingEnvironment),
      this.repository.prorationBehavior(),
    ]);
    if (!subscriptionId || !productId || !proration) throw new Error("PLAN_CHANGE_UNAVAILABLE");
    return this.polar.changeSubscription(subscriptionId, productId, proration);
  }

  async cancelAtPeriodEnd(ownerId: string) {
    const subscriptionId = await this.repository.subscriptionId(ownerId);
    if (!subscriptionId) throw new Error("SUBSCRIPTION_UNAVAILABLE");
    return this.polar.cancelAtPeriodEnd(subscriptionId);
  }

  async refund(input: {
    orderId: string;
    amount: number;
    reason: "duplicate" | "fraudulent" | "customer_request" | "service_disruption" | "satisfaction_guarantee" | "other";
    idempotencyKey: string;
  }) {
    if (!this.config.POLAR_REFUNDS_ENABLED) throw new Error("REFUNDS_DISABLED");
    const rows = await this.repository.beginRefund(input);
    const request = rows[0];
    if (!request) throw new Error("REFUND_REQUEST_UNAVAILABLE");
    if (request.duplicate) return { duplicate: true, status: request.status };
    try {
      const refund = await this.polar.createRefund({ orderId: input.orderId, amount: input.amount, reason: input.reason });
      const status = refund.status === "succeeded" ? "succeeded" : refund.status === "failed" ? "failed" : "unknown";
      await this.repository.finishRefund(request.request_id, refund.id, status);
      return { duplicate: false, status };
    } catch (error) {
      await this.repository.finishRefund(request.request_id, null, "unknown").catch(() => {});
      throw error;
    }
  }

  async receiveWebhook(eventId: string, apiVersion: string, payload: PolarEvent) {
    const eventTime = new Date(payload.timestamp);
    if (!Number.isFinite(eventTime.getTime())) throw new Error("INVALID_EVENT_TIMESTAMP");
    const data = payload.data;
    const subscription = record(data.subscription);
    const refund = payload.type.startsWith("refund.") ? data : undefined;
    const order = payload.type.startsWith("order.") ? data : undefined;
    let ownerId = externalId(data);
    if (!ownerId && typeof subscription?.id === "string") ownerId = await this.repository.ownerForSubscription(subscription.id);

    let customerState: PolarCustomerState | null = null;
    if (ownerId && payload.type === "customer.state_changed") {
      customerState = data as PolarCustomerState;
    } else if (ownerId && payload.type.startsWith("subscription.")
      && !["subscription.past_due", "subscription.paused"].includes(payload.type)) {
      customerState = await this.polar.getCustomerState(ownerId) as PolarCustomerState;
    }

    const result = await this.repository.applyPolarEvent({
      eventId,
      eventType: payload.type,
      apiVersion,
      environment: this.config.POLAR_ENVIRONMENT as BillingEnvironment,
      externalCustomerId: ownerId,
      eventAt: eventTime.toISOString(),
      customerState,
      order,
      refund,
    });
    if (ownerId && order && payload.type === "order.paid") {
      await this.repository.grantPaidOrderCredits({
        eventId,
        environment: this.config.POLAR_ENVIRONMENT as BillingEnvironment,
        externalCustomerId: ownerId,
        order,
      });
    }
    return result[0] ?? { duplicate: false, outcome: "ignored" };
  }

  async reconcileCustomer(ownerId: string, options: { signal?: AbortSignal; idempotencyKey?: string } = {}) {
    options.signal?.throwIfAborted();
    const state = await this.polar.getCustomerState(ownerId) as PolarCustomerState;
    options.signal?.throwIfAborted();
    const eventAt = new Date().toISOString();
    const stateResult = await this.repository.applyPolarEvent({
      eventId: options.idempotencyKey
        ? `reconcile:${ownerId}:${options.idempotencyKey}`
        : `reconcile:${ownerId}:${randomUUID()}`,
      eventType: "customer.state_changed",
      apiVersion: "2026-10",
      environment: this.config.POLAR_ENVIRONMENT as BillingEnvironment,
      externalCustomerId: ownerId,
      eventAt,
      customerState: state,
    });
    let orders = 0;
    for await (const order of this.polar.listOrders(ownerId)) {
      options.signal?.throwIfAborted();
      orders += 1;
      await this.repository.applyPolarEvent({
        eventId: `reconcile:order:${order.id}:${order.modified_at}`,
        eventType: `order.${order.status}`,
        apiVersion: "2026-10",
        environment: this.config.POLAR_ENVIRONMENT as BillingEnvironment,
        externalCustomerId: ownerId,
        eventAt: order.modified_at ?? eventAt,
        order,
      });
      if (ownerId && order.status === "paid") {
        await this.repository.grantPaidOrderCredits({
          eventId: `reconcile:order:${order.id}:${order.modified_at}`,
          environment: this.config.POLAR_ENVIRONMENT as BillingEnvironment,
          externalCustomerId: ownerId,
          order,
        });
      }
    }
    let refunds = 0;
    for await (const refund of this.polar.listRefunds(ownerId)) {
      options.signal?.throwIfAborted();
      refunds += 1;
      await this.repository.applyPolarEvent({
        eventId: `reconcile:refund:${refund.id}:${refund.modified_at}`,
        eventType: "refund.updated",
        apiVersion: "2026-10",
        environment: this.config.POLAR_ENVIRONMENT as BillingEnvironment,
        externalCustomerId: ownerId,
        eventAt: refund.modified_at ?? eventAt,
        refund,
      });
    }
    return { ...stateResult[0], orders, refunds };
  }
}
