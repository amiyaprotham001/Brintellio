# Database Schema Ownership

## Evidence and Ownership Map

The checked-in migration history contains exactly one SQL migration: `supabase/migrations/20261211170000_personal_workspaces_and_projects.sql`. No migration was added for this phase: the existing schema already supports the profile representation and personal workspace/project workflows present in the repository. No ORM or competing migration history was introduced.

| Object | Owner/source of truth | Existing structure and relations | Authorization |
|---|---|---|---|
| `auth.users` | Supabase Auth-managed schema | User UUID identity. Not a product-owned table and not modified by the checked-in migration. | Supabase Auth controls access. Do not create a shadow user table. |
| `auth.users.user_metadata.full_name` | Supabase Auth user profile metadata | Existing auth actions update `full_name`; this is user-editable metadata, not an authorization claim. There is no `public.profiles` table. | Read as display/profile data only; never use it for roles, tenant ownership or privileges. |
| `public.personal_workspaces` | Existing Supabase migration | One UUID workspace per owner, `owner_id` unique and FK to `auth.users(id) ON DELETE CASCADE`; default name, optional bounded description, UTC-capable `timestamptz` timestamps. An auth-user trigger creates one and the migration backfills current users. | RLS restricts select/update to `owner_id = auth.uid()`. Update checks the owner again. No authenticated insert/delete grant. |
| `public.projects` | Existing Supabase migration | UUID project with FK `workspace_id` to `personal_workspaces(id) ON DELETE CASCADE`; bounded non-empty name, optional bounded description and `timestamptz` timestamps. Composite index `(workspace_id, updated_at DESC, id DESC)`. | RLS allows CRUD only where the referenced workspace owner equals `auth.uid()`; update checks both old/new row scope. |

There are no `profiles`, teams, workspace membership, roles, admin, research, document, activity, task/job, usage, billing or audit tables in the migration history. Those objects must not be treated as persisted or authorized capabilities. There is no separate timestamp migration or ORM schema.

## Migration Review

The existing migration was reviewed in full. It uses UUID primary keys, an owner uniqueness constraint, foreign keys with deliberate cascade deletion, field checks, a project listing index, RLS enabled on both product tables, owner-derived policies, safe `timestamptz` defaults, update timestamp triggers, a fixed empty `search_path` for trigger functions, and a restricted `SECURITY DEFINER` auth-user trigger. The project FK intentionally removes projects when the personal workspace is deleted; the auth-user FK removes that user's workspace and its projects. There is no user-facing workspace delete operation.

Do not rerun this SQL by hand or edit the live database outside the single migration chain. `CREATE TABLE IF NOT EXISTS` does not reconcile a divergent existing table, and policy/trigger creation is a one-time migration, not an idempotent repair procedure. The Supabase CLI, a local PostgreSQL service, live migration ledger and remote project configuration were unavailable in this checkout; whether the migration is applied in any hosted project remains unverified. Do not apply it to a live project without an owner-approved environment and release operation.

## RLS Verification

`backend/tests/integration/migration.test.ts` executes the exact existing migration using PGlite, a real PostgreSQL WASM engine. It provides a minimal `auth.users`, `auth.uid()` backed by the Supabase JWT subject setting, and Supabase-style `anon`/`authenticated` roles. It exercises migration backfill/trigger behavior, owner uniqueness and field checks, timestamp updates, owner visibility, project insert policy, cross-user read/update/delete isolation, denied foreign inserts, anonymous table denial, workspace cascade and auth-user cascade deletion. This verifies SQL policy behavior against PostgreSQL semantics in an isolated in-memory database. It is not a connection to Supabase and does not establish the migration's hosted status or live Auth/JWT behavior.

## Backups and Recovery

No hosted backup plan, retention period or recovery point objective was accessible or changed. Before production data is accepted, confirm the actual Supabase plan's backup/PITR capability and retention from the project dashboard, agree RPO/RTO, and periodically restore into an isolated non-production project. Keep encrypted exports outside this repository with access and retention controls. Record migration version before/after restore, verify row counts and RLS with separate users, and only resume traffic after explicit recovery checks. Deletion cascades are destructive; account/workspace deletion must have an approved retention/recovery policy before being exposed.
