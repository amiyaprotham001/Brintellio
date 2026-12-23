import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const actorA = "10000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";
const requestId = "30000000-0000-4000-8000-000000000003";

describe("AI gateway entitlement and budget migration", () => {
  const database = new PGlite();
  let workspaceA = "";

  beforeAll(async () => {
    await database.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid
        language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users (id) values ('${actorA}'), ('${actorB}');
    `);
    const workspaceMigration = await readFile(new URL("../../../supabase/migrations/20261211170000_personal_workspaces_and_projects.sql", import.meta.url), "utf8");
    const aiMigration = await readFile(new URL("../../../supabase/migrations/20261215180000_ai_gateway_and_usage.sql", import.meta.url), "utf8");
    const recoveryMigration = await readFile(new URL("../../../supabase/migrations/20261216170000_ai_request_result_recovery.sql", import.meta.url), "utf8");
    await database.exec(workspaceMigration);
    await database.exec(aiMigration);
    await database.exec(recoveryMigration);
    const rows = await database.query<{ id: string }>("select id from public.personal_workspaces where owner_id = $1", [actorA]);
    workspaceA = rows.rows[0]?.id ?? "";
  });

  afterAll(async () => { await database.close(); });

  async function asActor<T>(actorId: string, work: () => Promise<T>): Promise<T> {
    await database.exec("set role authenticated");
    await database.query("select set_config('request.jwt.claim.sub', $1, false)", [actorId]);
    try { return await work(); }
    finally {
      await database.exec("reset role");
      await database.query("select set_config('request.jwt.claim.sub', '', false)");
    }
  }

  async function asService<T>(work: () => Promise<T>): Promise<T> {
    await database.exec("set role service_role");
    try { return await work(); }
    finally { await database.exec("reset role"); }
  }

  it("defaults to Free and prevents users from self-assigning Pro", async () => {
    await expect(asActor(actorA, async () => {
      const plan = await database.query<{ get_ai_plan: string }>("select public.get_ai_plan() as get_ai_plan");
      expect(plan.rows[0]?.get_ai_plan).toBe("free");
      return database.query("insert into public.ai_user_entitlements (owner_id, plan) values ($1, 'pro')", [actorA]);
    })).rejects.toMatchObject({ code: "42501" });
  });

  it("atomically reserves user and workspace budget and deduplicates a repeated request", async () => {
    const period = await database.query<{ month: string }>("select date_trunc('month', now())::date::text as month");
    const month = period.rows[0]?.month;
    await database.query(`
      insert into public.ai_usage_budgets (owner_id, scope_type, scope_id, period_start, limit_micros_usd)
      values ($1, 'user', $1, $3::date, 1_000), ($1, 'workspace', $2, $3::date, 500)
    `, [actorA, workspaceA, month]);

    const first = await asService(() => database.query<{ reservation_id: string; duplicate: boolean }>(
      "select * from public.reserve_ai_usage($1, $2, $3, 400, 'platform')", [actorA, requestId, workspaceA],
    ));
    const repeated = await asService(() => database.query<{ reservation_id: string; duplicate: boolean }>(
      "select * from public.reserve_ai_usage($1, $2, $3, 400, 'platform')", [actorA, requestId, workspaceA],
    ));
    expect(first.rows[0]?.duplicate).toBe(false);
    expect(repeated.rows[0]).toEqual({ reservation_id: first.rows[0]?.reservation_id, duplicate: true });

    await asService(() => database.query("select public.settle_ai_usage($1, $2, 275, 'usage_estimate', 'settled')", [actorA, first.rows[0]?.reservation_id]));
    const budgets = await database.query<{ scope_type: string; reserved_micros_usd: number; spent_micros_usd: number }>(
      "select scope_type, reserved_micros_usd, spent_micros_usd from public.ai_usage_budgets where owner_id = $1 order by scope_type", [actorA],
    );
    expect(budgets.rows).toEqual([
      { scope_type: "user", reserved_micros_usd: 0, spent_micros_usd: 275 },
      { scope_type: "workspace", reserved_micros_usd: 0, spent_micros_usd: 275 },
    ]);
  });

  it("rejects over-budget, foreign-workspace and cross-owner settlement attempts", async () => {
    await expect(asService(() => database.query(
      "select * from public.reserve_ai_usage($1, $2, $3, 600, 'platform')",
      [actorA, "30000000-0000-4000-8000-000000000004", workspaceA],
    ))).rejects.toMatchObject({ code: "P0001" });
    await expect(asService(() => database.query(
      "select * from public.reserve_ai_usage($1, $2, $3, 1, 'platform')",
      [actorB, "30000000-0000-4000-8000-000000000005", workspaceA],
    ))).rejects.toMatchObject({ code: "42501" });
    await expect(asService(() => database.query(
      "select public.settle_ai_usage($1, $2, 0, 'none', 'released')",
      [actorB, "40000000-0000-4000-8000-000000000004"],
    ))).rejects.toMatchObject({ code: "42501" });
    await expect(asActor(actorA, () => database.query(
      "select * from public.reserve_ai_usage($1, $2, $3, 1, 'platform')",
      [actorA, "30000000-0000-4000-8000-000000000006", workspaceA],
    ))).rejects.toMatchObject({ code: "42501" });
  });

  it("keeps ambiguous reservations held until explicit reconciliation", async () => {
    const row = await database.query<{ period: string }>("select date_trunc('month', now())::date::text as period");
    await database.query("insert into public.ai_usage_budgets (owner_id, scope_type, scope_id, period_start, limit_micros_usd) values ($1, 'user', $1, $2::date, 1_000)", [actorB, row.rows[0]?.period]);
    const reservation = await asService(() => database.query<{ reservation_id: string }>(
      "select reservation_id from public.reserve_ai_usage($1, $2, null, 200, 'platform')", [actorB, "50000000-0000-4000-8000-000000000005"],
    ));
    await asService(() => database.query("select public.settle_ai_usage($1, $2, null, 'none', 'ambiguous')", [actorB, reservation.rows[0]?.reservation_id]));
    const held = await database.query<{ status: string; reserved_micros_usd: number }>(`
      select reservation.status, budget.reserved_micros_usd
      from public.ai_usage_reservations reservation
      join public.ai_usage_budgets budget on budget.owner_id = reservation.owner_id and budget.scope_type = 'user'
      where reservation.id = $1
    `, [reservation.rows[0]?.reservation_id]);
    expect(held.rows[0]).toEqual({ status: "ambiguous", reserved_micros_usd: 200 });
    await asService(() => database.query("select public.settle_ai_usage($1, $2, 175, 'usage_estimate', 'settled')", [actorB, reservation.rows[0]?.reservation_id]));
  });

  it("persists immutable request results and makes accounting event writes idempotent", async () => {
    const period = await database.query<{ month: string }>("select date_trunc('month', now())::date::text as month");
    await database.query(
      "insert into public.ai_usage_budgets (owner_id, scope_type, scope_id, period_start, limit_micros_usd) values ($1, 'user', $1, $2::date, 1_000) on conflict (owner_id, scope_type, scope_id, period_start) do nothing",
      [actorB, period.rows[0]?.month],
    );
    const id = "50000000-0000-4000-8000-000000000008";
    const reservation = await asService(() => database.query<{ reservation_id: string }>(
      "select reservation_id from public.reserve_ai_usage($1, $2, null, 200, 'platform')", [actorB, id],
    ));
    const result = {
      output: { text: "Recovered output" },
      requestFingerprint: "a".repeat(64),
      planReservationId: "60000000-0000-4000-8000-000000000006",
      settledCostMicrosUsd: 150,
      settlementSource: "usage_estimate",
      settlementStatus: "settled",
      event: {
        actorId: actorB, workspaceId: null, requestId: id, task: "summarize", providerId: "test-provider",
        modelId: "test-model", modelVersion: "v1", keyMode: "platform", inputTokens: 2,
        cachedInputTokens: null, outputTokens: 3, estimatedCostMicrosUsd: 150, actualCostMicrosUsd: null,
        cacheStatus: "miss", durationMs: 20, errorCode: null, usageSource: "provider_reported",
        registryVersion: 1, promptVersion: "v1",
      },
    };
    const args = [actorB, reservation.rows[0]?.reservation_id, JSON.stringify(result)];
    await asService(() => database.query("select public.save_ai_usage_result($1, $2, $3::jsonb)", args));
    await asService(() => database.query("select public.save_ai_usage_result($1, $2, $3::jsonb)", args));
    const recovered = await asService(() => database.query<{ result: unknown }>(
      "select public.get_ai_usage_result($1, $2) as result", [actorB, id],
    ));
    expect(recovered.rows[0]?.result).toEqual(result);

    await expect(asService(() => database.query(
      "select public.save_ai_usage_result($1, $2, $3::jsonb)",
      [actorB, reservation.rows[0]?.reservation_id, JSON.stringify({ ...result, output: { text: "changed" } })],
    ))).rejects.toMatchObject({ code: "23505" });
    await asService(() => database.query("select public.settle_ai_usage($1, $2, 150, 'usage_estimate', 'settled')", [actorB, reservation.rows[0]?.reservation_id]));
    await asService(() => database.query("select public.record_ai_usage_event($1::jsonb)", [JSON.stringify(result.event)]));
    await asService(() => database.query("select public.record_ai_usage_event($1::jsonb)", [JSON.stringify(result.event)]));
    const events = await database.query<{ count: number }>("select count(*)::int as count from public.ai_usage_events where owner_id = $1 and request_id = $2", [actorB, id]);
    expect(events.rows[0]?.count).toBe(1);
  });

  it("does not expose BYOK ciphertext or financial tables to authenticated browser roles", async () => {
    await expect(asActor(actorA, () => database.query("select ciphertext from public.ai_byok_credentials")))
      .rejects.toMatchObject({ code: "42501" });
    await expect(asActor(actorA, () => database.query("select limit_micros_usd from public.ai_usage_budgets")))
      .rejects.toMatchObject({ code: "42501" });
    await expect(asActor(actorA, () => database.query("select * from public.reserve_ai_usage($1, $2, $3, 1, 'platform')", [actorA, requestId, workspaceA])))
      .rejects.toMatchObject({ code: "42501" });
    await expect(asActor(actorA, () => database.query("select public.record_ai_usage_event('{}'::jsonb)")))
      .rejects.toMatchObject({ code: "42501" });
    await expect(asActor(actorA, () => database.query("select public.get_ai_usage_result($1, $2)", [actorA, requestId])))
      .rejects.toMatchObject({ code: "42501" });
  });
});
