import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import type { BillingRepository } from "../../src/billing/repository.js";
import { PolarGateway } from "../../src/billing/polar.js";

const ownerId = "10000000-0000-4000-8000-000000000001";

function config(enabled = true) {
  return loadConfig({
    NODE_ENV: "test",
    POLAR_BILLING_ENABLED: String(enabled),
    POLAR_ENVIRONMENT: "sandbox",
    POLAR_ACCESS_TOKEN: "polar_oat_test_token_long",
    POLAR_WEBHOOK_SECRET: `whsec_${Buffer.alloc(32, 7).toString("base64")}`,
    PUBLIC_APP_URL: "https://brintellio.example",
    SUPABASE_URL: "https://project-ref.supabase.co",
    SUPABASE_ANON_KEY: "public-test-anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
  });
}

function setup(options: { actualPolar?: boolean; event?: unknown; duplicate?: boolean } = {}) {
  const repository = {
    applyPolarEvent: vi.fn(async () => [{ duplicate: options.duplicate ?? false, outcome: options.duplicate ? "duplicate" : "applied" }]),
    availablePaidPlans: vi.fn(async () => ["pro"]),
    planProduct: vi.fn(async () => "40000000-0000-4000-8000-000000000004"),
  } as unknown as BillingRepository;
  const event = options.event ?? {
    type: "customer.state_changed",
    timestamp: new Date().toISOString(),
    data: { external_id: ownerId, active_subscriptions: [] },
  };
  const polar = options.actualPolar
    ? new PolarGateway(config())
    : {
      verifyWebhook: vi.fn(async () => event),
      createCheckout: vi.fn(async () => ({ id: "checkout-id", url: "https://checkout.polar.sh/session" })),
      createCustomerPortal: vi.fn(async () => ({ customer_portal_url: "https://polar.sh/session" })),
    } as unknown as PolarGateway;
  const app = createApp({
    config: config(),
    billingRepository: repository,
    polarGateway: polar,
    verifyAccessToken: async (token) => token === "valid"
      ? { authenticated: true, actorId: ownerId }
      : { authenticated: false, unavailable: false },
  });
  return { app, repository, polar };
}

function webhookHeaders(signature = "v1,invalid") {
  return {
    "content-type": "application/json",
    "webhook-id": "evt-test",
    "webhook-timestamp": String(Math.floor(Date.now() / 1_000)),
    "webhook-signature": signature,
    "webhook-api-version": "2026-10",
  };
}

describe("Polar webhook route", () => {
  it("rejects invalid signatures and never calls billing synchronization", async () => {
    const { app, repository, polar } = setup({ actualPolar: true });
    try {
      const response = await app.request("/api/v1/billing/webhooks/polar", {
        method: "POST", headers: webhookHeaders(), body: "{}",
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: { code: "INVALID_WEBHOOK_SIGNATURE" } });
      expect(repository.applyPolarEvent).not.toHaveBeenCalled();
    } finally { await (polar as PolarGateway).close(); }
  });

  it("records duplicate verified events idempotently without granting from the browser", async () => {
    const { app, repository, polar } = setup({ duplicate: true });
    const response = await app.request("/api/v1/billing/webhooks/polar", {
      method: "POST", headers: webhookHeaders("v1,valid-signature"), body: "signed-body",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ received: true, duplicate: true, outcome: "duplicate" });
    expect(repository.applyPolarEvent).toHaveBeenCalledWith(expect.objectContaining({
      eventId: "evt-test", eventType: "customer.state_changed", externalCustomerId: ownerId,
    }));
    expect((polar as unknown as { verifyWebhook: ReturnType<typeof vi.fn> }).verifyWebhook).toHaveBeenCalledOnce();
  });

  it("requires all Standard Webhooks headers before signature processing", async () => {
    const { app, polar } = setup();
    const response = await app.request("/api/v1/billing/webhooks/polar", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    expect(response.status).toBe(400);
    expect((polar as unknown as { verifyWebhook: ReturnType<typeof vi.fn> }).verifyWebhook).not.toHaveBeenCalled();
  });

  it("keeps billing webhooks unavailable until explicitly enabled", async () => {
    const { app } = setup();
    const disabledApp = createApp({ config: config(false) });
    const response = await disabledApp.request("/api/v1/billing/webhooks/polar", { method: "POST", body: "{}" });
    expect(response.status).toBe(503);
    expect(app).toBeDefined();
  });
});

describe("Polar billing plans route", () => {
  it("lists only server-configured plans behind authentication", async () => {
    const { app, repository } = setup();
    const unauthorized = await app.request("/api/v1/billing/plans");
    expect(unauthorized.status).toBe(401);

    const response = await app.request("/api/v1/billing/plans", { headers: { authorization: "Bearer valid" } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ plans: [{ planId: "pro" }] });
    expect(repository.availablePaidPlans).toHaveBeenCalledWith("sandbox");
  });

  it("returns the checkout response DTO for an authenticated sandbox-configured request", async () => {
    const { app, repository, polar } = setup();
    const response = await app.request("/api/v1/billing/checkout", {
      method: "POST",
      headers: { authorization: "Bearer valid", "content-type": "application/json" },
      body: JSON.stringify({ planId: "pro" }),
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ url: "https://checkout.polar.sh/session", checkoutId: "checkout-id" });
    expect(repository.planProduct).toHaveBeenCalledWith("pro", "sandbox");
    expect((polar as unknown as { createCheckout: ReturnType<typeof vi.fn> }).createCheckout).toHaveBeenCalledWith({
      productId: "40000000-0000-4000-8000-000000000004",
      externalCustomerId: ownerId,
      successUrl: "https://brintellio.example/app/settings?checkout=complete&checkout_id={CHECKOUT_ID}",
    });
  });
});
