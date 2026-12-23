import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const owner = "10000000-0000-4000-8000-000000000001";
const other = "20000000-0000-4000-8000-000000000002";
const productFree = "40000000-0000-4000-8000-000000000004";
const productPaid = "50000000-0000-4000-8000-000000000005";

describe("billing, entitlement, credit, and advertising migration", () => {
  const database = new PGlite();

  beforeAll(async () => {
    await database.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated, service_role;
      insert into auth.users (id) values ('${owner}'), ('${other}');
    `);
    const workspaceMigration = await readFile(new URL("../../../supabase/migrations/20261211170000_personal_workspaces_and_projects.sql", import.meta.url), "utf8");
    const billingMigration = await readFile(new URL("../../../supabase/migrations/20261216150000_billing_entitlements_credits_ads.sql", import.meta.url), "utf8");
    const polarCreditsMigration = await readFile(new URL("../../../supabase/migrations/20261222130000_polar_paid_order_credit_grants.sql", import.meta.url), "utf8");
    await database.exec(workspaceMigration);
    await database.exec(billingMigration);
    await database.exec(polarCreditsMigration);
    await database.exec(`
      insert into public.billing_plan_catalog (plan_id, version, enabled, is_paid, is_free, ads_eligible)
      values ('free-test', 1, true, false, true, true), ('paid-test', 1, true, true, false, false);
      insert into public.billing_plan_features (plan_id, feature_key, enabled)
      values ('paid-test', 'byok', true), ('free-test', 'byok', false);
      insert into public.billing_product_mappings (environment, polar_product_id, plan_id, enabled)
      values ('sandbox', '${productFree}', 'free-test', true), ('sandbox', '${productPaid}', 'paid-test', true);
      update public.billing_platform_settings set free_plan_id = 'free-test', polar_enabled = true, monetag_enabled = true where singleton_id = 1;
    `);
  });

  afterAll(async () => { await database.close(); });

  it("fails entitlements closed for missing rules and maps BYOK from data-driven rules", async () => {
    const free = await database.query<{ allowed: boolean; plan_id: string }>(
      "select allowed, plan_id from public.billing_entitlement($1, 'byok')", [owner],
    );
    expect(free.rows[0]).toEqual({ allowed: false, plan_id: "free-test" });
    await database.query(`
      insert into public.billing_account_state (owner_id, plan_id, status, polar_product_id, polar_subscription_id, current_period_end)
      values ($1, 'paid-test', 'active', $2, $3, now() + interval '1 month')
      on conflict (owner_id) do update set plan_id = excluded.plan_id, status = excluded.status,
        polar_product_id = excluded.polar_product_id, polar_subscription_id = excluded.polar_subscription_id,
        current_period_end = excluded.current_period_end
    `, [owner, productPaid, "60000000-0000-4000-8000-000000000006"]);
    const paid = await database.query<{ allowed: boolean; plan_id: string; is_paid: boolean }>(
      "select allowed, plan_id, is_paid from public.billing_entitlement($1, 'byok')", [owner],
    );
    expect(paid.rows[0]).toEqual({ allowed: true, plan_id: "paid-test", is_paid: true });
    const unknownFeature = await database.query<{ allowed: boolean }>(
      "select allowed from public.billing_entitlement($1, 'unconfigured')", [owner],
    );
    expect(unknownFeature.rows[0]?.allowed).toBe(false);
  });

  it("applies verified subscription state once, preserves scheduled cancellation, and fails closed on payment failure", async () => {
    const state = {
      external_id: owner,
      active_subscriptions: [{
        id: "60000000-0000-4000-8000-000000000006", product_id: productPaid, status: "active",
        current_period_start: "2026-12-01T00:00:00Z", current_period_end: "2027-01-01T00:00:00Z", cancel_at_period_end: true,
      }],
    };
    const params = ["evt-paid", "customer.state_changed", "2026-10", "sandbox", owner, "2026-12-16T00:00:00Z", JSON.stringify(state), null, null];
    const applied = await database.query("select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb)", params);
    const repeated = await database.query("select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb)", params);
    expect(applied.rows[0]).toMatchObject({ duplicate: false, outcome: "applied" });
    expect(repeated.rows[0]).toMatchObject({ duplicate: true, outcome: "duplicate" });
    const scheduled = await database.query<{ plan_id: string; cancel_at_period_end: boolean }>(
      "select plan_id, cancel_at_period_end from public.billing_account_state where owner_id = $1", [owner],
    );
    expect(scheduled.rows[0]).toEqual({ plan_id: "paid-test", cancel_at_period_end: true });
    await database.query(
      "select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,null,null,null)",
      ["evt-failure", "subscription.past_due", "2026-10", "sandbox", owner, "2026-12-17T00:00:00Z"],
    );
    const failed = await database.query<{ status: string; plan_id: string | null }>(
      "select status, plan_id from public.billing_account_state where owner_id = $1", [owner],
    );
    expect(failed.rows[0]).toEqual({ status: "past_due", plan_id: null });
    await database.query(
      "select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,$7::jsonb,null,null)",
      ["evt-revoked", "subscription.revoked", "2026-10", "sandbox", owner, "2026-12-18T00:00:00Z", JSON.stringify({ external_id: owner, active_subscriptions: [] })],
    );
    const canceled = await database.query<{ status: string; plan_id: string | null }>(
      "select status, plan_id from public.billing_account_state where owner_id = $1", [owner],
    );
    expect(canceled.rows[0]).toEqual({ status: "free", plan_id: "free-test" });
  });

  it("grants configured paid-order credits once across webhook retries and reconciliation", async () => {
    const orderId = "70000000-0000-4000-8000-000000000007";
    await database.query(`
      insert into public.billing_product_credit_grants (environment, polar_product_id, credit_unit, credit_units, enabled)
      values ('sandbox', $1, 'ai-request', 25, true)
    `, [productPaid]);
    const order = { id: orderId, product_id: productPaid, status: "paid" };
    await database.query(
      "select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,null,$7::jsonb,null)",
      ["evt-credit-paid", "order.paid", "2026-10", "sandbox", owner, "2026-12-18T00:00:00Z", JSON.stringify(order)],
    );

    const first = await database.query<{ outcome: string; grants_applied: number }>(
      "select * from public.grant_polar_paid_order_credits($1,'sandbox',$2,$3::jsonb)",
      ["evt-credit-paid", owner, JSON.stringify(order)],
    );
    const retry = await database.query<{ outcome: string; grants_applied: number }>(
      "select * from public.grant_polar_paid_order_credits($1,'sandbox',$2,$3::jsonb)",
      ["evt-credit-paid", owner, JSON.stringify(order)],
    );
    const account = await database.query<{ available_units: number }>(
      "select available_units from public.credit_accounts where owner_id = $1 and unit = 'ai-request'", [owner],
    );

    expect(first.rows[0]).toEqual({ outcome: "applied", grants_applied: 1 });
    expect(retry.rows[0]).toEqual({ outcome: "applied", grants_applied: 1 });
    expect(account.rows[0]?.available_units).toBe(25);
    expect((await database.query("select id from public.credit_ledger_entries where source_ref = $1", [orderId])).rows).toHaveLength(1);
  });

  it("reserves plan usage against a data-driven limit atomically and reconciles counters", async () => {
    await database.query(`
      insert into public.billing_plan_limits (plan_id, limit_key, scope_kind, unit, window_kind, limit_value)
      values ('free-test', 'ai:classify', 'user', 'request', 'daily', 2)
    `);
    const first = await database.query<{ reservation_id: string; remaining_units: number }>(
      "select * from public.reserve_billing_usage($1, 'user', $1, 'ai:classify', 1, 'usage-1')", [other],
    );
    const second = await database.query<{ reservation_id: string; remaining_units: number }>(
      "select * from public.reserve_billing_usage($1, 'user', $1, 'ai:classify', 1, 'usage-2')", [other],
    );
    expect(first.rows[0]?.remaining_units).toBe(1);
    expect(second.rows[0]?.remaining_units).toBe(0);
    await expect(database.query("select * from public.reserve_billing_usage($1, 'user', $1, 'ai:classify', 1, 'usage-3')", [other]))
      .rejects.toMatchObject({ code: "P0001" });
    const duplicate = await database.query(
      "select * from public.reserve_billing_usage($1, 'user', $1, 'ai:classify', 1, 'usage-1')", [other],
    );
    expect(duplicate.rows[0]).toMatchObject({ reservation_id: first.rows[0]?.reservation_id, duplicate: true });
    await database.query("select * from public.settle_billing_usage($1, $2, 1)", [other, first.rows[0]?.reservation_id]);
    await database.query("select * from public.settle_billing_usage($1, $2, 0)", [other, second.rows[0]?.reservation_id]);
    const windowStart = (await database.query<{ window_start: string }>(
      "select window_start from public.billing_usage_reservations where id = $1", [first.rows[0]?.reservation_id],
    )).rows[0]?.window_start;
    const reconciled = await database.query("select * from public.reconcile_billing_usage($1, 'user', $1, 'ai:classify', $2)", [other, windowStart]);
    expect(reconciled.rows[0]).toMatchObject({ consumed_units: 1, reserved_units: 0, repaired: false });
  });

  it("atomically prevents concurrent double spending and settles/releases idempotently", async () => {
    await database.query("select * from public.grant_usage_credits($1, 'user', $1, 'test-unit', 100, 'grant-test', 'test')", [other]);
    const reservations = await Promise.all(Array.from({ length: 8 }, (_, index) =>
      database.query<{ reservation_id: string }>("select * from public.reserve_usage_credits($1, 'user', $1, 'test-unit', 20, $2)", [other, `reserve-${index}`])
        .then((result) => ({ ok: true as const, index, row: result.rows[0] }))
        .catch((error: { code?: string }) => ({ ok: false as const, index, code: error.code })),
    ));
    const accepted = reservations.filter((result) => result.ok);
    const rejected = reservations.filter((result) => !result.ok);
    expect(accepted).toHaveLength(5);
    expect(rejected.every((result) => !result.ok && result.code === "P0001")).toBe(true);

    const reservationId = String(accepted[0]?.row?.reservation_id);
    const settled = await database.query("select * from public.settle_usage_credits($1, $2, 12, 'settle-test')", [other, reservationId]);
    const duplicateSettle = await database.query("select * from public.settle_usage_credits($1, $2, 12, 'settle-test')", [other, reservationId]);
    expect(settled.rows[0]).toMatchObject({ duplicate: false, available_units: 8, spent_units: 12 });
    expect(duplicateSettle.rows[0]).toMatchObject({ duplicate: true, available_units: 8, spent_units: 12 });

    const releasedId = String(accepted[1]?.row?.reservation_id);
    await database.query("select * from public.release_usage_credits($1, $2, 'release-test')", [other, releasedId]);
    const account = await database.query<{ available_units: number; reserved_units: number; spent_units: number }>(
      "select available_units, reserved_units, spent_units from public.credit_accounts where owner_id = $1", [other],
    );
    expect(account.rows[0]).toEqual({ available_units: 28, reserved_units: 60, spent_units: 12 });
    const reconciled = await database.query("select * from public.reconcile_usage_credit_account($1, 'user', $1, 'test-unit')", [other]);
    expect(reconciled.rows[0]).toMatchObject({ available_units: 28, reserved_units: 60, spent_units: 12, repaired: false });
  });

  it("reverses consumed credits once and prevents foreign-owner access", async () => {
    const settlement = await database.query<{ id: string }>(
      "select id from public.credit_ledger_entries where owner_id = $1 and idempotency_key = 'settlement:settle-test'", [other],
    );
    const first = await database.query("select * from public.reverse_usage_credits($1, $2, 5, 'refund-test', 'refund:1')", [other, settlement.rows[0]?.id]);
    const duplicate = await database.query("select * from public.reverse_usage_credits($1, $2, 5, 'refund-test', 'refund:1')", [other, settlement.rows[0]?.id]);
    expect(first.rows[0]).toMatchObject({ duplicate: false, available_units: 33 });
    expect(duplicate.rows[0]).toMatchObject({ duplicate: true, available_units: 33 });
    await expect(database.query("select * from public.reverse_usage_credits($1, $2, 1, 'foreign-reversal')", [owner, settlement.rows[0]?.id]))
      .rejects.toMatchObject({ code: "42501" });
    await expect(database.query("update public.credit_ledger_entries set source_ref = 'edited' where id = $1", [settlement.rows[0]?.id]))
      .rejects.toMatchObject({ code: "55000" });
  });

  it("reserves refund amounts idempotently and synchronizes the final provider refund status", async () => {
    const orderId = "70000000-0000-4000-8000-000000000007";
    const refundId = "80000000-0000-4000-8000-000000000008";
    await database.query(
      "select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,null,$7::jsonb,null)",
      ["evt-order", "order.paid", "2026-10", "sandbox", owner, "2026-12-18T00:00:00Z", JSON.stringify({
        id: orderId, status: "paid", total_amount: 10_000, tax_amount: 1_000, currency: "usd", modified_at: "2026-12-18T00:00:00Z",
      })],
    );
    const params = [orderId, 9_000, "customer_request", "refund-idempotency"];
    const started = await database.query<{ request_id: string; duplicate: boolean; status: string; currency: string }>("select * from public.begin_polar_refund($1,$2,$3,$4)", params);
    const repeated = await database.query<{ request_id: string; duplicate: boolean; status: string; currency: string }>("select * from public.begin_polar_refund($1,$2,$3,$4)", params);
    expect(started.rows[0]).toMatchObject({ duplicate: false, status: "prepared", currency: "usd" });
    expect(repeated.rows[0]).toMatchObject({ duplicate: true, request_id: started.rows[0]?.request_id });
    await expect(database.query("select * from public.begin_polar_refund($1,1,'other','second-refund')", [orderId]))
      .rejects.toMatchObject({ code: "P0001" });
    await database.query("select public.finish_polar_refund($1,$2,'unknown')", [started.rows[0]?.request_id, refundId]);
    await database.query(
      "select * from public.apply_polar_billing_event($1,$2,$3,$4,$5,$6,null,null,$7::jsonb)",
      ["evt-refund", "refund.updated", "2026-10", "sandbox", owner, "2026-12-19T00:00:00Z", JSON.stringify({
        id: refundId, order_id: orderId, status: "succeeded", amount: 9_000, tax_amount: 1_000,
        currency: "usd", modified_at: "2026-12-19T00:00:00Z",
      })],
    );
    const result = await database.query<{ status: string }>("select status from public.polar_refund_requests where id = $1", [started.rows[0]?.request_id]);
    expect(result.rows[0]?.status).toBe("succeeded");
  });

  it("requires Free ad eligibility, recorded consent, an enabled public placement, and excludes paid/private routes", async () => {
    await database.query("select public.ensure_billing_account($1)", [other]);
    await database.query("insert into public.monetag_placements (placement_key, route_path, ad_format, zone_id, enabled) values ('home-test', '/', 'native', 'zone-test', true)");
    const noConsent = await database.query("select * from public.monetag_placement_eligible($1, '/')", [other]);
    expect(noConsent.rows[0]).toMatchObject({ eligible: false, zone_id: null });
    await database.query("select public.record_monetag_consent($1, true, 'policy-v1')", [other]);
    const free = await database.query("select * from public.monetag_placement_eligible($1, '/')", [other]);
    expect(free.rows[0]).toMatchObject({ eligible: true, zone_id: "zone-test", ad_format: "native" });
    const privateRoute = await database.query("select * from public.monetag_placement_eligible($1, '/app/documents/private')", [other]);
    expect(privateRoute.rows).toEqual([]);
    await database.query(`
      insert into public.billing_account_state (owner_id, plan_id, status, polar_product_id, polar_subscription_id, current_period_end)
      values ($1, 'paid-test', 'active', $2, $3, now() + interval '1 month')
      on conflict (owner_id) do update set plan_id = excluded.plan_id, status = excluded.status,
        polar_product_id = excluded.polar_product_id, polar_subscription_id = excluded.polar_subscription_id,
        current_period_end = excluded.current_period_end
    `, [other, productPaid, "60000000-0000-4000-8000-000000000006"]);
    const paid = await database.query("select * from public.monetag_placement_eligible($1, '/')", [other]);
    expect(paid.rows[0]).toMatchObject({ eligible: false, zone_id: null });
  });

  it("does not expose financial or plan tables to authenticated client roles", async () => {
    await database.exec("set role authenticated");
    await database.query("select set_config('request.jwt.claim.sub', $1, false)", [owner]);
    await expect(database.query("select * from public.credit_ledger_entries")).rejects.toMatchObject({ code: "42501" });
    await expect(database.query("select * from public.billing_plan_catalog")).rejects.toMatchObject({ code: "42501" });
    await database.exec("reset role");
    await database.query("select set_config('request.jwt.claim.sub', '', false)");
  });
});
