import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const actorA = "10000000-0000-4000-8000-000000000001";
const actorB = "20000000-0000-4000-8000-000000000002";

describe("existing personal workspace/project migration", () => {
  const database = new PGlite();
  let workspaceA = "";
  let workspaceB = "";

  beforeAll(async () => {
    await database.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid
        language sql stable
        as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to anon, authenticated;
      insert into auth.users (id) values ('${actorA}');
    `);

    const migration = await readFile(new URL("../../../supabase/migrations/20261211170000_personal_workspaces_and_projects.sql", import.meta.url), "utf8");
    await database.exec(migration);
    await database.query("insert into auth.users (id) values ($1)", [actorB]);

    const rows = await database.query<{ owner_id: string; id: string }>(
      "select owner_id, id from public.personal_workspaces order by owner_id",
    );
    workspaceA = rows.rows.find((row) => row.owner_id === actorA)?.id ?? "";
    workspaceB = rows.rows.find((row) => row.owner_id === actorB)?.id ?? "";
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

  it("applies the existing migration, backfills current users, and triggers future personal workspaces", () => {
    expect(workspaceA).toMatch(/^[0-9a-f-]{36}$/i);
    expect(workspaceB).toMatch(/^[0-9a-f-]{36}$/i);
    expect(workspaceA).not.toBe(workspaceB);
  });

  it("enforces the unique owner constraint, bounded fields, and update timestamps", async () => {
    await expect(database.query("insert into public.personal_workspaces (owner_id) values ($1)", [actorA]))
      .rejects.toMatchObject({ code: "23505" });
    await expect(database.query("insert into public.projects (workspace_id, name) values ($1, '   ')", [workspaceA]))
      .rejects.toMatchObject({ code: "23514" });

    const seeded = await database.query<{ id: string; created_at: Date; updated_at: Date }>(
      "insert into public.projects (workspace_id, name, updated_at) values ($1, 'Timestamp check', '2000-01-01T00:00:00Z') returning id, created_at, updated_at",
      [workspaceA],
    );
    const id = seeded.rows[0]?.id;
    const changed = await database.query<{ created_at: Date; updated_at: Date }>(
      "update public.projects set name = 'Timestamp updated' where id = $1 returning created_at, updated_at",
      [id],
    );
    expect(changed.rows[0]?.created_at).toEqual(seeded.rows[0]?.created_at);
    expect(changed.rows[0]?.updated_at.getTime()).toBeGreaterThan(new Date("2000-01-01T00:00:00Z").getTime());
  });

  it("enforces workspace and project tenant isolation for authenticated roles", async () => {
    const owned = await asActor(actorA, () => database.query<{ id: string }>(
      "select id from public.personal_workspaces order by id",
    ));
    expect(owned.rows).toEqual([{ id: workspaceA }]);

    await expect(asActor(actorA, () => database.query(
      "update public.personal_workspaces set owner_id = $2 where id = $1",
      [workspaceA, actorB],
    ))).rejects.toMatchObject({ code: "42501" });

    const created = await asActor(actorA, () => database.query<{ id: string }>(
      "insert into public.projects (workspace_id, name) values ($1, 'A project') returning id",
      [workspaceA],
    ));
    const projectId = created.rows[0]?.id;
    expect(projectId).toMatch(/^[0-9a-f-]{36}$/i);

    const foreignRead = await asActor(actorB, () => database.query<{ id: string }>(
      "select id from public.projects where id = $1",
      [projectId],
    ));
    expect(foreignRead.rows).toEqual([]);

    await expect(asActor(actorB, () => database.query(
      "insert into public.projects (workspace_id, name) values ($1, 'Foreign project')",
      [workspaceA],
    ))).rejects.toMatchObject({ code: "42501" });

    const foreignUpdate = await asActor(actorB, () => database.query<{ id: string }>(
      "update public.projects set name = 'Stolen' where id = $1 returning id",
      [projectId],
    ));
    const foreignDelete = await asActor(actorB, () => database.query<{ id: string }>(
      "delete from public.projects where id = $1 returning id",
      [projectId],
    ));
    expect(foreignUpdate.rows).toEqual([]);
    expect(foreignDelete.rows).toEqual([]);
  });

  it("rejects anonymous table access and preserves the workspace cascade", async () => {
    await database.exec("set role anon");
    await expect(database.query("select id from public.personal_workspaces")).rejects.toMatchObject({ code: "42501" });
    await database.exec("reset role");

    const created = await database.query<{ id: string }>(
      "insert into public.projects (workspace_id, name) values ($1, 'Cascade target') returning id",
      [workspaceA],
    );
    await database.query("delete from public.personal_workspaces where id = $1", [workspaceA]);
    const remaining = await database.query<{ id: string }>("select id from public.projects where id = $1", [created.rows[0]?.id]);
    expect(remaining.rows).toEqual([]);

    await database.query("delete from auth.users where id = $1", [actorB]);
    const deletedOwnerWorkspace = await database.query<{ id: string }>(
      "select id from public.personal_workspaces where id = $1",
      [workspaceB],
    );
    expect(deletedOwnerWorkspace.rows).toEqual([]);
  });
});
