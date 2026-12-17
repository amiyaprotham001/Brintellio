# Authorization and RLS

## Actor and Resource Rules

The authentication middleware creates a minimal actor containing only the UUID from Supabase Auth's successful `getUser(token)` result. It discards user/app metadata and ignores browser-supplied `x-user-id`, owner IDs and role headers. Every personal workspace lookup filters both the requested workspace (when present) and `owner_id = verified actor ID`. Project operations first establish that owned workspace, then filter by both `workspace_id` and `project_id`. A syntactically valid UUID is not sufficient authorization; foreign workspace/project references return the same 404 shape as missing resources.

Each Supabase REST request carries the user's verified access token, so database authorization remains active in RLS. The server-side owner filters are defense in depth and avoid unnecessary project queries for a foreign workspace. There is no service-role data client, user ID in create/update payloads, or client-side authorization decision.

## Existing Policy Scope

RLS exists only for `personal_workspaces` and `projects`. The migration uses `auth.uid()` for owner checks. The workspace owner can read/update its row; the project owner can read/create/update/delete rows whose workspace they own. The project RLS policy also re-checks the destination workspace on update, preventing moves into another tenant. The SQL migration remains the canonical policy source.

The existing supported product slice is the personal workspace and project list/create/read/update/delete flow. The backend preserves its current response DTOs. Existing Next.js route handlers remain in place for compatibility and continued operation until the backend deployment is configured. `NEXT_PUBLIC_WORKSPACE_API_MODE=bff` switches browser workspace calls to the same-origin BFF; the checked-in default remains `legacy` so this checkout does not break current CRUD while `BACKEND_API_ORIGIN` is unavailable. Profile changes continue through Supabase Auth user metadata, not a new database endpoint/table.

## Membership and Administrator Limits

The actual schema has no shared workspaces, membership rows, role/permission definitions, administrator source, or admin endpoint. Therefore there is no legitimate membership or admin grant to enforce. No role is inferred from `user_metadata`, `app_metadata`, a request header or an invented table. No team-workspace/admin CRUD is exposed. The request's supplied `x-role: admin` has no effect. Add those capabilities only after an owner-approved role source, lifecycle, RLS policy, migration/backfill and acceptance contract exist; until then the absence of a route is fail-closed.

## Test Coverage and Limitations

- Backend unit tests cover missing, invalid and expired bearer credentials, Supabase Auth outage mapping, verified actor ownership, ignored user/role headers, CRUD DTOs, and foreign workspace/project 404 behavior.
- PGlite integration tests run the checked-in SQL migration and actual PostgreSQL RLS for owner A/B, anon denial, insert checks, update/delete isolation and cascade behavior.
- Existing Next.js API route tests remain and continue to verify their compatibility response contracts and owner filtering.
- Hosted Supabase RLS/Auth, a real expired/valid project JWT, remote migration state and provider key rotation were not reachable from this environment. The local PostgreSQL-engine tests do not replace the required non-production Supabase verification before production.
