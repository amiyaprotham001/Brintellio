import { readFile, readdir } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const actorA = "10000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";

describe("clean ordered Supabase migration chain", () => {
  const database = new PGlite();
  let workspaceA = "";
  let workspaceB = "";
  let projectB = "";
  const audioAssetB = "70000000-0000-4000-8000-000000000007";

  beforeAll(async () => {
    await database.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key, raw_app_meta_data jsonb not null default '{}'::jsonb);
      create function auth.uid() returns uuid language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated, service_role;
      create schema storage;
      create table storage.buckets (
        id text primary key, name text not null, public boolean not null default false,
        file_size_limit bigint, allowed_mime_types text[]
      );
      create table storage.objects (
        id uuid primary key default gen_random_uuid(), bucket_id text not null references storage.buckets(id),
        name text not null, metadata jsonb not null default '{}'::jsonb, unique(bucket_id, name)
      );
      create function storage.foldername(name text) returns text[] language sql immutable
        as $$ select regexp_split_to_array(regexp_replace(name, '/[^/]*$', ''), '/') $$;
      grant usage on schema storage to anon, authenticated, service_role;
      grant select, insert, update, delete on storage.objects, storage.buckets to authenticated, service_role;
      insert into auth.users (id) values ('${actorA}'), ('${actorB}');
    `);

    const migrationDirectory = new URL("../../../supabase/migrations/", import.meta.url);
    const migrationFiles = (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort();
    expect(migrationFiles).toHaveLength(20);
    for (const migrationFile of migrationFiles) {
      await database.exec(await readFile(new URL(migrationFile, migrationDirectory), "utf8"));
    }

    const workspaces = await database.query<{ id: string; owner_id: string }>(
      "select id, owner_id from public.personal_workspaces order by owner_id",
    );
    workspaceA = workspaces.rows.find((workspace) => workspace.owner_id === actorA)?.id ?? "";
    workspaceB = workspaces.rows.find((workspace) => workspace.owner_id === actorB)?.id ?? "";
    expect(workspaceA).not.toBe("");
    expect(workspaceB).not.toBe("");

    const project = await database.query<{ id: string }>(
      "insert into public.projects (workspace_id, name) values ($1, 'private to B') returning id",
      [workspaceB],
    );
    projectB = project.rows[0]?.id ?? "";
    const audioObjectKey = `${actorB}/${workspaceB}/${audioAssetB}/audio.mp3`;
    await database.query(
      "insert into public.billing_plan_catalog (plan_id, version, enabled, is_paid, is_free, ads_eligible) values ('rls-storage-test', 1, true, false, true, false)",
    );
    await database.query("update public.billing_platform_settings set free_plan_id = 'rls-storage-test' where singleton_id = 1");
    await database.query(
      "insert into public.billing_account_state (owner_id, plan_id, status) values ($1, 'rls-storage-test', 'free')",
      [actorB],
    );
    await database.query(
      "insert into public.billing_plan_limits (plan_id, limit_key, scope_kind, unit, window_kind, limit_value) values ('rls-storage-test', 'storage.bytes', 'workspace', 'byte', 'lifetime', 1000)",
    );
    await database.query(
      "insert into public.storage_quota_limits (owner_id, workspace_id, max_bytes) values ($1, $2, 1000)",
      [actorB, workspaceB],
    );
    await database.query(
      `insert into public.storage_assets (
         id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy,
         original_filename, declared_mime_type, expected_bytes, status
       ) values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'audio', 'private', 'audio.mp3', 'audio/mpeg', 100, 'pending_upload')`,
      [audioAssetB, actorB, workspaceB, audioObjectKey],
    );
    await database.query(
      `insert into public.storage_quota_reservations (asset_id, owner_id, workspace_id, reserved_bytes, expires_at)
       values ($1, $2, $3, 100, now() + interval '5 minutes')`,
      [audioAssetB, actorB, workspaceB],
    );
    await database.query(
      "insert into storage.objects (bucket_id, name, metadata) values ('brintellio-private-assets', $1, '{\"size\":100,\"mimetype\":\"audio/mpeg\"}')",
      [audioObjectKey],
    );
    await database.query("update public.storage_assets set status = 'ready' where id = $1", [audioAssetB]);
    await database.query(
      `insert into public.audio_playback_progress (owner_id, workspace_id, asset_id, position_seconds, duration_seconds)
       values ($1, $2, $3, 10, 100)`,
      [actorB, workspaceB, audioAssetB],
    );
  });

  afterAll(async () => {
    await database.close();
  });

  async function asActor<T>(actorId: string, work: () => Promise<T>): Promise<T> {
    await database.exec("set role authenticated");
    await database.query("select set_config('request.jwt.claim.sub', $1, false)", [actorId]);
    try {
      return await work();
    } finally {
      await database.exec("reset role");
      await database.query("select set_config('request.jwt.claim.sub', '', false)");
    }
  }

  it("installs all migrations in timestamp order and creates expected product tables", async () => {
    const tables = await database.query<{ table_name: string }>(`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    `);
    for (const tableName of [
      "personal_workspaces", "projects", "ai_usage_events", "storage_assets", "personal_collections",
      "personal_annotations", "background_jobs", "billing_plan_catalog", "ai_usage_reservations",
      "ai_feature_workflows", "ai_feature_workflow_retries", "ai_assistant_conversations", "ai_assistant_messages",
      "background_job_type_policies",
      "audio_playback_progress", "content_alerts", "content_alert_history",
      "content_alert_preferences", "content_alert_deliveries",
      "content_sources", "content_articles", "content_topics", "content_article_topics", "content_topic_follows", "content_digest_entries",
    ]) {
      expect(tables.rows.map(({ table_name }) => table_name)).toContain(tableName);
    }
    const privateBucket = await database.query<{ public: boolean }>(
      "select public from storage.buckets where id = 'brintellio-private-assets'",
    );
    expect(privateBucket.rows).toEqual([{ public: false }]);

    const securedTables = await database.query<{ table_name: string; relrowsecurity: boolean }>(`
      select tables.table_name, classes.relrowsecurity
      from (values ('projects'), ('storage_assets'), ('personal_saved_items'), ('personal_annotations'), ('content_sources'), ('content_articles'), ('content_topics'), ('content_article_topics'), ('content_topic_follows'), ('content_digest_entries'), ('content_alert_preferences'), ('content_alert_deliveries')) as tables(table_name)
      join pg_class classes on classes.oid = format('public.%I', tables.table_name)::regclass
    `);
    expect(securedTables.rows).toHaveLength(12);
    expect(securedTables.rows.every(({ relrowsecurity }) => relrowsecurity)).toBe(true);
    const grants = await database.query<{ anon_can_read: boolean; authenticated_can_read: boolean }>(`
      select has_table_privilege('anon', 'public.projects', 'select') as anon_can_read,
        has_table_privilege('authenticated', 'public.projects', 'select') as authenticated_can_read
    `);
    expect(grants.rows).toEqual([{ anon_can_read: false, authenticated_can_read: true }]);
  });

  it("keeps Discover source metadata private and scopes follows and persisted digests by workspace owner", async () => {
    const sourceId = "91000000-0000-4000-8000-000000000001";
    const articleId = "91000000-0000-4000-8000-000000000002";
    const topicId = "91000000-0000-4000-8000-000000000003";
    await database.query(`insert into public.content_sources (
      id, provider_id, name, source_type, website_url, feed_url, license_review_status, license_id,
      attribution, rights_verified_at, enabled
    ) values ($1, 'rss', 'Approved Publisher', 'publisher', 'https://publisher.example', 'https://publisher.example/feed.xml',
      'approved', 'publisher-terms-v1', 'Publisher-provided attribution', now(), true)`, [sourceId]);
    await database.query("insert into public.content_topics (id, slug, name) values ($1, 'public-health', 'Public health')", [topicId]);
    await database.query(`insert into public.content_articles (
      id, source_id, provider_record_id, canonical_url, title, retrieved_at, expires_at, canonical_record
    ) values ($1, $2, 'entry-1', 'https://publisher.example/story', 'A sourced story', now(), now() + interval '30 days', '{}'::jsonb)`, [articleId, sourceId]);
    await database.query("insert into public.content_article_topics (article_id, topic_id) values ($1, $2)", [articleId, topicId]);
    await database.query("insert into public.content_topic_follows (owner_id, workspace_id, topic_id) values ($1, $2, $3)", [actorA, workspaceA, topicId]);
    await database.query(`insert into public.content_digest_entries (owner_id, workspace_id, article_id, summary_text, expires_at)
      values ($1, $2, $3, 'Publisher-provided excerpt', now() + interval '30 days')`, [actorA, workspaceA, articleId]);

    const sourceAccess = await database.query<{ can_read: boolean }>("select has_table_privilege('authenticated', 'public.content_sources', 'select') as can_read");
    expect(sourceAccess.rows).toEqual([{ can_read: false }]);
    const ownData = await asActor(actorA, async () => database.query<{ follows: number; digests: number }>(`
      select (select count(*)::integer from public.content_topic_follows) as follows,
        (select count(*)::integer from public.content_digest_entries) as digests
    `));
    expect(ownData.rows).toEqual([{ follows: 1, digests: 1 }]);
    const foreignData = await asActor(actorB, async () => database.query<{ follows: number; digests: number }>(`
      select (select count(*)::integer from public.content_topic_follows) as follows,
        (select count(*)::integer from public.content_digest_entries) as digests
    `));
    expect(foreignData.rows).toEqual([{ follows: 0, digests: 0 }]);
  });

  it("authorizes saved articles, topics, research reports, and annotations against each resource owner", async () => {
    const sourceId = "92000000-0000-4000-8000-000000000001";
    const articleId = "92000000-0000-4000-8000-000000000002";
    const topicId = "92000000-0000-4000-8000-000000000003";
    const researchId = "92000000-0000-4000-8000-000000000004";
    await database.query(`insert into public.content_sources (
      id, provider_id, name, source_type, website_url, feed_url, license_review_status, license_id,
      attribution, rights_verified_at, enabled
    ) values ($1, 'rss', 'Library Publisher', 'publisher', 'https://library.example', 'https://library.example/feed.xml',
      'approved', 'publisher-terms-v1', 'Publisher attribution', now(), true)`, [sourceId]);
    await database.query("insert into public.content_topics (id, slug, name, description) values ($1, 'library-topic', 'Library topic', 'Topic summary')", [topicId]);
    await database.query(`insert into public.content_articles (
      id, source_id, provider_record_id, canonical_url, title, excerpt, retrieved_at, expires_at, canonical_record
    ) values ($1, $2, 'library-entry', 'https://library.example/story', 'Library article', 'Permitted excerpt', now(), now() + interval '30 days', '{"publisher":"Library Publisher"}'::jsonb)`, [articleId, sourceId]);
    await database.query("insert into public.content_article_topics (article_id, topic_id) values ($1, $2)", [articleId, topicId]);
    await database.query(`insert into public.ai_feature_workflows (
      id, owner_id, workspace_id, feature, idempotency_key, request_hash, status, input, result
    ) values ($1, $2, $3, 'research', gen_random_uuid(), repeat('f', 64), 'completed', '{"question":"Transit policy"}', '{"summary":"Completed research summary"}')`, [researchId, actorA, workspaceA]);
    const collection = await database.query<{ id: string }>(
      "insert into public.personal_collections (owner_id, name) values ($1, 'Multi-resource library') returning id", [actorA],
    );
    const collectionId = collection.rows[0]?.id;
    await asActor(actorA, async () => {
      await database.query("select id from public.content_articles where id = $1", [articleId]);
      await database.query("select id from public.content_topics where id = $1", [topicId]);
      await database.query(`insert into public.personal_saved_items (owner_id, workspace_id, resource_type, resource_id, resource_title, collection_id)
        values ($1, $2, 'article', $3, 'Library article', $4), ($1, $2, 'research', $5, 'Transit policy', $4), ($1, $2, 'topic', $6, 'Library topic', $4)`,
      [actorA, workspaceA, articleId, collectionId, researchId, topicId]);
      await database.query(`insert into public.personal_annotations (owner_id, workspace_id, kind, body, resource_type, resource_id, collection_id)
        values ($1, $2, 'note', 'Article annotation', 'article', $3, $4), ($1, $2, 'note', 'Report annotation', 'research', $5, $4), ($1, $2, 'note', 'Topic annotation', 'topic', $6, $4)`,
      [actorA, workspaceA, articleId, collectionId, researchId, topicId]);
      return database.query("select 1");
    });
    const ownerRows = await asActor(actorA, async () => database.query<{ saved: number; annotations: number; resources: number }>(`
      select (select count(*)::integer from public.personal_saved_items) as saved,
        (select count(*)::integer from public.personal_annotations) as annotations,
        (select count(*)::integer from public.content_articles where id = $1) +
        (select count(*)::integer from public.content_topics where id = $2) as resources
    `, [articleId, topicId]));
    expect(ownerRows.rows).toEqual([{ saved: 3, annotations: 3, resources: 2 }]);
    const foreignRows = await asActor(actorB, async () => database.query<{ saved: number; annotations: number; research: number }>(`
      select (select count(*)::integer from public.personal_saved_items) as saved,
        (select count(*)::integer from public.personal_annotations) as annotations,
        (select count(*)::integer from public.ai_feature_workflows where id = $1) as research
    `, [researchId]));
    expect(foreignRows.rows).toEqual([{ saved: 0, annotations: 0, research: 0 }]);
    await expect(asActor(actorB, () => database.query(`insert into public.personal_saved_items
      (owner_id, workspace_id, resource_type, resource_id, resource_title) values ($1, $2, 'research', $3, 'Not mine')`,
    [actorB, workspaceB, researchId]))).rejects.toMatchObject({ code: "42501" });
  });

  it("claims due alerts and atomically writes idempotent history with an opted-in email outbox", async () => {
    const workerId = "93000000-0000-4000-8000-000000000001";
    const articleId = "93000000-0000-4000-8000-000000000002";
    const alert = await database.query<{ id: string }>(`insert into public.content_alerts
      (owner_id, workspace_id, name, topic, schedule_id, time_zone, status, next_run_at)
      values ($1, $2, 'Transit watch', 'transit', 'daily', 'America/Los_Angeles', 'active', now()) returning id`, [actorA, workspaceA]);
    const alertId = alert.rows[0]!.id;
    await database.query(`insert into public.content_alert_preferences (owner_id, workspace_id, channel, enabled)
      values ($1, $2, 'email', true)`, [actorA, workspaceA]);
    const claimed = await database.query<{ id: string; lease_owner: string }>(
      "select id, lease_owner from public.claim_due_content_alerts($1, 5)", [workerId],
    );
    expect(claimed.rows).toEqual([{ id: alertId, lease_owner: workerId }]);
    await database.exec("set role service_role");
    const match = `select id, alert_id, article_id from public.record_content_alert_match($1, $2, $3, 'Transit update', 'https://news.example/story', now())`;
    expect((await database.query(match, [alertId, workerId, articleId])).rows).toHaveLength(1);
    expect((await database.query(match, [alertId, workerId, articleId])).rows).toHaveLength(1);
    await database.exec("reset role");
    const history = await database.query<{ count: number }>("select count(*)::integer as count from public.content_alert_history where alert_id = $1 and article_id = $2", [alertId, articleId]);
    const delivery = await database.query<{ status: string; count: number }>("select status, count(*)::integer as count from public.content_alert_deliveries where workspace_id = $1 group by status", [workspaceA]);
    expect(history.rows).toEqual([{ count: 1 }]);
    expect(delivery.rows).toEqual([{ status: "queued", count: 1 }]);
    await asActor(actorA, async () => database.query(`update public.content_alert_preferences set enabled = false
      where owner_id = $1 and workspace_id = $2 and channel = 'email'`, [actorA, workspaceA]));
    expect((await database.query("select status, attempts, last_error from public.content_alert_deliveries where workspace_id = $1", [workspaceA])).rows)
      .toEqual([{ status: "failed", attempts: 5, last_error: "user_opted_out" }]);
    await database.exec("set role service_role");
    expect((await database.query("select public.prune_expired_content_alert_history() as pruned")).rows).toEqual([{ pruned: 1 }]);
    await database.exec("reset role");
    expect((await database.query("select article_id, article_title, article_url, message from public.content_alert_history where alert_id = $1", [alertId])).rows)
      .toEqual([{ article_id: null, article_title: null, article_url: null, message: "Matched an article that has since expired." }]);
    expect((await database.query("select status, attempts, last_error from public.content_alert_deliveries where workspace_id = $1", [workspaceA])).rows)
      .toEqual([{ status: "failed", attempts: 5, last_error: "content_expired" }]);
  });

  it("atomically persists Research tasks, enqueues reference-only jobs, and scopes retries and cancellation", async () => {
    const requestId = "80000000-0000-4000-8000-000000000008";
    const retryId = "80000000-0000-4000-8000-000000000009";
    const hash = "a".repeat(64);
    await database.exec("set role service_role");
    const accepted = await database.query<{ workflow_id: string; job_id: string; status: string }>(
      "select * from public.enqueue_research_workflow($1, $2, $3, $4::jsonb)",
      [actorA, requestId, hash, JSON.stringify({ question: "What does the evidence say about this topic?", depth: "standard" })],
    );
    const workflowId = accepted.rows[0]?.workflow_id;
    const jobId = accepted.rows[0]?.job_id;
    expect(accepted.rows[0]).toMatchObject({ status: "queued" });
    const job = await database.query<{ input_ref: Record<string, unknown>; status: string }>(
      "select input_ref, status from public.background_jobs where id = $1", [jobId],
    );
    expect(job.rows[0]).toEqual({ input_ref: { workflowId }, status: "queued" });

    const repeated = await database.query<{ job_id: string }>(
      "select * from public.enqueue_research_workflow($1, $2, $3, $4::jsonb)",
      [actorA, requestId, hash, JSON.stringify({ question: "What does the evidence say about this topic?", depth: "standard" })],
    );
    expect(repeated.rows[0]?.job_id).toBe(jobId);
    await expect(database.query(
      "select * from public.enqueue_research_workflow($1, $2, $3, $4::jsonb)",
      [actorA, requestId, "b".repeat(64), JSON.stringify({ question: "different" })],
    )).rejects.toThrow();

    await database.query("update public.ai_feature_workflows set status = 'failed' where id = $1", [workflowId]);
    const retry = await database.query<{ request_research_retry: string }>(
      "select public.request_research_retry($1, $2, $3)", [actorA, workflowId, retryId],
    );
    expect(retry.rows[0]?.request_research_retry).toBe(workflowId);
    const retried = await database.query<{ status: string }>("select status from public.ai_feature_workflows where id = $1", [workflowId]);
    expect(retried.rows[0]?.status).toBe("queued");
    const foreignCancel = await database.query<{ cancel_research_workflow: string | null }>(
      "select public.cancel_research_workflow($1, $2)", [actorB, workflowId],
    );
    expect(foreignCancel.rows[0]?.cancel_research_workflow).toBeNull();
    const cancelled = await database.query<{ cancel_research_workflow: string }>(
      "select public.cancel_research_workflow($1, $2)", [actorA, workflowId],
    );
    expect(cancelled.rows[0]?.cancel_research_workflow).toBe(workflowId);
    const finalState = await database.query<{ status: string }>("select status from public.ai_feature_workflows where id = $1", [workflowId]);
    expect(finalState.rows[0]?.status).toBe("cancelled");
    await database.exec("reset role");
  });

  it("atomically persists Verify tasks and only accepts verdict writes from their active leased job", async () => {
    const requestId = "81000000-0000-4000-8000-000000000008";
    const hash = "d".repeat(64);
    const workerId = "82000000-0000-4000-8000-000000000008";
    await database.exec("set role service_role");
    const accepted = await database.query<{ workflow_id: string; job_id: string; status: string }>(
      "select * from public.enqueue_verification_workflow($1, $2, $3, $4::jsonb)",
      [actorA, requestId, hash, JSON.stringify({ claim: "A claim with enough content to verify." })],
    );
    const workflowId = accepted.rows[0]?.workflow_id;
    const jobId = accepted.rows[0]?.job_id;
    expect(accepted.rows[0]).toMatchObject({ status: "queued" });
    const job = await database.query<{ job_type: string; input_ref: Record<string, unknown> }>(
      "select job_type, input_ref from public.background_jobs where id = $1", [jobId],
    );
    expect(job.rows[0]).toEqual({ job_type: "verification", input_ref: { workflowId } });
    const executeGrants = await database.query<{ authenticated_can_enqueue: boolean; authenticated_can_set_state: boolean }>(`
      select has_function_privilege('authenticated', 'public.enqueue_verification_workflow(uuid, uuid, text, jsonb)', 'execute') as authenticated_can_enqueue,
        has_function_privilege('authenticated', 'public.set_verification_workflow_state(uuid, uuid, uuid, text, jsonb, text)', 'execute') as authenticated_can_set_state
    `);
    expect(executeGrants.rows).toEqual([{ authenticated_can_enqueue: false, authenticated_can_set_state: false }]);
    const replay = await database.query<{ workflow_id: string; job_id: string }>(
      "select * from public.enqueue_verification_workflow($1, $2, $3, $4::jsonb)",
      [actorA, requestId, hash, JSON.stringify({ claim: "A claim with enough content to verify." })],
    );
    expect(replay.rows[0]).toMatchObject({ workflow_id: workflowId, job_id: jobId });
    await expect(database.query(
      "select * from public.enqueue_verification_workflow($1, $2, $3, $4::jsonb)",
      [actorA, requestId, "e".repeat(64), JSON.stringify({ claim: "A different claim with enough content." })],
    )).rejects.toThrow();

    await database.query(`update public.background_jobs set status = 'running', lease_owner = $2,
      lease_expires_at = now() + interval '5 minutes', started_at = now(), attempts = 1 where id = $1`, [jobId, workerId]);
    const persisted = await database.query<{ set_verification_workflow_state: boolean }>(
      "select public.set_verification_workflow_state($1, $2, $3, 'completed_with_limitations', $4::jsonb, null)",
      [workflowId, jobId, workerId, JSON.stringify({ assessment: "mixed", confidence: "low", sources: [], evidence: [] })],
    );
    expect(persisted.rows[0]?.set_verification_workflow_state).toBe(true);
    const terminal = await database.query<{ status: string; result: Record<string, unknown> }>(
      "select status, result from public.ai_feature_workflows where id = $1", [workflowId],
    );
    expect(terminal.rows[0]).toMatchObject({ status: "completed_with_limitations", result: { assessment: "mixed", confidence: "low" } });
    const lateWrite = await database.query<{ set_verification_workflow_state: boolean }>(
      "select public.set_verification_workflow_state($1, $2, $3, 'completed', $4::jsonb, null)",
      [workflowId, jobId, workerId, JSON.stringify({ assessment: "supported" })],
    );
    expect(lateWrite.rows[0]?.set_verification_workflow_state).toBe(false);
    await database.query("update public.background_jobs set status = 'succeeded', lease_owner = null, lease_expires_at = null, finished_at = now() where id = $1", [jobId]);
    await database.exec("reset role");
  });

  it("atomically persists assistant messages and translation history under leased feature jobs", async () => {
    const conversationKey = "83000000-0000-4000-8000-000000000008";
    const assistantRequestId = "84000000-0000-4000-8000-000000000008";
    const assistantMessageId = "85000000-0000-4000-8000-000000000008";
    const translationRequestId = "86000000-0000-4000-8000-000000000008";
    const workerId = "87000000-0000-4000-8000-000000000008";
    await database.exec("set role service_role");

    const created = await database.query<{ create_ai_assistant_conversation: string }>(
      "select public.create_ai_assistant_conversation($1, $2, $3, 'general', '[]'::jsonb)",
      [actorA, conversationKey, "a".repeat(64)],
    );
    const conversationId = created.rows[0]?.create_ai_assistant_conversation;
    expect(conversationId).toBeTruthy();
    const assistantInput = { content: "Explain this concept.", contextType: "general", contextRefs: [] };
    const assistant = await database.query<{ workflow_id: string; job_id: string; status: string }>(
      "select * from public.enqueue_assistant_workflow($1, $2, $3, $4, $5::jsonb)",
      [actorA, conversationId, assistantRequestId, "b".repeat(64), JSON.stringify(assistantInput)],
    );
    const assistantWorkflowId = assistant.rows[0]?.workflow_id;
    const assistantJobId = assistant.rows[0]?.job_id;
    expect(assistant.rows[0]).toMatchObject({ status: "queued" });
    const assistantMessages = await database.query<{ role: string; content: string }>(
      "select role, content from public.ai_assistant_messages where conversation_id = $1 order by created_at", [conversationId],
    );
    expect(assistantMessages.rows).toEqual([{ role: "user", content: "Explain this concept." }]);
    const replay = await database.query<{ workflow_id: string }>(
      "select * from public.enqueue_assistant_workflow($1, $2, $3, $4, $5::jsonb)",
      [actorA, conversationId, assistantRequestId, "b".repeat(64), JSON.stringify(assistantInput)],
    );
    expect(replay.rows[0]?.workflow_id).toBe(assistantWorkflowId);
    const denied = await database.query<{ cancel_ai_feature_workflow: string | null }>(
      "select public.cancel_ai_feature_workflow($1, $2, 'assistant', 'assistant')", [actorB, assistantWorkflowId],
    );
    expect(denied.rows[0]?.cancel_ai_feature_workflow).toBeNull();

    await database.query(`update public.background_jobs set status = 'running', lease_owner = $2,
      lease_expires_at = now() + interval '5 minutes', started_at = now(), attempts = 1 where id = $1`, [assistantJobId, workerId]);
    const assistantSaved = await database.query<{ set_assistant_workflow_state: boolean }>(
      "select public.set_assistant_workflow_state($1, $2, $3, 'completed', $4::jsonb, null, $5)",
      [assistantWorkflowId, assistantJobId, workerId, JSON.stringify({ assistantMessage: { id: assistantMessageId, role: "assistant", content: "A grounded explanation.", citations: [], followUpPrompts: [] } }), assistantMessageId],
    );
    expect(assistantSaved.rows[0]?.set_assistant_workflow_state).toBe(true);
    const savedAssistantMessages = await database.query<{ role: string; content: string }>(
      "select role, content from public.ai_assistant_messages where conversation_id = $1 order by created_at, id", [conversationId],
    );
    expect(savedAssistantMessages.rows.map(({ role }) => role)).toEqual(["user", "assistant"]);

    const translation = await database.query<{ workflow_id: string; job_id: string; status: string }>(
      "select * from public.enqueue_translation_workflow($1, $2, $3, $4::jsonb)",
      [actorA, translationRequestId, "c".repeat(64), JSON.stringify({ text: "Hello", sourceLanguage: "en", targetLanguage: "fr", mode: "translate" })],
    );
    expect(translation.rows[0]).toMatchObject({ status: "queued" });
    const translationWorkflowId = translation.rows[0]?.workflow_id;
    const translationJobId = translation.rows[0]?.job_id;
    await database.query(`update public.background_jobs set status = 'running', lease_owner = $2,
      lease_expires_at = now() + interval '5 minutes', started_at = now(), attempts = 1 where id = $1`, [translationJobId, workerId]);
    const translationSaved = await database.query<{ set_translation_workflow_state: boolean }>(
      "select public.set_translation_workflow_state($1, $2, $3, 'completed', $4::jsonb)",
      [translationWorkflowId, translationJobId, workerId, JSON.stringify({ result: { mode: "translate", output: "Bonjour", sourceLanguage: "en", targetLanguage: "fr", style: null } })],
    );
    expect(translationSaved.rows[0]?.set_translation_workflow_state).toBe(true);
    const translationHistory = await database.query<{ status: string; result: Record<string, unknown> }>(
      "select status, result from public.ai_feature_workflows where id = $1 and owner_id = $2 and feature = 'translate'", [translationWorkflowId, actorA],
    );
    expect(translationHistory.rows[0]).toMatchObject({ status: "completed", result: { result: { output: "Bonjour" } } });

    const serviceOnlyFunctions = await database.query<{ authenticated_can_execute: boolean }>(`
      select has_function_privilege('authenticated', 'public.enqueue_translation_workflow(uuid, uuid, text, jsonb)', 'execute') as authenticated_can_execute
    `);
    expect(serviceOnlyFunctions.rows[0]?.authenticated_can_execute).toBe(false);
    await database.exec("reset role");
  });

  it("prevents one authenticated user from reading, updating, or deleting another user's project", async () => {
    const visible = await asActor(actorA, () => database.query(
      "select id from public.projects where id = $1",
      [projectB],
    ));
    expect(visible.rows).toEqual([]);

    const update = await asActor(actorA, () => database.query(
      "update public.projects set name = 'cross-tenant update' where id = $1 returning id",
      [projectB],
    ));
    expect(update.rows).toEqual([]);

    const deletion = await asActor(actorA, () => database.query(
      "delete from public.projects where id = $1 returning id",
      [projectB],
    ));
    expect(deletion.rows).toEqual([]);

    const remains = await database.query("select id from public.projects where id = $1", [projectB]);
    expect(remains.rows).toHaveLength(1);
  });

  it("rejects forged cross-workspace project creation", async () => {
    await expect(asActor(actorA, () => database.query(
      "insert into public.projects (workspace_id, name) values ($1, 'forged') returning id",
      [workspaceB],
    ))).rejects.toMatchObject({ code: "42501" });
  });

  it("keeps feature workflow and assistant conversation data owner-scoped", async () => {
    await expect(database.query(
      `insert into public.ai_feature_workflows (owner_id, workspace_id, feature, idempotency_key, request_hash, input)
       values ($1, $2, 'verify', gen_random_uuid(), repeat('c', 64), '{"claim":"forged workspace"}'::jsonb)`,
      [actorA, workspaceB],
    )).rejects.toMatchObject({ code: "23503" });

    const workflow = await database.query<{ id: string }>(
      `insert into public.ai_feature_workflows (owner_id, workspace_id, feature, idempotency_key, request_hash, input)
       values ($1, $2, 'verify', gen_random_uuid(), repeat('a', 64), '{"claim":"private"}'::jsonb) returning id`,
      [actorB, workspaceB],
    );
    const conversation = await database.query<{ id: string }>(
      `insert into public.ai_assistant_conversations (owner_id, workspace_id, creation_key, creation_hash, context_type, title)
       values ($1, $2, gen_random_uuid(), repeat('b', 64), 'general', 'Private conversation') returning id`,
      [actorB, workspaceB],
    );
    await database.query(
      `insert into public.ai_assistant_messages (owner_id, workspace_id, conversation_id, request_key, role, content)
       values ($1, $2, $3, gen_random_uuid(), 'user', 'Private message')`,
      [actorB, workspaceB, conversation.rows[0]?.id],
    );

    const foreignWorkflow = await asActor(actorA, () => database.query(
      "select id from public.ai_feature_workflows where id = $1", [workflow.rows[0]?.id],
    ));
    const foreignConversation = await asActor(actorA, () => database.query(
      "select id from public.ai_assistant_conversations where id = $1", [conversation.rows[0]?.id],
    ));
    const foreignMessage = await asActor(actorA, () => database.query(
      "select id from public.ai_assistant_messages where conversation_id = $1", [conversation.rows[0]?.id],
    ));
    expect(foreignWorkflow.rows).toEqual([]);
    expect(foreignConversation.rows).toEqual([]);
    expect(foreignMessage.rows).toEqual([]);
  });

  it("isolates listening history and rejects progress updates for another owner's audio", async () => {
    const foreignProgress = await asActor(actorA, () => database.query(
      "select asset_id from public.audio_playback_progress where asset_id = $1", [audioAssetB],
    ));
    expect(foreignProgress.rows).toEqual([]);

    await expect(asActor(actorA, () => database.query(
      `insert into public.audio_playback_progress (owner_id, workspace_id, asset_id, position_seconds, duration_seconds)
       values ($1, $2, $3, 20, 100)`,
      [actorA, workspaceA, audioAssetB],
    ))).rejects.toMatchObject({ code: "42501" });

    const ownerProgress = await asActor(actorB, () => database.query(
      "select position_seconds from public.audio_playback_progress where asset_id = $1", [audioAssetB],
    ));
    expect(ownerProgress.rows).toEqual([{ position_seconds: 10 }]);
  });

  it("allows alert configuration CRUD only in the authenticated owner's workspace", async () => {
    const inserted = await database.query<{ id: string }>(
      "insert into public.content_alerts (owner_id, workspace_id, name, topic, keywords, status) values ($1, $2, 'Owner alert', 'Transit', array['rail'], 'paused') returning id",
      [actorB, workspaceB],
    );
    const alertId = inserted.rows[0]?.id;

    const foreignRead = await asActor(actorA, () => database.query("select id from public.content_alerts where id = $1", [alertId]));
    const foreignUpdate = await asActor(actorA, () => database.query("update public.content_alerts set name = 'stolen' where id = $1 returning id", [alertId]));
    const foreignDelete = await asActor(actorA, () => database.query("delete from public.content_alerts where id = $1 returning id", [alertId]));
    expect(foreignRead.rows).toEqual([]);
    expect(foreignUpdate.rows).toEqual([]);
    expect(foreignDelete.rows).toEqual([]);

    const ownerUpdate = await asActor(actorB, () => database.query("update public.content_alerts set name = 'Owner edited alert' where id = $1 returning name", [alertId]));
    expect(ownerUpdate.rows).toEqual([{ name: "Owner edited alert" }]);
  });

  it("allows only the owner to read private storage objects", async () => {
    const objectKey = `${actorB}/${workspaceB}/${audioAssetB}/audio.mp3`;
    const fixture = await database.query<{ status: string; owner_id: string; object_key: string; folders: string[] }>(`
      select asset.status, asset.owner_id, asset.object_key, storage.foldername(object.name) as folders
      from storage.objects object join public.storage_assets asset on asset.object_key = object.name
      where object.bucket_id = 'brintellio-private-assets' and object.name = $1
    `, [objectKey]);
    expect(fixture.rows).toEqual([{ status: "ready", owner_id: actorB, object_key: objectKey, folders: [actorB, workspaceB, audioAssetB] }]);
    const foreignObject = await asActor(actorA, () => database.query(
      "select name from storage.objects where bucket_id = 'brintellio-private-assets' and name = $1",
      [objectKey],
    ));
    const ownerObject = await asActor(actorB, () => database.query(
      "select name from storage.objects where bucket_id = 'brintellio-private-assets' and name = $1",
      [objectKey],
    ));
    expect(foreignObject.rows).toEqual([]);
    expect(ownerObject.rows).toEqual([{ name: objectKey }]);

    const update = await asActor(actorA, () => database.query(
      "update storage.objects set metadata = '{}'::jsonb where bucket_id = 'brintellio-private-assets' and name = $1 returning name",
      [objectKey],
    ));
    const deletion = await asActor(actorA, () => database.query(
      "delete from storage.objects where bucket_id = 'brintellio-private-assets' and name = $1 returning name",
      [objectKey],
    ));
    expect(update.rows).toEqual([]);
    expect(deletion.rows).toEqual([]);
  });

  it("retries transient document failures and terminalizes expired final-attempt leases", async () => {
    const documentId = "c1000000-0000-4000-8000-000000000001";
    const imageId = "c2000000-0000-4000-8000-000000000002";
    const audioJobId = "c3000000-0000-4000-8000-000000000003";
    const documentJobId = "c4000000-0000-4000-8000-000000000004";
    const imageJobId = "c5000000-0000-4000-8000-000000000005";
    const leaseOwner = "c6000000-0000-4000-8000-000000000006";
    const expiredDocumentId = "c7000000-0000-4000-8000-000000000007";
    const expiredDocumentJobId = "c8000000-0000-4000-8000-000000000008";
    const releaseDocumentId = "c9000000-0000-4000-8000-000000000009";
    const releaseDocumentJobId = "ca000000-0000-4000-8000-00000000000a";
    await database.query(
      `insert into public.storage_assets (
         id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy,
         original_filename, declared_mime_type, expected_bytes, status
       ) values
         ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'document', 'private', 'retry.txt', 'text/plain', 16, 'processing'),
         ($5, $2, $3, 'cloudinary-images', 'approved-images', $6, 'image', 'public-approved', 'expired.png', 'image/png', 16, 'processing')`,
      [documentId, actorA, workspaceA, `${actorA}/${workspaceA}/${documentId}/retry.txt`, imageId, `${actorA}/${workspaceA}/${imageId}/expired.png`],
    );
    await database.query(
      `insert into public.storage_assets (
         id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy,
         original_filename, declared_mime_type, expected_bytes, status
       ) values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'document', 'private', 'expired.txt', 'text/plain', 16, 'processing')`,
      [expiredDocumentId, actorA, workspaceA, `${actorA}/${workspaceA}/${expiredDocumentId}/expired.txt`],
    );
    await database.query(
      `insert into public.storage_assets (
         id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy,
         original_filename, declared_mime_type, expected_bytes, status
       ) values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'document', 'private', 'release.txt', 'text/plain', 16, 'queued')`,
      [releaseDocumentId, actorA, workspaceA, `${actorA}/${workspaceA}/${releaseDocumentId}/release.txt`],
    );
    await database.query(
      `insert into public.storage_processing_jobs (id, owner_id, workspace_id, asset_id, job_type, processing_version, status, attempts, max_attempts, lease_owner, lease_expires_at)
       values ($1, $2, $3, $4, 'document_process', 'doc-v1', 'leased', 1, 3, $5, now() + interval '1 minute'),
         ($6, $2, $3, $7, 'image_process', 'image-v1', 'leased', 3, 3, $5, now() - interval '1 second')`,
      [documentJobId, actorA, workspaceA, documentId, leaseOwner, imageJobId, imageId],
    );
    await database.query(
      `insert into public.storage_processing_jobs (id, owner_id, workspace_id, asset_id, job_type, processing_version, status, attempts, max_attempts, lease_owner, lease_expires_at)
       values ($1, $2, $3, $4, 'document_process', 'doc-v1', 'leased', 3, 3, $5, now() - interval '1 second')`,
      [expiredDocumentJobId, actorA, workspaceA, expiredDocumentId, leaseOwner],
    );
    await database.query(
      `insert into public.storage_processing_jobs (id, owner_id, workspace_id, asset_id, job_type, processing_version, status, attempts, max_attempts, lease_owner, lease_expires_at)
       values ($1, $2, $3, $4, 'document_process', 'doc-v1', 'leased', 1, 3, $5, now() + interval '1 minute')`,
      [releaseDocumentJobId, actorA, workspaceA, releaseDocumentId, leaseOwner],
    );
    await database.query(
      `insert into public.audio_processing_jobs (
         id, owner_id, workspace_id, task, language, output_format, max_duration_ms,
         status, attempts, max_attempts, lease_owner, lease_expires_at
       ) values ($1, $2, $3, 'text_to_speech', 'en-US', 'audio/mpeg', 1000,
         'leased', 3, 3, $4, now() - interval '1 second')`,
      [audioJobId, actorA, workspaceA, leaseOwner],
    );

    await database.query("select public.retry_document_processing($1, $2, $3, $4, $5, 'MALWARE_SCAN_UNAVAILABLE')", [documentJobId, leaseOwner, actorA, workspaceA, documentId]);
    const retry = await database.query<{ status: string; attempts: number; lease_owner: string | null; available_at: string }>(
      "select status, attempts, lease_owner, available_at::text from public.storage_processing_jobs where id = $1", [documentJobId],
    );
    const queuedAsset = await database.query<{ status: string; failure_code: string }>(
      "select status, failure_code from public.storage_assets where id = $1", [documentId],
    );
    expect(retry.rows[0]).toMatchObject({ status: "retryable", attempts: 1, lease_owner: null });
    expect(Date.parse(retry.rows[0]!.available_at)).toBeGreaterThan(Date.now());
    expect(queuedAsset.rows[0]).toEqual({ status: "queued", failure_code: "MALWARE_SCAN_UNAVAILABLE" });

    const storageClaim = await database.query("select id from public.claim_storage_processing_job($1, 60)", [leaseOwner]);
    const documentClaim = await database.query("select id from public.claim_document_processing_job($1, 180)", [leaseOwner]);
    const audioClaim = await database.query("select id from public.claim_audio_processing_job($1, 60)", [leaseOwner]);
    expect(storageClaim.rows).toEqual([]);
    expect(documentClaim.rows).toEqual([]);
    expect(audioClaim.rows).toEqual([]);
    const terminal = await database.query<{ status: string; error_code: string | null; failure_code: string | null }>(`
      select job.status, job.error_code, asset.failure_code from public.storage_processing_jobs job
      join public.storage_assets asset on asset.id = job.asset_id where job.id = $1
    `, [imageJobId]);
    expect(terminal.rows[0]).toEqual({ status: "failed", error_code: "LEASE_EXPIRED_MAX_ATTEMPTS", failure_code: "LEASE_EXPIRED_MAX_ATTEMPTS" });
    expect((await database.query("select status, failure_code from public.audio_processing_jobs where id = $1", [audioJobId])).rows)
      .toEqual([{ status: "failed", failure_code: "LEASE_EXPIRED_MAX_ATTEMPTS" }]);
    expect((await database.query("select status, failure_code from public.storage_assets where id = $1", [documentId])).rows)
      .toEqual([{ status: "queued", failure_code: "MALWARE_SCAN_UNAVAILABLE" }]);
    expect((await database.query("select status, failure_code from public.storage_assets where id = $1", [expiredDocumentId])).rows)
      .toEqual([{ status: "failed", failure_code: "LEASE_EXPIRED_MAX_ATTEMPTS" }]);
    expect((await database.query("select status, error_code from public.storage_processing_jobs where id = $1", [expiredDocumentJobId])).rows)
      .toEqual([{ status: "failed", error_code: "LEASE_EXPIRED_MAX_ATTEMPTS" }]);
    await database.query("select public.release_document_processing_claim($1, $2, $3, $4, $5)", [releaseDocumentJobId, leaseOwner, actorA, workspaceA, releaseDocumentId]);
    expect((await database.query("select status, attempts, lease_owner from public.storage_processing_jobs where id = $1", [releaseDocumentJobId])).rows)
      .toEqual([{ status: "queued", attempts: 0, lease_owner: null }]);
    expect((await database.query("select status from public.storage_assets where id = $1", [releaseDocumentId])).rows)
      .toEqual([{ status: "queued" }]);
  });

  it("retries only the authenticated owner's failed document with a verified stored object", async () => {
    const retryAssetId = "cc000000-0000-4000-8000-00000000000c";
    const retryJobId = "cd000000-0000-4000-8000-00000000000d";
    const filename = "retry.txt";
    const objectKey = `${actorA}/${workspaceA}/${retryAssetId}/${filename}`;
    await database.query(
      `insert into public.storage_quota_limits (owner_id, workspace_id, max_bytes)
       values ($1, $2, 1000) on conflict (owner_id, workspace_id) do nothing`,
      [actorA, workspaceA],
    );
    await database.query(
      `insert into public.storage_assets (
         id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy,
         original_filename, declared_mime_type, expected_bytes, status
       ) values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'document', 'private', $5, 'text/plain', 16, 'pending_upload')`,
      [retryAssetId, actorA, workspaceA, objectKey, filename],
    );
    await database.query(
      `insert into public.storage_quota_reservations (asset_id, owner_id, workspace_id, reserved_bytes, expires_at)
       values ($1, $2, $3, 16, now() + interval '5 minutes')`,
      [retryAssetId, actorA, workspaceA],
    );
    await database.query("update public.storage_quota_limits set reserved_bytes = reserved_bytes + 16 where owner_id = $1 and workspace_id = $2", [actorA, workspaceA]);
    await database.query(
      "insert into storage.objects (bucket_id, name, metadata) values ('brintellio-private-assets', $1, '{\"size\":16,\"mimetype\":\"text/plain\"}')",
      [objectKey],
    );
    await database.query("update public.storage_assets set status = 'failed', failure_code = 'DOCUMENT_PROCESSING_FAILED', processing_version = 'document-v1:clamav-v1:utf8-v1' where id = $1", [retryAssetId]);
    await database.query(
      `insert into public.storage_processing_jobs (id, owner_id, workspace_id, asset_id, job_type, processing_version, status, attempts, max_attempts, error_code)
       values ($1, $2, $3, $4, 'document_process', 'document-v1', 'failed', 3, 3, 'DOCUMENT_PROCESSING_FAILED')`,
      [retryJobId, actorA, workspaceA, retryAssetId],
    );

    const foreign = await asActor(actorB, () => database.query("select id from public.retry_failed_document_processing($1)", [retryAssetId]));
    expect(foreign.rows).toEqual([]);
    const retried = await asActor(actorA, () => database.query<{ id: string; status: string }>(
      "select id, status from public.retry_failed_document_processing($1)", [retryAssetId],
    ));
    expect(retried.rows).toEqual([{ id: retryAssetId, status: "queued" }]);
    expect((await database.query("select status, attempts, max_attempts from public.storage_processing_jobs where id = $1", [retryJobId])).rows)
      .toEqual([{ status: "queued", attempts: 3, max_attempts: 4 }]);
    expect((await database.query("select status, failure_code from public.storage_assets where id = $1", [retryAssetId])).rows)
      .toEqual([{ status: "queued", failure_code: null }]);
    await database.query("update public.storage_processing_jobs set attempts = 5, max_attempts = 5, status = 'failed' where id = $1", [retryJobId]);
    await database.query("update public.storage_assets set status = 'failed' where id = $1", [retryAssetId]);
    const exhausted = await asActor(actorA, () => database.query("select id from public.retry_failed_document_processing($1)", [retryAssetId]));
    expect(exhausted.rows).toEqual([]);
  });

  it("rejects credit idempotency keys reused with different amounts", async () => {
    await database.query("select * from public.grant_usage_credits($1, 'user', $1, 'readiness.unit', 20, 'readiness-grant', 'source-a')", [actorA]);
    await expect(database.query(
      "select * from public.grant_usage_credits($1, 'user', $1, 'readiness.unit', 19, 'readiness-grant', 'source-a')", [actorA],
    )).rejects.toMatchObject({ code: "23505" });

    const reserved = await database.query<{ reservation_id: string }>(
      "select reservation_id from public.reserve_usage_credits($1, 'user', $1, 'readiness.unit', 5, 'readiness-reserve')", [actorA],
    );
    await expect(database.query(
      "select * from public.reserve_usage_credits($1, 'user', $1, 'readiness.unit', 4, 'readiness-reserve')", [actorA],
    )).rejects.toMatchObject({ code: "23505" });

    await database.query("select * from public.settle_usage_credits($1, $2, 2, 'readiness-settlement')", [actorA, reserved.rows[0]?.reservation_id]);
    await expect(database.query(
      "select * from public.settle_usage_credits($1, $2, 1, 'readiness-settlement')", [actorA, reserved.rows[0]?.reservation_id],
    )).rejects.toMatchObject({ code: "23505" });
    const settlement = await database.query<{ id: string }>(
      "select id from public.credit_ledger_entries where owner_id = $1 and idempotency_key = 'settlement:readiness-settlement'", [actorA],
    );
    const reversal = await database.query(
      "select * from public.reverse_usage_credits($1, $2, 1, 'readiness-reversal', 'source-b')", [actorA, settlement.rows[0]?.id],
    );
    expect(reversal.rows[0]).toEqual({ duplicate: false, available_units: 19 });
    const account = await database.query<{ available_units: number; spent_units: number }>(
      "select available_units, spent_units from public.credit_accounts where owner_id = $1 and unit = 'readiness.unit'", [actorA],
    );
    expect(account.rows[0]).toEqual({ available_units: 19, spent_units: 1 });
    await expect(database.query(
      "select * from public.reverse_usage_credits($1, $2, 2, 'readiness-reversal', 'source-b')", [actorA, settlement.rows[0]?.id],
    )).rejects.toMatchObject({ code: "23505" });
  });

  it("rejects AI result persistence without an actor identity", async () => {
    const requestId = "cb000000-0000-4000-8000-00000000000b";
    const result = {
      output: { text: "must not persist" }, requestFingerprint: "a".repeat(64),
      planReservationId: "cc000000-0000-4000-8000-00000000000c", event: { requestId },
    };
    await expect(database.query(
      "select public.save_ai_usage_result($1, $2, $3::jsonb)",
      [actorA, requestId, JSON.stringify(result)],
    )).rejects.toMatchObject({ code: "22023" });
  });

  it("cancels jobs, erases private records and files, and retains only policy-approved billing data", async () => {
    const orderId = "80000000-0000-4000-8000-000000000008";
    const expiredOrderId = "81000000-0000-4000-8000-000000000008";
    const refundId = "90000000-0000-4000-8000-000000000009";
    const jobId = "a0000000-0000-4000-8000-00000000000a";
    const storageJobId = "b0000000-0000-4000-8000-00000000000b";
    const activeJobId = "f0000000-0000-4000-8000-00000000000f";
    const activeStorageJobId = "a1000000-0000-4000-8000-00000000000a";
    const request = await asActor(actorB, () => database.query<{ request_id: string; request_status: string }>(
      "select * from public.request_account_deletion()",
    ));
    const requestId = request.rows[0]?.request_id ?? "";
    const workerId = "c0000000-0000-4000-8000-00000000000c";
    const resumedWorkerId = "e0000000-0000-4000-8000-00000000000e";
    const billingWorkerId = "b1000000-0000-4000-8000-00000000000b";

    await expect(database.query("delete from auth.users where id = $1", [actorB]))
      .rejects.toMatchObject({ message: "ACCOUNT_DELETION_WORKFLOW_REQUIRED" });

    await database.query(
      `insert into public.background_jobs (id, owner_id, workspace_id, job_type, input_ref, idempotency_key, timeout_seconds)
       values ($1, $2, $3, 'research', '{"private":"query"}', 'account-delete', 60)`,
      [jobId, actorB, workspaceB],
    );
    await database.query(
      `insert into public.background_jobs (id, owner_id, workspace_id, job_type, input_ref, status, idempotency_key, timeout_seconds, lease_owner, lease_expires_at, started_at)
       values ($1, $2, $3, 'research', '{"private":"active query"}', 'running', 'account-delete-active', 600, $4, now() + interval '1 hour', now())`,
      [activeJobId, actorB, workspaceB, workerId],
    );
    await database.query(
      `insert into public.background_job_schedules (owner_id, workspace_id, job_type, schedule_key, input_ref, interval_seconds, next_run_at)
       values ($1, $2, 'research', 'account-delete', '{"private":"schedule"}', 60, now())`,
      [actorB, workspaceB],
    );
    await database.query(
      `insert into public.storage_processing_jobs (id, owner_id, workspace_id, asset_id, job_type, processing_version)
       values ($1, $2, $3, $4, 'audio_process', 'audio-v1')`,
      [storageJobId, actorB, workspaceB, audioAssetB],
    );
    await database.query(
      `insert into public.storage_processing_jobs (id, owner_id, workspace_id, asset_id, job_type, processing_version, status, lease_owner, lease_expires_at)
       values ($1, $2, $3, $4, 'image_process', 'image-v1', 'leased', $5, now() + interval '1 hour')`,
      [activeStorageJobId, actorB, workspaceB, audioAssetB, workerId],
    );
    await database.query(
      `insert into public.ai_usage_reservations (owner_id, workspace_id, request_id, key_mode, user_reserved_micros_usd, workspace_reserved_micros_usd, status)
       values ($1, $2, 'd0000000-0000-4000-8000-00000000000d', 'platform', 0, 0, 'reserved')`,
      [actorB, workspaceB],
    );
    const collection = await database.query<{ id: string }>(
      "insert into public.personal_collections (owner_id, name) values ($1, 'Private collection') returning id",
      [actorB],
    );
    await database.query(
      `insert into public.personal_annotations (owner_id, workspace_id, kind, body, resource_type, resource_id, collection_id)
       values ($1, $2, 'note', 'Private annotation', 'document', $3, $4)`,
      [actorB, workspaceB, audioAssetB, collection.rows[0]?.id],
    );
    await database.query(
      `insert into public.personal_saved_items (owner_id, workspace_id, resource_type, resource_id, resource_title, collection_id)
       values ($1, $2, 'document', $3, 'Private saved item', $4)`,
      [actorB, workspaceB, audioAssetB, collection.rows[0]?.id],
    );
    const alert = await database.query<{ id: string }>(
      "insert into public.content_alerts (owner_id, workspace_id, name) values ($1, $2, 'Private alert') returning id",
      [actorB, workspaceB],
    );
    await database.query(
      "insert into public.content_alert_history (owner_id, workspace_id, alert_id, message) values ($1, $2, $3, 'Private alert history')",
      [actorB, workspaceB, alert.rows[0]?.id],
    );
    await database.query(
      `insert into public.ai_byok_credentials (owner_id, provider_id, ciphertext, key_version, credential_version, status)
       values ($1, 'test.provider', 'encrypted-test-secret', 1, 1, 'active')`,
      [actorB],
    );
    await database.query(
      `insert into public.document_sections (owner_id, workspace_id, asset_id, content_hash, processing_version, section_number, page_start, page_end, text_content)
       values ($1, $2, $3, repeat('e', 64), 'doc-v1', 0, 1, 1, 'Private extracted text')`,
      [actorB, workspaceB, audioAssetB],
    );
    await database.query(
      `insert into public.credit_ledger_entries (owner_id, scope_kind, scope_id, unit, entry_type, units_delta, idempotency_key, source_ref)
       values ($1, 'user', $1, 'ai.request', 'grant', 5, 'account-delete', 'private-user-reference')`,
      [actorB],
    );
    await database.query(
      `insert into public.polar_orders (order_id, owner_id, status, amount, tax_amount, currency, provider_modified_at)
       values ($1, $2, 'paid', 1000, 100, 'usd', now())`,
      [orderId, actorB],
    );
    await database.query(
      `insert into public.polar_orders (order_id, owner_id, status, amount, tax_amount, currency, provider_modified_at)
       values ($1, $2, 'paid', 250, 25, 'usd', now() - interval '60 days')`,
      [expiredOrderId, actorB],
    );
    await database.query(
      `insert into public.polar_refund_records (refund_id, order_id, owner_id, status, amount, tax_amount, currency, provider_modified_at)
       values ($1, $2, $3, 'succeeded', 500, 50, 'usd', now())`,
      [refundId, orderId, actorB],
    );
    await database.query(
      "insert into public.polar_webhook_events (event_id, event_type, api_version, external_customer_id, provider_event_at) values ('account-delete-event', 'order.paid', 'v1', $1, now())",
      [actorB],
    );

    const claimed = await database.query<{ id: string; owner_id: string; phase: string }>(
      "select id, owner_id, phase from public.claim_account_deletion_request($1)", [workerId],
    );
    expect(claimed.rows).toEqual([{ id: requestId, owner_id: actorB, phase: "quiesce" }]);
    expect((await database.query("select public.prepare_account_deletion($1, $2) as ready", [requestId, workerId])).rows)
      .toEqual([{ ready: false }]);
    expect((await database.query("select status, cancellation_requested from public.background_jobs where id = $1", [activeJobId])).rows)
      .toEqual([{ status: "running", cancellation_requested: true }]);
    await database.query("select public.defer_account_deletion_request($1, $2, 10)", [requestId, workerId]);
    await database.query("update public.account_deletion_requests set available_at = now() where id = $1", [requestId]);
    await database.query("update public.background_jobs set lease_expires_at = now() - interval '1 second' where id = $1", [activeJobId]);
    await database.query("update public.storage_processing_jobs set lease_expires_at = now() - interval '1 second' where id = $1", [activeStorageJobId]);
    expect((await database.query("select id from public.claim_account_deletion_request($1)", [resumedWorkerId])).rows)
      .toEqual([{ id: requestId }]);
    expect((await database.query("select public.prepare_account_deletion($1, $2) as ready", [requestId, resumedWorkerId])).rows)
      .toEqual([{ ready: true }]);
    expect((await database.query("select id from public.background_jobs where id = $1", [jobId])).rows).toEqual([]);
    expect((await database.query("select id from public.storage_processing_jobs where id = $1", [storageJobId])).rows).toEqual([]);
    expect((await database.query("select id from public.background_jobs where id = $1", [activeJobId])).rows).toEqual([]);
    expect((await database.query("select id from public.storage_processing_jobs where id = $1", [activeStorageJobId])).rows).toEqual([]);

    expect((await database.query("select public.set_account_deletion_phase($1, $2, 'retain_billing') as updated", [requestId, resumedWorkerId])).rows)
      .toEqual([{ updated: true }]);
    await expect(database.query("select public.retain_account_billing_for_deletion($1, $2)", [requestId, resumedWorkerId]))
      .rejects.toMatchObject({ message: "BILLING_RETENTION_POLICY_REQUIRED" });
    expect((await database.query("select public.fail_account_deletion_request($1, $2, 'BILLING_RETENTION_POLICY_REQUIRED', 60) as status", [requestId, resumedWorkerId])).rows)
      .toEqual([{ status: "requires_review" }]);
    await database.query(
      "update public.account_deletion_billing_policy set retention_days = 30, retention_basis = 'configured legal retention', updated_at = now() where singleton_id = 1",
    );
    expect((await database.query("select public.resume_account_deletion_request($1) as resumed", [requestId])).rows).toEqual([{ resumed: true }]);
    expect((await database.query("select id from public.claim_account_deletion_request($1)", [billingWorkerId])).rows)
      .toEqual([{ id: requestId }]);
    expect((await database.query("select public.retain_account_billing_for_deletion($1, $2) as count", [requestId, billingWorkerId])).rows)
      .toEqual([{ count: 2 }]);
    await database.query("select public.set_account_deletion_phase($1, $2, 'purge_private_data')", [requestId, billingWorkerId]);
    await database.query("select set_config('request.jwt.claim.role', 'service_role', false)");
    await database.query("select public.purge_account_private_records($1, $2)", [requestId, billingWorkerId]);
    await database.query("select public.set_account_deletion_phase($1, $2, 'delete_auth')", [requestId, billingWorkerId]);
    await database.query("update auth.users set raw_app_meta_data = '{\"account_deletion_pending\":true}' where id = $1", [actorB]);
    await database.query("delete from auth.users where id = $1", [actorB]);
    await database.query("select public.set_account_deletion_phase($1, $2, 'delete_storage')", [requestId, billingWorkerId]);
    await database.query("delete from storage.objects where name = $1", [`${actorB}/${workspaceB}/${audioAssetB}/audio.mp3`]);
    await database.query("select public.complete_account_deletion_request($1, $2)", [requestId, billingWorkerId]);

    expect((await database.query("select status, owner_id, retained_billing_records from public.account_deletion_requests where id = $1", [requestId])).rows)
      .toEqual([{ status: "completed", owner_id: null, retained_billing_records: 2 }]);
    expect((await database.query("select id from auth.users where id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select id from public.personal_workspaces where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select id from public.projects where id = $1", [projectB])).rows).toEqual([]);
    expect((await database.query("select id from public.storage_assets where id = $1", [audioAssetB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.ai_usage_reservations where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.ai_byok_credentials where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.ai_feature_workflows where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.ai_assistant_conversations where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.personal_annotations where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.personal_saved_items where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.content_alert_history where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.document_sections where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select owner_id from public.credit_ledger_entries where owner_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select order_id from public.polar_orders where order_id = $1", [orderId])).rows).toEqual([]);
    expect((await database.query("select order_id from public.polar_orders where order_id = $1", [expiredOrderId])).rows).toEqual([]);
    expect((await database.query("select refund_id from public.polar_refund_records where refund_id = $1", [refundId])).rows).toEqual([]);
    expect((await database.query("select event_id from public.polar_webhook_events where external_customer_id = $1", [actorB])).rows).toEqual([]);
    expect((await database.query("select source_kind, amount, tax_amount, currency from public.account_deletion_retained_billing_records where request_id = $1 order by source_kind", [requestId])).rows)
      .toEqual([
        { source_kind: "order", amount: 1000, tax_amount: 100, currency: "usd" },
        { source_kind: "refund", amount: 500, tax_amount: 50, currency: "usd" },
      ]);
    await database.query("update public.account_deletion_retained_billing_records set retain_until = now() - interval '1 second' where request_id = $1", [requestId]);
    expect((await database.query("select public.purge_expired_account_deletion_billing_records() as deleted")).rows).toEqual([{ deleted: 2 }]);
    expect((await database.query("select id from public.account_deletion_retained_billing_records where request_id = $1", [requestId])).rows).toEqual([]);
    expect((await database.query("select id from storage.objects where bucket_id = 'brintellio-private-assets' and name like $1", [`${actorB}/%`])).rows).toEqual([]);
    const ownerTables = await database.query<{ table_name: string }>(`
      select distinct table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'owner_id' and udt_name = 'uuid'
      order by table_name
    `);
    for (const { table_name } of ownerTables.rows) {
      const rows = await database.query<{ count: number }>(
        `select count(*)::integer as count from public."${table_name.replaceAll('"', '""')}" where owner_id = $1`,
        [actorB],
      );
      expect(rows.rows[0]?.count, `rows remain for deleted account in ${table_name}`).toBe(0);
    }
  });
});
