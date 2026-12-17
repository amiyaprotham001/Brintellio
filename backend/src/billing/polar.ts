import { createPolar, webhooks } from "@polar-sh/sdk/2026-10";
import type { AppConfig } from "../config.js";

export class PolarGateway {
  readonly client;

  constructor(private readonly config: AppConfig) {
    if (!config.POLAR_ACCESS_TOKEN || !config.POLAR_BILLING_ENABLED) throw new Error("Polar billing is disabled");
    this.client = createPolar({
      accessToken: config.POLAR_ACCESS_TOKEN,
      environment: config.POLAR_ENVIRONMENT,
      timeout: 15,
    });
  }

  verifyWebhook(rawBody: string, headers: Record<string, string>) {
    if (!this.config.POLAR_WEBHOOK_SECRET) throw new Error("Polar webhook verification is not configured");
    return webhooks.validateEvent(rawBody, headers, this.config.POLAR_WEBHOOK_SECRET);
  }

  createCheckout(input: { productId: string; externalCustomerId: string; successUrl: string }) {
    return this.client.checkouts.create({
      products: [input.productId],
      external_customer_id: input.externalCustomerId,
      success_url: input.successUrl,
    });
  }

  createCustomerPortal(externalCustomerId: string, returnUrl: string) {
    return this.client.customerSessions.create({ external_customer_id: externalCustomerId, return_url: returnUrl });
  }

  getCustomerState(externalCustomerId: string) {
    return this.client.customers.getStateExternal(externalCustomerId);
  }

  changeSubscription(subscriptionId: string, productId: string, prorationBehavior: "invoice" | "prorate" | "next_period") {
    return this.client.subscriptions.update(subscriptionId, {
      product_id: productId,
      proration_behavior: prorationBehavior,
    });
  }

  cancelAtPeriodEnd(subscriptionId: string) {
    return this.client.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
  }

  createRefund(input: {
    orderId: string; amount: number;
    reason: "duplicate" | "fraudulent" | "customer_request" | "service_disruption" | "satisfaction_guarantee" | "other";
    comment?: string;
  }) {
    return this.client.refunds.create({ ...input, order_id: input.orderId, revoke_benefits: false });
  }

  async *listOrders(externalCustomerId: string) {
    let count = 0;
    for await (const order of this.client.orders.iterList({ external_customer_id: externalCustomerId, limit: 100 })) {
      if (++count > 2_000) throw new Error("POLAR_RECONCILIATION_PAGE_LIMIT");
      yield order;
    }
  }

  async *listRefunds(externalCustomerId: string) {
    let count = 0;
    for await (const refund of this.client.refunds.iterList({ external_customer_id: externalCustomerId, limit: 100 })) {
      if (++count > 2_000) throw new Error("POLAR_RECONCILIATION_PAGE_LIMIT");
      yield refund;
    }
  }

  async close() { await this.client.close(); }
}

export function isInvalidPolarSignature(error: unknown) {
  return error instanceof webhooks.PolarWebhookVerificationError;
}

export function isInvalidPolarEvent(error: unknown) {
  return error instanceof webhooks.PolarWebhookError;
}

export function isUnknownPolarEvent(error: unknown) {
  return error instanceof webhooks.PolarWebhookUnknownTypeError;
}
