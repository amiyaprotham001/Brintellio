import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const actorA = "10000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";
const workerA = "70000000-0000-4000-8000-000000000007";
const workerB = "80000000-0000-4000-8000-000000000008";

describe("background job migration", () => {
  const database = new PGlite();
  let workspaceA = "";
  let workspaceB = "";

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
      insert into auth.users (id) values ('${actorA}'), ('${actorB}');
    `);
    const workspaceMigration = await readFile(new URL("../../../supabase/migrations/20261211170000_personal_workspaces_and_projects.sql", import.meta.url), "utf8");
    await database.exec(workspaceMigration);
    const jobMigration = await readFile(new URL("../../../supabase/migrations/20261216130000_background_jobs_and_schedules.sql", import.meta.url), "utf8");
    await database.exec(jobMigration);
    const workspace = await database.query<{ id: string }>("select id from public.personal_workspaces where owner_id = $1", [actorA]);
    workspaceA = workspace.rows[0]?.id ?? "";
    const secondWorkspace = await database.query<{ id: string }>("select id from public.personal_workspaces where owner_id = $1", [actorB]);
    workspaceB = secondWorkspace.rows[0]?.id ?? "";
    await database.query("update public.background_job_type_policies set enabled = true, max_retries = 1 where job_type in ('research', 'digest_generation', 'maintenance')");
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

  async function createJob(key: string, type = "research") {
    return asActor(actorA, async () => {
      const result = await database.query<{ id: string; status: string }>(
        "select id, status from public.create_background_job($1, $2, '{\"resourceId\":\"ref-1\"}'::jsonb, $3, 60)",
        [workspaceA, type, key],
      );
      return result.rows[0];
    });
  }

  it("deduplicates identical and concurrent submissions atomically", async () => {
    const results = await asActor(actorA, () => Promise.all(Array.from({ length: 8 }, () =>
      database.query<{ id: string }>(
        "select id from public.create_background_job($1, 'research', '{\"resourceId\":\"same\"}'::jsonb, 'same-request-key', 60)",
        [workspaceA],
      ),
    )));
    expect(new Set(results.map((result) => result.rows[0]?.id)).size).toBe(1);
    const count = await database.query<{ count: number }>("select count(*)::int as count from public.background_jobs where idempotency_key = 'same-request-key'");
    expect(count.rows[0]?.count).toBe(1);
  });

  it("hides job retrieval from other authenticated owners", async () => {
    const created = await createJob("private-job");
    const visible = await asActor(actorA, () => database.query("select id from public.background_jobs where id = $1", [created?.id]));
    const foreign = await asActor(actorB, () => database.query("select id from public.background_jobs where id = $1", [created?.id]));
    expect(visible.rows).toHaveLength(1);
    expect(foreign.rows).toEqual([]);
  });

  it("enforces bounded workspace admission and returns existing idempotent work at capacity", async () => {
    await database.query("update public.background_job_type_policies set enabled = true where job_type = 'news_ingestion'");
    const accepted = await asActor(actorB, () => Promise.all(Array.from({ length: 5 }, (_, index) =>
      database.query<{ id: string }>(
        "select id from public.create_background_job($1, 'news_ingestion', '{\"sourceId\":\"source\"}'::jsonb, $2, 60)",
        [workspaceB, `news-cap-${index}`],
      ),
    )));
    expect(accepted).toHaveLength(5);
    await expect(asActor(actorB, () => database.query(
      "select id from public.create_background_job($1, 'news_ingestion', '{\"sourceId\":\"source\"}'::jsonb, 'news-over-cap', 60)",
      [workspaceB],
    ))).rejects.toMatchObject({ code: "54000" });
    const duplicate = await asActor(actorB, () => database.query<{ id: string }>(
      "select id from public.create_background_job($1, 'news_ingestion', '{\"sourceId\":\"source\"}'::jsonb, 'news-cap-0', 60)",
      [workspaceB],
    ));
    expect(duplicate.rows[0]?.id).toBe(accepted[0]?.rows[0]?.id);
  });

  it("reports queue depth, expired leases, dead letters, and oldest queued age", async () => {
    await database.exec("set role service_role");
    const result = await database.query<{ queued_count: number; running_count: number; expired_lease_count: number; dead_letter_count: number; oldest_queued_seconds: number }>(
      "select * from public.background_job_queue_metrics(array['research']::text[])",
    );
    expect(result.rows[0]).toMatchObject({ queued_count: expect.any(Number), running_count: 0, expired_lease_count: 0 });
    expect(result.rows[0]?.oldest_queued_seconds).toBeGreaterThanOrEqual(0);
    await database.exec("reset role");
  });

  it("recovers a crashed worker lease and dead-letters jobs after bounded retries", async () => {
    const created = await createJob("crash-recovery", "maintenance");
    await database.exec("set role service_role");
    const first = await database.query<{ id: string; attempts: number }>(
      "select id, attempts from public.claim_background_job($1, array['maintenance']::text[])", [workerA],
    );
    expect(first.rows[0]).toMatchObject({ id: created?.id, attempts: 1 });
    await database.query("update public.background_jobs set lease_expires_at = now() - interval '1 second' where id = $1", [created?.id]);
    const recovered = await database.query<{ id: string; attempts: number; retry_count: number }>(
      "select id, attempts, retry_count from public.claim_background_job($1, array['maintenance']::text[])", [workerB],
    );
    expect(recovered.rows[0]).toMatchObject({ id: created?.id, attempts: 2, retry_count: 1 });
    await database.query("select * from public.fail_background_job($1, $2, 'transient_provider', true, 0)", [created?.id, workerB]);
    const dead = await database.query<{ status: string; retry_count: number }>("select status, retry_count from public.background_jobs where id = $1", [created?.id]);
    expect(dead.rows[0]).toEqual({ status: "dead_letter", retry_count: 1 });
    await database.exec("reset role");
  });

  it("honors running cancellation and progress heartbeat", async () => {
    const created = await createJob("cancel-running", "digest_generation");
    await database.exec("set role service_role");
    await database.query("select * from public.claim_background_job($1, array['digest_generation']::text[])", [workerA]);
    await database.exec("reset role");
    const requested = await asActor(actorA, () => database.query<{ cancellation_requested: boolean }>(
      "select cancellation_requested from public.cancel_background_job($1)", [created?.id],
    ));
    expect(requested.rows[0]?.cancellation_requested).toBe(true);
    await database.exec("set role service_role");
    const beat = await database.query<{ cancel_requested: boolean }>(
      "select cancel_requested from public.heartbeat_background_job($1, $2, '{\"phase\":\"stopping\",\"completed\":1}'::jsonb)", [created?.id, workerA],
    );
    expect(beat.rows[0]?.cancel_requested).toBe(true);
    const completed = await database.query<{ status: string; result_ref: unknown }>(
      "select status, result_ref from public.complete_background_job($1, $2, '{\"reportId\":\"should-not-publish\"}'::jsonb)", [created?.id, workerA],
    );
    expect(completed.rows[0]).toEqual({ status: "cancelled", result_ref: null });
    await database.exec("reset role");
  });

  it("serializes claims globally across worker instances", async () => {
    await database.exec("set role service_role");
    const [left, right] = await Promise.all([
      database.query<{ id: string }>("select id from public.claim_background_job($1, array['research']::text[])", [workerA]),
      database.query<{ id: string }>("select id from public.claim_background_job($1, array['research']::text[])", [workerB]),
    ]);
    expect(left.rows.length + right.rows.length).toBe(1);
    const claimedId = left.rows[0]?.id ?? right.rows[0]?.id;
    expect(claimedId).toBeTruthy();
    await database.query("select * from public.complete_background_job($1, $2, null)", [claimedId, left.rows.length ? workerA : workerB]);
    await database.exec("reset role");
  });

  it("prevents duplicate credit-charge effects with a unique idempotency ledger", async () => {
    const created = await createJob("credit-charge", "maintenance");
    await database.exec("set role service_role");
    await database.query("select * from public.claim_background_job($1, array['maintenance']::text[])", [workerA]);
    const first = await database.query<{ recorded: boolean }>(
      "select public.record_background_job_effect_once($1, $2, 'credit_charge', 'credit:task-1', '{\"units\":10}'::jsonb) as recorded", [created?.id, workerA],
    );
    const duplicate = await database.query<{ recorded: boolean }>(
      "select public.record_background_job_effect_once($1, $2, 'credit_charge', 'credit:task-1', '{\"units\":10}'::jsonb) as recorded", [created?.id, workerA],
    );
    const count = await database.query<{ count: number }>("select count(*)::int as count from public.background_job_effect_ledger where effect_type = 'credit_charge' and idempotency_key = 'credit:task-1'");
    expect(first.rows[0]?.recorded).toBe(true);
    expect(duplicate.rows[0]?.recorded).toBe(false);
    expect(count.rows[0]?.count).toBe(1);
    await database.exec("reset role");
  });

  it("coalesces missed recurring schedules once and advances durably", async () => {
    const schedule = await asActor(actorA, () => database.query<{ id: string }>(
      "select id from public.create_background_job_schedule($1, 'digest_generation', 'daily-digest', '{\"digest\":\"daily\"}'::jsonb, 3600, 'coalesce')",
      [workspaceA],
    ));
    await database.query("update public.background_job_schedules set next_run_at = now() - interval '1 day' where id = $1", [schedule.rows[0]?.id]);
    await database.exec("set role service_role");
    const dispatched = await database.query<{ enqueue_due_background_schedules: number }>(
      "select public.enqueue_due_background_schedules(10, array['digest_generation']::text[])",
    );
    const duplicateDispatch = await database.query<{ enqueue_due_background_schedules: number }>(
      "select public.enqueue_due_background_schedules(10, array['digest_generation']::text[])",
    );
    const state = await database.query<{ future: boolean; count: number }>(
      `select next_run_at > now() as future,
        (select count(*)::int from public.background_jobs where idempotency_key like 'schedule:%') as count
       from public.background_job_schedules where id = $1`, [schedule.rows[0]?.id],
    );
    expect(dispatched.rows[0]?.enqueue_due_background_schedules).toBe(1);
    expect(duplicateDispatch.rows[0]?.enqueue_due_background_schedules).toBe(0);
    expect(state.rows[0]).toEqual({ future: true, count: 1 });
    await database.exec("reset role");
  });

  it("does not create schedules for disabled job types", async () => {
    await database.query("update public.background_job_type_policies set enabled = false where job_type = 'ocr'");
    await expect(asActor(actorA, () => database.query(
      "select * from public.create_background_job_schedule($1, 'ocr', 'ocr-test', '{}'::jsonb, 3600, 'coalesce')", [workspaceA],
    ))).rejects.toMatchObject({ code: "55000" });
  });
});
