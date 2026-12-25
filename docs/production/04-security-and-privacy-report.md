# Security And Privacy Report

**Status:** FAIL for release; source-level remediation is partial. No hosted project, real user data, production secret, or live third-party service was accessed.

## Identity And Authorization

- Frontend SSR auth uses `@supabase/ssr`, cookies and `auth.getUser()` (`src/lib/supabase/server.ts:13-33`; session middleware `src/lib/supabase/middleware.ts:32-64`). Server actions validate input and derive actor from Supabase (`src/app/(auth)/actions.ts:115-167`). OpenNext Worker build/preview is locally proven, but hosted session refresh and authenticated behavior remain unverified.
- Hono bearer middleware verifies Supabase access tokens (`backend/src/auth.ts`) and route repositories use the authenticated actor/token or server-only service key. User IDs, roles, plan status, credits and ownership supplied by the browser must not be trusted.
- Workspace, project, library and annotation handlers apply owner filters and their matching RLS policies. Workspace isolation has local PGlite tests; hosted Auth/JWT/RLS and grants remain NOT VERIFIED.
- The backend's service/secret key bypasses ordinary RLS and is a high-impact server credential. It is not referenced by frontend source; custody, rotation, least privilege and live secret delivery are not verified.

## Private Storage And Documents

- The migration creates a non-public Supabase bucket and owner/ready-state read policy (`20261216090000_private_storage_and_processing.sql:232-263`). Backend upload/download grants are short-lived and owner-checked in code.
- Authenticated browser writes to Storage objects are not granted directly by the migration; API-mediated upload requires signed grants. Hosted storage policy state may include pre-existing policies and must be checked in isolation.
- Storage service is conditional, processing disabled by default (`backend/src/storage/supabase-service.ts:6-10`), and no real malware scanner, parser isolation or feature worker is registered. Therefore private document lifecycle is NOT operational/verified.
- Object bytes are not foreign-key cascaded with storage metadata. Account deletion can strand inaccessible object bytes. No stale upload reconciler/age purge runs.

## Account Erasure And Retention

**SEC-ERASE-001: HIGH, OPEN, release blocker.** The Settings page explicitly does not offer deletion/export (`src/components/settings/settings-workspace.tsx:17-24`). There is no coordinated request/confirmation/state machine, Auth deletion, storage purge, derivatives/chunks/embeddings cleanup, job/API-key/BYOK cleanup, retry, audit record, or final verification.

Do not implement irreversible financial-record deletion without an approved retention policy. Owner/privacy approval is needed for deletion scope, legally retained payment/tax records, de-identification, provider-side deletion, backups, logs, retention periods, confirmation/recovery, and final audit semantics. Safe next implementation: separate request state from irreversible purge, use idempotent bounded stages, make each stage retryable, preserve only approved financial/audit records in de-identified form, and verify object bytes plus derived rows before closing.

AI recovery JSON has no expiry (`20261216170000_ai_request_result_recovery.sql:47-61`). Jobs use owner/workspace `ON DELETE SET NULL` and can retain input/result references (`20261216130000_background_jobs_and_schedules.sql:19-47`). No broad age-based purge is configured. These data classes need explicit retention rules before enablement.

## BYOK And Secret Handling

- `backend/src/byok.ts:47-73` implements AES-256-GCM with random IV/tag and owner/provider/key-version associated data; `:84-119` zeroes submitted/decrypted buffers. Unit cryptography does not establish production key custody.
- Startup does not instantiate a BYOK repository, keyring, validators, or service (`backend/src/server.ts:14-37`). Model registry is empty and entitlement depends on database feature configuration. Therefore Free-denial/Pro-only behavior is not operationally proven; route stays unavailable.
- Never place private secrets in `NEXT_PUBLIC_*`, source, logs, request IDs, build artifacts, repository config or returned credential metadata. BYOK keys must not be returned after save; rotation needs retained versioned keys and audit.

## Transport, CORS, Errors And Logs

- New backend `FRONTEND_ORIGINS` configuration is an exact-origin allowlist. Hono CORS emits no wildcard and no credentialed cookies; production config requires an explicit list (`backend/src/config.ts`, `backend/src/app.ts`). Local tests cover allowed preflight and denied origin. Real Worker domain and API integration are not configured.
- This is a Bearer-token cross-origin design, not browser cookie auth. The frontend Worker-to-backend access-token forwarding and Azure JWT verification remain unverified integration gates.
- Backend logs include request ID, path template, method, status, timing, active count and RSS; reviewed code does not log request bodies or secrets (`backend/src/app.ts:95-135`). No production sink, alert, retention or access policy is configured.
- Error responses are sanitized. The `activeRequests` value is observability only, not a concurrency limit. There is no shared per-actor/workspace rate control for API/AI bursts.
- The optional frontend BFF is not an SSE pass-through: it buffers and caps response data. Do not claim streaming through it.

## Tests And Assurance Limits

- Local RLS tests use PGlite and simulated Auth roles; backend unit tests mock repositories/fetch. These prove selected SQL/application behavior in the fixture, not hosted Postgres grants, Auth/JWT or Storage behavior.
- Security source review is not a penetration test, privacy audit, SCA scan, DPIA, legal opinion or production assurance. Dependency scanning, attack simulation, hosted tenant isolation, Storage URL expiry and deletion/restore remain NOT VERIFIED.

## Security Release Findings

- HIGH: coordinated account erase and retention (SEC-ERASE-001).
- HIGH: hosted session/auth and Worker-to-API authorization end-to-end (PAGES-001 / INT-001).
- HIGH: no verified hosted tenant/RLS/Storage state.
- HIGH: file pipeline is disabled; MIME sniffing is not a malware scan or robust parser validation.
- MEDIUM: no shared atomic rate/concurrency admission; no general retention/purge; no operational keyring or BYOK entitlement proof; no current SCA evidence.
- No confirmed Critical vulnerability in the source-only review; absence of a confirmed Critical issue is not a clean security certification.
