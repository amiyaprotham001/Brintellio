import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/config.js";
import { BillingRepository } from "../../src/billing/repository.js";

const config = loadConfig({
  SUPABASE_URL: "https://project-ref.supabase.co",
  SUPABASE_ANON_KEY: "public-test-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-service-role-key",
});

describe("billing repository plan configuration", () => {
  it("offers only paid plans with exactly one enabled product mapping", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/billing_plan_catalog")) {
        return Response.json([{ plan_id: "pro" }, { plan_id: "ambiguous" }, { plan_id: "unmapped" }]);
      }
      if (url.pathname.endsWith("/billing_product_mappings")) {
        return Response.json([{ plan_id: "pro" }, { plan_id: "ambiguous" }, { plan_id: "ambiguous" }]);
      }
      return Response.json([{ polar_enabled: true }]);
    });

    await expect(new BillingRepository(config, fetcher).availablePaidPlans("sandbox")).resolves.toEqual(["pro"]);
  });

  it("returns no checkout offers while Polar is disabled", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json([{ polar_enabled: false }]));
    await expect(new BillingRepository(config, fetcher).availablePaidPlans("sandbox")).resolves.toEqual([]);
  });
});
