import { describe, expect, it } from "vitest";
import {
  billingCheckoutResponseSchema,
  billingPlansSchema,
  billingPortalResponseSchema,
  billingStateSchema,
} from "./billing-contract";

describe("billing API response contracts", () => {
  it("accepts the authenticated backend billing state and plans DTOs", () => {
    expect(billingStateSchema.safeParse({
      planId: "pro",
      status: "active",
      currentPeriodEnd: "2026-12-31T00:00:00Z",
      cancelAtPeriodEnd: false,
      byokEligible: true,
    }).success).toBe(true);
    expect(billingPlansSchema.safeParse({ plans: [{ planId: "pro" }] }).success).toBe(true);
  });

  it("validates checkout and portal responses returned by the billing service", () => {
    expect(billingCheckoutResponseSchema.safeParse({
      url: "https://checkout.polar.sh/session",
      checkoutId: "checkout-id",
    }).success).toBe(true);
    expect(billingCheckoutResponseSchema.safeParse({ url: "https://checkout.polar.sh/session" }).success).toBe(false);
    expect(billingPortalResponseSchema.safeParse({ url: "https://polar.sh/session" }).success).toBe(true);
  });
});
