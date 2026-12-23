import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/config.js";
import { isInvalidPolarSignature, PolarGateway } from "../../src/billing/polar.js";
import { PolarBillingService } from "../../src/billing/service.js";
import type { BillingRepository } from "../../src/billing/repository.js";

const ownerId = "10000000-0000-4000-8000-000000000001";
const config = () => loadConfig({
  POLAR_BILLING_ENABLED: "true",
  POLAR_ENVIRONMENT: "sandbox",
  POLAR_ACCESS_TOKEN: "polar_oat_test_token_long",
  POLAR_WEBHOOK_SECRET: `whsec_${Buffer.alloc(32, 7).toString("base64")}`,
  PUBLIC_APP_URL: "https://brintellio.example",
  POLAR_REFUNDS_ENABLED: "true",
  BILLING_ADMIN_API_KEY: "test-admin-key-that-is-at-least-32-bytes-long",
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_ANON_KEY: "public-test-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
});

function setup() {
  const repository = {
    planProduct: vi.fn(async () => "40000000-0000-4000-8000-000000000004"),
    prorationBehavior: vi.fn(async () => "next_period" as const),
    subscriptionId: vi.fn(async () => "50000000-0000-4000-8000-000000000005"),
    accountState: vi.fn(async () => null),
    entitlement: vi.fn(async () => ({ allowed: false, plan_id: null, plan_version: null, is_paid: null })),
    ownerForSubscription: vi.fn(async () => ownerId),
    applyPolarEvent: vi.fn(async () => [{ duplicate: false, outcome: "applied" }]),
    grantPaidOrderCredits: vi.fn(async () => [{ outcome: "applied", grants_applied: 1 }]),
    beginRefund: vi.fn(async () => [{ request_id: "60000000-0000-4000-8000-000000000006", duplicate: false, status: "prepared", currency: "usd" }]),
    finishRefund: vi.fn(async () => "succeeded"),
  } as unknown as BillingRepository;
  const polar = {
    createCheckout: vi.fn(async () => ({ id: "checkout-id", url: "https://checkout.polar.sh/test" })),
    createCustomerPortal: vi.fn(async () => ({ customer_portal_url: "https://polar.sh/test/portal" })),
    getCustomerState: vi.fn(async () => ({ external_id: ownerId, active_subscriptions: [] })),
    listOrders: vi.fn(async function* () {}),
    listRefunds: vi.fn(async function* () {}),
    changeSubscription: vi.fn(async () => ({})),
    cancelAtPeriodEnd: vi.fn(async () => ({})),
    createRefund: vi.fn(async () => ({ id: "70000000-0000-4000-8000-000000000007", status: "succeeded" })),
  } as unknown as PolarGateway;
  const service = new PolarBillingService(config(), repository, polar);
  return { repository, polar, service };
}

