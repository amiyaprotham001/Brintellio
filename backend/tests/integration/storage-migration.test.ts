import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const actorA = "10000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";
const assetA = "30000000-0000-4000-8000-000000000003";

describe("private storage migration", () => {
  const database = new PGlite();
  let workspaceA = "";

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
    const workspaceMigration = await readFile(new URL("../../../supabase/migrations/20261211170000_personal_workspaces_and_projects.sql", import.meta.url), "utf8");
    await database.exec(workspaceMigration);
    const storageMigration = await readFile(new URL("../../../supabase/migrations/20261216090000_private_storage_and_processing.sql", import.meta.url), "utf8");
    await database.exec(storageMigration);
    const knowledgeMigration = await readFile(new URL("../../../supabase/migrations/20261216110000_personal_library_and_annotations.sql", import.meta.url), "utf8");
    await database.exec(knowledgeMigration);
    const billingMigration = await readFile(new URL("../../../supabase/migrations/20261216150000_billing_entitlements_credits_ads.sql", import.meta.url), "utf8");
    await database.exec(billingMigration);
    const processingCommitMigration = await readFile(new URL("../../../supabase/migrations/20261221130000_document_processing_commit.sql", import.meta.url), "utf8");
    await database.exec(processingCommitMigration);
    await database.exec(`
      insert into public.billing_plan_catalog (plan_id, version, enabled, is_paid, is_free, ads_eligible)
      values ('free-storage-test', 1, true, false, true, false);
      update public.billing_platform_settings set free_plan_id = 'free-storage-test' where singleton_id = 1;
      insert into public.billing_account_state (owner_id, plan_id, status) values ('${actorA}', 'free-storage-test', 'free');
      insert into public.billing_plan_limits (plan_id, limit_key, scope_kind, unit, window_kind, limit_value)
      values ('free-storage-test', 'storage.bytes', 'workspace', 'byte', 'lifetime', 80);
    `);
    const row = await database.query<{ id: string }>("select id from public.personal_workspaces where owner_id = $1", [actorA]);
    workspaceA = row.rows[0]?.id ?? "";
    await database.query("insert into public.storage_quota_limits (owner_id, workspace_id, max_bytes) values ($1, $2, 100)", [actorA, workspaceA]);
  });

  afterAll(async () => {
    await database.close();
  });

  async function asActor<T>(actorId: string, work: () => Promise<T>): Promise<T> {
    await database.exec("set role authenticated");
    await database.query("select set_config('request.jwt.claim.sub', $1, false)", [actorId]);
    try { return await work(); }
    finally {
      await database.exec("reset role");
      await database.query("select set_config('request.jwt.claim.sub', '', false)");
    }
  }

  it("applies the private bucket, owner-scoped metadata policies, and no direct client object insert policy", async () => {
    const bucket = await database.query<{ public: boolean; file_size_limit: number }>(
      "select public, file_size_limit from storage.buckets where id = 'brintellio-private-assets'",
    );
    expect(bucket.rows[0]).toEqual({ public: false, file_size_limit: 26214400 });
    const policies = await database.query<{ policyname: string; cmd: string }>(
      "select policyname, cmd from pg_policies where schemaname = 'storage' and tablename = 'objects'",
    );
    expect(policies.rows.map((row) => row.cmd)).not.toContain("INSERT");
    expect(policies.rows.map((row) => row.cmd)).not.toContain("DELETE");
    expect(policies.rows.map((row) => row.cmd)).toContain("SELECT");
    const rls = await database.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where oid = 'storage.objects'::regclass");
    expect(rls.rows[0]?.relrowsecurity).toBe(true);
    const functionAccess = await database.query<{ anonymous_can_commit: boolean; worker_can_commit: boolean }>(
      `select has_function_privilege('anon', 'public.complete_document_processing(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb,jsonb,jsonb)', 'execute') as anonymous_can_commit,
        has_function_privilege('service_role', 'public.complete_document_processing(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb,jsonb,jsonb)', 'execute') as worker_can_commit`,
    );
    expect(functionAccess.rows[0]).toEqual({ anonymous_can_commit: false, worker_can_commit: true });
    await expect(asActor(actorA, () => database.query(
      "insert into storage.objects (bucket_id, name, metadata) values ('brintellio-private-assets', $1, '{\"size\":1}')",
      [`${actorA}/${workspaceA}/${assetA}/direct.txt`],
    ))).rejects.toMatchObject({ code: "42501" });
    const pipelineTables = await database.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' and table_name in ('document_pages', 'document_sections', 'document_processing_cache', 'audio_processing_jobs', 'audio_transcripts')",
    );
    expect(pipelineTables.rows.map((row) => row.table_name).sort()).toEqual([
      "audio_processing_jobs", "audio_transcripts", "document_pages", "document_processing_cache", "document_sections",
    ]);
  });

  it("reserves quota atomically, rejects oversubscription, consumes reservation, and isolates metadata", async () => {
    const created = await asActor(actorA, () => database.query<{ object_key: string }>(
      "select object_key from public.create_storage_asset($1, $2, 'document', 'note.txt', 'text/plain', 70)",
      [assetA, workspaceA],
    ));
    expect(created.rows[0]?.object_key).toBe(`${actorA}/${workspaceA}/${assetA}/note.txt`);
    await expect(asActor(actorA, () => database.query(
      "select * from public.create_storage_asset($1, $2, 'document', 'other.txt', 'text/plain', 40)",
      ["40000000-0000-4000-8000-000000000004", workspaceA],
    ))).rejects.toMatchObject({ code: "P0001" });

    await database.exec("set role service_role");
    await database.query("insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3::jsonb)", ["brintellio-private-assets", created.rows[0]?.object_key, JSON.stringify({ size: 50, mimetype: "text/plain" })]);
    await database.exec("reset role");
    const quota = await database.query<{ used_bytes: number; reserved_bytes: number }>(
      "select used_bytes, reserved_bytes from public.storage_quota_limits where owner_id = $1 and workspace_id = $2", [actorA, workspaceA],
    );
    expect(quota.rows[0]).toEqual({ used_bytes: 50, reserved_bytes: 0 });

    await database.query("update public.storage_quota_limits set max_bytes = 100 where owner_id = $1 and workspace_id = $2", [actorA, workspaceA]);
    await expect(asActor(actorA, () => database.query(
      "select * from public.create_storage_asset($1, $2, 'document', 'over-plan.txt', 'text/plain', 40)",
      ["90000000-0000-4000-8000-000000000009", workspaceA],
    ))).rejects.toMatchObject({ code: "P0001" });

    const foreignRead = await asActor(actorB, () => database.query("select id from public.storage_assets where id = $1", [assetA]));
    expect(foreignRead.rows).toEqual([]);
  });

  it("rejects object size over the reservation and decrements usage on service deletion", async () => {
    const nextAsset = "50000000-0000-4000-8000-000000000005";
    const created = await asActor(actorA, () => database.query<{ object_key: string }>(
      "select object_key from public.create_storage_asset($1, $2, 'document', 'next.txt', 'text/plain', 20)",
      [nextAsset, workspaceA],
    ));
    await database.exec("set role service_role");
    await expect(database.query("insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3::jsonb)", [
      "brintellio-private-assets", created.rows[0]?.object_key, JSON.stringify({ size: 21, mimetype: "text/plain" }),
    ])).rejects.toMatchObject({ code: "22023" });
    await database.query("delete from storage.objects where bucket_id = $1 and name = $2", ["brintellio-private-assets", `${actorA}/${workspaceA}/${assetA}/note.txt`]);
    await database.exec("reset role");
    const quota = await database.query<{ used_bytes: number; reserved_bytes: number }>(
      "select used_bytes, reserved_bytes from public.storage_quota_limits where owner_id = $1 and workspace_id = $2", [actorA, workspaceA],
    );
    expect(quota.rows[0]).toEqual({ used_bytes: 0, reserved_bytes: 20 });
  });

  it("persists owner-scoped collections, saved documents, annotations, and search results", async () => {
    await database.query(`insert into public.storage_assets
      (id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy, original_filename,
       declared_mime_type, expected_bytes, actual_bytes, status)
      values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'document', 'private',
       'research notes.txt', 'text/plain', 100, 100, 'ready')`, [actorA, actorA, workspaceA, `${actorA}/${workspaceA}/${actorA}/research.txt`]);
    await database.query(`insert into public.document_sections
      (owner_id, workspace_id, asset_id, content_hash, processing_version, section_number, page_start, page_end, text_content)
      values ($1, $2, $3, repeat('a', 64), 'doc-v1', 0, 1, 1, 'Research notes contain a verified persistence example.')`, [actorA, workspaceA, actorA]);
    const result = await asActor(actorA, async () => {
      const collection = await database.query<{ id: string }>(
        "insert into public.personal_collections (owner_id, name) values ($1, 'Reading') returning id", [actorA],
      );
      await database.query(`insert into public.personal_saved_items
        (owner_id, workspace_id, resource_type, resource_id, resource_title, collection_id)
        values ($1, $2, 'document', $3, 'research notes.txt', $4)`, [actorA, workspaceA, actorA, collection.rows[0]?.id]);
      const annotation = await database.query<{ id: string }>(`insert into public.personal_annotations
        (owner_id, workspace_id, kind, body, resource_type, resource_id)
        values ($1, $2, 'note', 'Check this passage', 'document', $3) returning id`, [actorA, workspaceA, actorA]);
      const search = await database.query<{ asset_id: string }>(
        "select asset_id from public.search_owned_documents('persistence example')", [],
      );
      return { collectionId: collection.rows[0]?.id, annotationId: annotation.rows[0]?.id, search: search.rows };
    });
    expect(result.collectionId).toBeTruthy();
    expect(result.annotationId).toBeTruthy();
    expect(result.search).toEqual([{ asset_id: actorA }]);

    const otherOwner = await asActor(actorB, async () => {
      const [collections, saved, notes, search] = await Promise.all([
        database.query("select id from public.personal_collections"),
        database.query("select id from public.personal_saved_items"),
        database.query("select id from public.personal_annotations"),
        database.query("select asset_id from public.search_owned_documents('persistence example')"),
      ]);
      return [collections.rows, saved.rows, notes.rows, search.rows];
    });
    expect(otherOwner).toEqual([[], [], [], []]);
  });

  it("commits extracted pages and chunks atomically only under the active storage-job lease", async () => {
    const assetId = "60000000-0000-4000-8000-000000000006";
    const jobId = "70000000-0000-4000-8000-000000000007";
    const workerId = "80000000-0000-4000-8000-000000000008";
    await database.query(`insert into public.storage_assets
      (id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy, original_filename,
       declared_mime_type, expected_bytes, actual_bytes, status, processing_version)
      values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, 'document', 'private',
       'evidence.txt', 'text/plain', 32, 32, 'queued', 'document-v1')`, [assetId, actorA, workspaceA, `${actorA}/${workspaceA}/${assetId}/evidence.txt`]);
    await database.query(`insert into public.storage_processing_jobs
      (id, owner_id, workspace_id, asset_id, job_type, processing_version, status, lease_owner, lease_expires_at)
      values ($1, $2, $3, $4, 'document_process', 'document-v1', 'leased', $5, now() + interval '1 minute')`, [jobId, actorA, workspaceA, assetId, workerId]);
    const pages = [{ pageNumber: 1, text: "The approved document states revenue increased by twelve percent." }];
    const sections = [{ sectionNumber: 0, pageStart: 1, pageEnd: 1, text: pages[0]!.text }];
    await database.exec("set role service_role");
    await database.query("select public.start_document_processing($1, $2, $3, $4)", [jobId, workerId, actorA, assetId]);
    await database.query(`select public.complete_document_processing($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, null::jsonb)`, [
      jobId, workerId, actorA, workspaceA, assetId, "b".repeat(64), "text/plain", "document-v1:scanner-v1:extractor-v1", JSON.stringify(pages), JSON.stringify(sections),
    ]);
    await database.exec("reset role");

    const asset = await database.query<{ status: string; processing_version: string }>("select status, processing_version from public.storage_assets where id = $1", [assetId]);
    expect(asset.rows).toEqual([{ status: "ready", processing_version: "document-v1:scanner-v1:extractor-v1" }]);
    const indexed = await database.query<{ text_content: string; page_start: number }>("select text_content, page_start from public.document_sections where asset_id = $1", [assetId]);
    expect(indexed.rows).toEqual([{ text_content: pages[0]!.text, page_start: 1 }]);
    const match = await database.query<{ asset_id: string }>("select asset_id from public.document_sections where to_tsvector('simple', text_content) @@ plainto_tsquery('simple', 'revenue twelve') and owner_id = $1 and workspace_id = $2", [actorA, workspaceA]);
    expect(match.rows).toEqual([{ asset_id: assetId }]);
    const completedJob = await database.query<{ status: string; lease_owner: string | null }>("select status, lease_owner from public.storage_processing_jobs where id = $1", [jobId]);
    expect(completedJob.rows).toEqual([{ status: "succeeded", lease_owner: null }]);
  });

  it("claims and renews document jobs without stealing image, audio, or deletion work", async () => {
    const imageAsset = "91000000-0000-4000-8000-000000000001";
    const documentAsset = "92000000-0000-4000-8000-000000000002";
    const imageJob = "93000000-0000-4000-8000-000000000003";
    const documentJob = "94000000-0000-4000-8000-000000000004";
    const workerId = "95000000-0000-4000-8000-000000000005";
    for (const [id, kind, mime] of [[imageAsset, "image", "image/png"], [documentAsset, "document", "application/pdf"]] as const) {
      await database.query(`insert into public.storage_assets
        (id, owner_id, workspace_id, provider_id, bucket, object_key, kind, privacy, original_filename, declared_mime_type, expected_bytes, status)
        values ($1, $2, $3, 'supabase-storage', 'brintellio-private-assets', $4, $5, 'private', 'asset.bin', $6, 8, 'queued')`,
      [id, actorA, workspaceA, `${actorA}/${workspaceA}/${id}/asset.bin`, kind, mime]);
    }
    await database.query(`insert into public.storage_processing_jobs
      (id, owner_id, workspace_id, asset_id, job_type, processing_version, status)
      values ($1, $2, $3, $4, 'image_process', 'image-v1', 'queued'), ($5, $2, $3, $6, 'document_process', 'document-v1', 'queued')`,
    [imageJob, actorA, workspaceA, imageAsset, documentJob, documentAsset]);
    await database.exec("set role service_role");
    const claimed = await database.query<{ id: string; job_type: string; lease_owner: string }>(
      "select id, job_type, lease_owner from public.claim_document_processing_job($1, 180)", [workerId],
    );
    expect(claimed.rows).toEqual([{ id: documentJob, job_type: "document_process", lease_owner: workerId }]);
    const renewed = await database.query<{ active: boolean }>(
      "select public.renew_document_processing_job($1, $2, 180) as active", [documentJob, workerId],
    );
    expect(renewed.rows).toEqual([{ active: true }]);
    await database.exec("reset role");
    const untouchedImage = await database.query<{ status: string }>("select status from public.storage_processing_jobs where id = $1", [imageJob]);
    expect(untouchedImage.rows).toEqual([{ status: "queued" }]);
  });
});
