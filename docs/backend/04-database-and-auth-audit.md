# Database and Authentication Audit

**Audit date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED for checked-in source. Live Supabase state NOT verified.

## Database Inventory

| Evidence | Current state |
|---|---|
| Canonical database decision | Latest owner charter: Supabase PostgreSQL is canonical. Earlier schema design (`docs/research/DATA_MODEL.md:1-3`) also states Supabase PostgreSQL as primary but is a proposal, not deployed-schema evidence. MongoDB is not present and remains unnecessary without a specific requirement. |
| Tracked migrations | Exactly one file found: `supabase/migrations/20261211170000_personal_workspaces_and_projects.sql`. |
| Actual tables created by migration | `public.personal_workspaces` (lines 1-8) and `public.projects` (lines 10-17). `auth.users` is referenced as Supabase identity. |
| Constraints/indexes | One personal workspace per `owner_id`; project FK cascades on workspace deletion; bounded name/description checks; `(workspace_id, updated_at DESC, id DESC)` project index, lines 3-5, 12-20. |
| RLS | Enabled on both public tables at lines 22-23. Authenticated `SELECT/UPDATE` workspace and CRUD projects grants at lines 25-26. Policies derive `auth.uid()` and enforce workspace owner for workspace and project reads/mutations at lines 28-72. |
| Triggers | Fixed-search-path update timestamp trigger function and triggers, lines 74-91. `SECURITY DEFINER` personal-workspace creator with empty search path, revoked execution rights, auth-user trigger, and existing-user backfill, lines 93-115. |
| Storage | No bucket migration, storage table policy, signed URL implementation, or object lifecycle is present. A source search found no `supabase.storage`/signer implementation. The migration does not implement Storage. |
| Proposed-only schema | `docs/research/DATA_MODEL.md` enumerates profiles/preferences, content/evidence, task/job, document, knowledge, AI usage, quotas, billing and audit candidates (`:23-67,73-117`), but explicitly labels this a blueprint (`:3,15`). None is in migrations. |
| Migration execution | Unknown. Supabase CLI is not installed/on PATH (`where.exe supabase` returned no executable); no SQL connection, Supabase migration history or authenticated DB checks were run. No mutation/deployment attempted. |

## Authentication Flow

- `src/lib/supabase/server.ts:1-29` uses `@supabase/ssr`, `cookies()` and `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`; it does not contain a service-role key.
- `src/lib/supabase/middleware.ts:32-65` refreshes/verifies via `supabase.auth.getUser()`, preserves a safe local return path and emits private no-store for product routes. `src/middleware.ts:4-10` applies it to `/app/*` and auth routes.
- `src/app/(product)/app/layout.tsx:12-35` has a second session check via `getUser()` and redirects unauthenticated sessions. This is a UI/layout gate, not a replacement for authorization in each handler.
- Auth server actions live in `src/app/(auth)/actions.ts`; callback exchanges code or supported signup/recovery OTP in `src/app/(auth)/auth/callback/route.ts:6-65`. Callback redirects are constrained by `getSafeNextPath`, no-store and no-referrer headers.
- Public registration is hard-closed: `src/lib/auth/registration-readiness.ts:1-5`; both page and action apply this gate.
- Workspace route actor IDs come from the validated server session; `findOwnedWorkspace` filters database queries by `owner_id = session.userId` (`src/lib/workspace/server.ts:17-35`). Mutations reject absent/mismatched origin (`:38-45`).
- `docs/research/FRONTEND_API_INTEGRATION_MAP.md:43` records that password update currently requires a verified Supabase user session but does not distinguish recovery session from ordinary authenticated session. Recovery-only semantics remain unverified.
- Supabase SSR Auth is **not** an Azure backend authentication contract. There is no API JWT issuer/audience/verification setup for `/backend`, no JWT transport contract, no cross-origin CORS policy and no token storage implementation.

## Environment and Secret Handling

Only variable names are recorded: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `APP_BASE_URL`, `NEXT_PUBLIC_UPLOAD_ORIGINS` are in `.env.example:1-9`; source also uses test/runtime `NODE_ENV`, `CI`, `PLAYWRIGHT_PRODUCTION`, `P1_VISUAL_BEFORE`, `BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES`, and `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

Ignored `.env.local` and `.env.production.local` exist. Their keys were extracted without showing values: `APP_BASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`. Values were deliberately not inspected, echoed, validated or sent to an external service. The file names do not prove these are real production values. `.env.example` keys are placeholders/public-safe values, not credentials for deployment.

No `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, AI-provider, Polar, Monetag, Azure backend, or admin secret use was found in application source/configuration. This does not establish absence from an external secret manager or uninspected systems.

## Authorization and Isolation Assessment

**Positive checked-in controls:** server derives actor from Supabase user; workspace is owner-filtered; project query includes both workspace and project IDs; RLS and same ownership rule are present; request bodies are Zod validated; errors sanitized; private API responses no-store.

**Unverified or missing:**

- No authenticated User A/User B, anonymous, malicious UUID, owner mutation, direct PostgREST or cross-tenant SQL/RLS test against a real database.
- Migration may not be applied; local route tests mock Supabase. RLS statements in a file are not live access-control evidence.
- RLS exists only for these two product tables. All other proposed personal tables, storage objects, jobs, usage and audit data do not exist in migration inventory.
- No storage buckets/policies, private-object signing, upload completion, download authorization, retention or deletion workflow.
- No role/membership/admin table or admin permission checks. Project schemas are owner-only.
- Project listing is unbounded and returns placeholder `nextCursor: null`; rate limiting is absent in implemented handlers.
- The request `Origin` check provides a same-origin mutation guard but does not establish cross-origin Azure CORS or full CSRF strategy.
- No production policy for password recovery-only changes, account deletion/export, MFA, session revocation, user retention or audit events.

## Verification Needed Before Claiming Live

Use only a safe owner-approved non-production Supabase project. Verify migration status and apply only with explicit approval; then test signup/login/callback/recovery, workspace CRUD, user A/B RLS, anonymous access, direct table roles, malicious owner/workspace/project IDs, private/no-store headers, storage-deny behavior, and safe logs. No live test or migration was run in this phase.
