# Database And RLS Verification

**Canonical database:** Supabase PostgreSQL only. This report reflects tracked migration/source code. No hosted database was connected and no production migration was run.

## Migration Inventory And Order

1. `20261211170000_personal_workspaces_and_projects.sql`: owner workspaces/projects, backfill/trigger, RLS.
2. `20261215180000_ai_gateway_and_usage.sql`: AI plan/budget, usage reservations and events.
3. `20261216090000_private_storage_and_processing.sql`: private bucket/assets, quota, documents/derived processing, RPCs.
4. `20261216110000_personal_library_and_annotations.sql`: collections, saved items, annotations.
5. `20261216130000_background_jobs_and_schedules.sql`: type policy, durable jobs, leases, schedule and RPCs.
6. `20261216150000_billing_entitlements_credits_ads.sql`: plans/accounts/feature limits, Polar, credits, consent/placement.
7. `20261216170000_ai_request_result_recovery.sql`: result persistence/idempotency recovery extension.
8. `20261217181000_ai_feature_workflows.sql`: owner-scoped AI feature workflow persistence.
9. `20261217182000_content_feature_workflows.sql`: content alerts/workflows.
10. `20261220124000_fix_private_storage_owner_policy.sql`: private storage owner-policy correction.
11. `20261220125000_account_deletion.sql`: staged account deletion and retention workflow.
12. `20261221130000_document_processing_commit.sql`: document processing commit/finalization.
13. `20261222130000_polar_paid_order_credit_grants.sql`: paid-order credit grant idempotency.
14. `20261222160000_readiness_reliability_fixes.sql`: AI/credit idempotency, lease exhaustion and bounded document retry fixes.

Timestamp order follows the checked-in dependencies. `backend/tests/integration/full-migration-chain.test.ts` installs all 14 SQL files in order into clean PGlite and exercises product tables, RLS, storage, retries/lease exhaustion, credits and account deletion. This is local compatibility evidence only, not hosted Supabase verification. Migrations use `IF NOT EXISTS` for many objects but unguarded policies, triggers, constraints and other statements mean raw file replay is not universally idempotent. Apply through migration history once; do not rerun on a hosted database as an idempotency test.

## Query/Schema Match And Findings

- Workspace/project routes query `personal_workspaces` and `projects`; library and annotation routes query `personal_collections`, `personal_saved_items`, `personal_annotations`, and ready `storage_assets`. Search calls owner-filtered `search_owned_documents`. The reviewed column/table names align with migrations.
- Backend storage/AI/billing/jobs RPC names are present in migrations. Job `create_background_job` and `cancel_background_job` return full `background_jobs` composites (`20261216130000_background_jobs_and_schedules.sql:121-204`); strict API parser initially rejected extra columns. `backend/src/jobs/routes.ts` now parses passthrough DB extensions but explicitly projects only public DTO fields. Unit regression passes on full mocked rows.
- Storage quota and AI usage RPCs require a per-owner/workspace provisioning row (`20261216090000_private_storage_and_processing.sql:383-385`; `20261215180000_ai_gateway_and_usage.sql:143-160`). No safe account/workspace provisioning flow creates these rows. Tests insert them manually.
- Billing migration does not seed an enabled Free catalog/feature matrix, storage budget, plan IDs, Polar products or ad placements. Limits/pricing were not invented because values and commercial scope are owner inputs.
- Recovery migration adds uniqueness on AI events without cleaning historical duplicate rows (`20261216170000_ai_request_result_recovery.sql:6-7`). Fresh PGlite fixtures do not prove a hosted migration will apply to existing production rows.
- Some storage/derived schema owner/workspace links are separate FKs rather than composite ownership constraints. Authenticated RPC checks and current code mitigate normal calls, but service-role writers require defense-in-depth validation.
- Billing, API keys, results, jobs and storage objects have different deletion/retention behavior; Auth deletion alone does not erase object bytes or settle legally retained data.

## RLS And Privilege Evidence

- Workspace/project RLS uses `auth.uid()` ownership; personal library/annotation policies check owned resources. Private Storage object reads require an owned workspace and ready matching asset; no direct authenticated object insert/delete policy is added in the clean test fixture.
- Background job and privileged operational tables revoke normal user table privileges and expose owner reads or service-only RPCs as declared.
- Backend service-role key is held server-side, used for privileged repositories/workers and bypasses RLS; privileged functions need explicit actor/workspace checks. There is no service-role browser reference in reviewed frontend source.
- SQL policy names and grants from a clean PGlite schema do not reveal additional permissive policies or grants in a hosted Supabase project. Production drift is NOT VERIFIED.

## Local Security Tests Versus Hosted Tests

- Existing `backend/tests/integration/migration.test.ts` checks two synthetic authenticated users for workspace/project read/update/delete isolation and anonymous denial.
- Storage, AI, jobs and billing migration tests use PGlite with local `auth`/`storage` schemas, sample users and fixtures. They do not contact Supabase Auth, hosted PostgREST, Storage service, migration ledger or production grants.
- `backend/tests/integration/server.test.ts` runs a local HTTP listener and health test, not a hosted database.
- Unit tests mock `fetch`, repositories and provider services. No current test proves a hosted signed URL's expiry/reuse semantics, tenant isolation across Supabase Storage, service-role restrictions or hosted RPC grants.

## Required Remaining Verification

- Run the existing clean ordered-chain test in the supported Node 24 Linux workflow and keep it in CI. Add remaining negative grant/RPC cases as needed; PGlite remains a compatibility approximation.
- Before production, use a separately approved isolated Supabase project to inspect migration ledger/schema/grants/policies, create two test users/workspaces, execute negative cross-tenant tests, verify storage bucket/private objects and signed URL expiry, and rehearse backup/restore for both PostgreSQL and object storage.
- Resolve row provisioning for approved Free limits/budgets; account-erasure/retention and stale-object purge need owner/legal rules.
- No current rollback is automated. Migrations are not automatically run by backend startup; use reviewed expand/contract SQL, backup confirmation, controlled application and documented rollback/recovery.

## Status

- Canonical schema source: **IMPLEMENTED LOCALLY**.
- Existing subset migration/RLS tests: **PASS LOCALLY / PGlite**, but only for their defined test cases.
- Full fresh 14-migration chain: **PASS LOCALLY / PGlite** on the available Windows Node 26.15 runtime; rerun on supported Node 24 Linux for release evidence.
- Hosted database, grants, RLS, Auth, Storage, backup and restore: **NOT VERIFIED**.
- Production data deletion/retention: **BLOCKED** on owner-approved policy.