describe("Polar billing service", () => {
  it("creates a server-mapped checkout without granting from the success URL", async () => {
    const { service, repository, polar } = setup();
    await service.checkout(ownerId, "owner-approved-plan");
    expect(repository.planProduct).toHaveBeenCalledWith("owner-approved-plan", "sandbox");
    expect(polar.createCheckout).toHaveBeenCalledWith({
      productId: "40000000-0000-4000-8000-000000000004",
      externalCustomerId: ownerId,
      successUrl: "https://brintellio.example/app/settings?checkout=complete&checkout_id={CHECKOUT_ID}",
    });
    expect(repository.applyPolarEvent).not.toHaveBeenCalled();
  });

  it("creates a customer portal session scoped to the authenticated external customer", async () => {
    const { service, polar } = setup();
    await service.portal(ownerId);
    expect(polar.createCustomerPortal).toHaveBeenCalledWith(ownerId, "https://brintellio.example/app/settings");
  });

  it("requires approved product mapping and proration policy for upgrades and downgrades", async () => {
    const { service, repository, polar } = setup();
    vi.mocked(repository.planProduct)
      .mockResolvedValueOnce("40000000-0000-4000-8000-000000000004")
      .mockResolvedValueOnce("90000000-0000-4000-8000-000000000009");
    await service.changePlan(ownerId, "approved-plan");
    await service.changePlan(ownerId, "second-approved-plan");
    expect(polar.changeSubscription).toHaveBeenNthCalledWith(1,
      "50000000-0000-4000-8000-000000000005", "40000000-0000-4000-8000-000000000004", "next_period",
    );
    expect(polar.changeSubscription).toHaveBeenNthCalledWith(2,
      "50000000-0000-4000-8000-000000000005", "90000000-0000-4000-8000-000000000009", "next_period",
    );
    vi.mocked(repository.prorationBehavior).mockResolvedValueOnce(null);
    await expect(service.changePlan(ownerId, "approved-plan")).rejects.toThrow("PLAN_CHANGE_UNAVAILABLE");
  });

  it("schedules cancellation and waits for provider state synchronization", async () => {
    const { service, repository, polar } = setup();
    await service.cancelAtPeriodEnd(ownerId);
    expect(polar.cancelAtPeriodEnd).toHaveBeenCalledWith("50000000-0000-4000-8000-000000000005");
    expect(repository.applyPolarEvent).not.toHaveBeenCalled();
  });

  it("does not retry an ambiguous refund request and synchronizes provider completion", async () => {
    const { service, repository, polar } = setup();
    const input = { orderId: "80000000-0000-4000-8000-000000000008", amount: 500, reason: "customer_request" as const, idempotencyKey: "refund-request-1" };
    const first = await service.refund(input);
    expect(first).toEqual({ duplicate: false, status: "succeeded" });
    expect(repository.beginRefund).toHaveBeenCalledWith(input);
    expect(repository.finishRefund).toHaveBeenCalledWith(
      "60000000-0000-4000-8000-000000000006", "70000000-0000-4000-8000-000000000007", "succeeded",
    );
    vi.mocked(repository.beginRefund).mockResolvedValueOnce([{
      request_id: "60000000-0000-4000-8000-000000000006", duplicate: true, status: "unknown", currency: "usd",
    }]);
    await expect(service.refund(input)).resolves.toEqual({ duplicate: true, status: "unknown" });
    expect(polar.createRefund).toHaveBeenCalledTimes(1);
  });

  it("synchronizes failed-payment events, scheduled cancellation state, and duplicate IDs", async () => {
    const { service, repository } = setup();
    const pastDue = await service.receiveWebhook("evt-past-due", "2026-10", {
      type: "subscription.past_due", timestamp: "2026-12-16T07:00:00Z", data: { external_id: ownerId },
    });
    expect(pastDue.outcome).toBe("applied");
    expect(repository.applyPolarEvent).toHaveBeenCalledWith(expect.objectContaining({
      eventId: "evt-past-due", externalCustomerId: ownerId, customerState: null,
    }));

    const { service: duplicateService, repository: duplicateRepository } = setup();
    vi.mocked(duplicateRepository.applyPolarEvent).mockResolvedValueOnce([{ duplicate: true, outcome: "duplicate" }]);
    const duplicate = await duplicateService.receiveWebhook("evt-past-due", "2026-10", {
      type: "subscription.past_due", timestamp: "2026-12-16T07:00:00Z", data: { external_id: ownerId },
    });
    expect(duplicate).toEqual({ duplicate: true, outcome: "duplicate" });
  });

  it("grants paid-order credits through the idempotent configured ledger mapping", async () => {
    const { service, repository } = setup();
    const order = { id: "80000000-0000-4000-8000-000000000008", status: "paid", product_id: "40000000-0000-4000-8000-000000000004" };
    await service.receiveWebhook("evt-paid-order", "2026-10", {
      type: "order.paid", timestamp: "2026-12-16T07:00:00Z", data: { ...order, customer: { external_id: ownerId } },
    });
    expect(repository.grantPaidOrderCredits).toHaveBeenCalledWith({
      eventId: "evt-paid-order", environment: "sandbox", externalCustomerId: ownerId, order: expect.objectContaining(order),
    });
  });

  it("reconciles current subscriptions, orders, and refunds through bounded provider pagination", async () => {
    const { service, repository, polar } = setup();
    vi.mocked(polar.listOrders).mockImplementationOnce(async function* () {
      yield { id: "order-1", status: "paid", modified_at: "2026-12-15T00:00:00Z" } as never;
    });
    vi.mocked(polar.listRefunds).mockImplementationOnce(async function* () {
      yield { id: "refund-1", order_id: "order-1", status: "succeeded", modified_at: "2026-12-16T00:00:00Z" } as never;
    });
    const result = await service.reconcileCustomer(ownerId, { idempotencyKey: "job-123" });
    expect(result).toMatchObject({ outcome: "applied", orders: 1, refunds: 1 });
    expect(repository.applyPolarEvent).toHaveBeenCalledTimes(3);
    expect(repository.applyPolarEvent).toHaveBeenNthCalledWith(1, expect.objectContaining({
      eventId: `reconcile:${ownerId}:job-123`, externalCustomerId: ownerId,
    }));
    expect(repository.applyPolarEvent).toHaveBeenNthCalledWith(2, expect.objectContaining({
      eventId: "reconcile:order:order-1:2026-12-15T00:00:00Z", externalCustomerId: ownerId, order: expect.any(Object),
    }));
    expect(repository.applyPolarEvent).toHaveBeenNthCalledWith(3, expect.objectContaining({
      eventId: "reconcile:refund:refund-1:2026-12-16T00:00:00Z", externalCustomerId: ownerId, refund: expect.any(Object),
    }));
    expect(repository.grantPaidOrderCredits).toHaveBeenCalledWith(expect.objectContaining({
      eventId: "reconcile:order:order-1:2026-12-15T00:00:00Z", environment: "sandbox", externalCustomerId: ownerId,
    }));
  });

  it("stops reconciliation before applying more provider pages after cancellation", async () => {
    const { service, repository, polar } = setup();
    const controller = new AbortController();
    vi.mocked(polar.listOrders).mockImplementationOnce(async function* () {
      controller.abort(new Error("cancelled"));
      yield { id: "order-after-cancel", status: "paid", modified_at: "2026-12-15T00:00:00Z" } as never;
    });

    await expect(service.reconcileCustomer(ownerId, { signal: controller.signal, idempotencyKey: "job-456" })).rejects.toThrow("cancelled");
    expect(repository.applyPolarEvent).toHaveBeenCalledTimes(1);
    expect(repository.applyPolarEvent).not.toHaveBeenCalledWith(expect.objectContaining({ order: expect.any(Object) }));
  });

  it("rejects an invalid webhook signature using the official Polar validator", async () => {
    const gateway = new PolarGateway(config());
    try {
      await expect(gateway.verifyWebhook("{}", {
        "webhook-id": "evt-invalid",
        "webhook-timestamp": String(Math.floor(Date.now() / 1000)),
        "webhook-signature": "v1,invalid-signature",
        "webhook-api-version": "2026-10",
      })).rejects.toSatisfy(isInvalidPolarSignature);
    } finally { await gateway.close(); }
  });

  it("accepts a correctly signed event over the exact raw request body", async () => {
    const gateway = new PolarGateway(config());
    const body = JSON.stringify({
      type: "customer.state_changed",
      timestamp: new Date().toISOString(),
      data: { external_id: ownerId, active_subscriptions: [], granted_benefits: [], meters: [] },
    });
    const id = "evt-valid-signature";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", Buffer.alloc(32, 7)).update(`${id}.${timestamp}.${body}`).digest("base64");
    try {
      const event = await gateway.verifyWebhook(body, {
        "webhook-id": id,
        "webhook-timestamp": timestamp,
        "webhook-signature": `v1,${signature}`,
        "webhook-api-version": "2026-10",
      });
      expect(event.type).toBe("customer.state_changed");
    } finally { await gateway.close(); }
  });
});
