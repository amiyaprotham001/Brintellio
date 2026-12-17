# Independent Security Audit

Audit date: 2026-12-17  
Scope: checked-in application code, configuration, lockfiles, SQL migrations, and local tests. No production or hosted Supabase system was contacted.  
Result: **NOT PASS**. One High finding remains open. No Critical finding was confirmed.

## Method and Limits

This is a source-level review, not a penetration test or proof that hosted configuration matches the repository. SQL behavior can be exercised with the repository's local PGlite fixtures; no shared or remote database was used. Dependency advisories were not queried because that would require external network access. Supabase Auth, RLS, Storage, provider, ingress, secrets-manager, and backup configuration in a live deployment remain unverified.

## Findings

### SEC-01 - High: No account deletion workflow or complete private-data erasure

- **File paths:** `src/components/settings/settings-workspace.tsx:17-24`; `supabase/migrations/20261216090000_private_storage_and_processing.sql:11-34, 541-546`; `supabase/migrations/20261216130000_background_jobs_and_schedules.sql:19-47`; `supabase/migrations/20261216150000_billing_entitlements_credits_ads.sql:156-178`.
- **Vulnerability:** The account settings UI explicitly reports that deletion is unavailable. Deleting an Auth user cascades relational asset metadata, but there is no FK or Auth deletion hook that removes `storage.objects`. Background jobs use `ON DELETE SET NULL`, and credit-ledger rows do not reference `auth.users`.
- **Impact:** Direct Auth-user deletion can strand private file bytes without their owner metadata, while job and accounting records may persist. The object read policy then prevents normal user access, but that is not physical erasure. Users have no application deletion path to cancel work and delete originals, derivatives, and linked data.
- **Reproduction:** In a disposable local PGlite fixture only, create an Auth user, workspace, asset, and matching `storage.objects` row using the service-role pattern in `backend/tests/integration/storage-migration.test.ts`; delete the Auth user and inspect the remaining Storage object and rows with no owner. Do not run against hosted data.
- **Recommended fix:** Keep account deletion unavailable until an owner-approved, idempotent workflow exists. It must disable access, cancel jobs, delete Storage objects and derived data, define retention for financial/security records, and verify deletion before finalizing Auth removal. Document backups and provider copies. This requires product/privacy owner approval of retention and erasure semantics; no broad deletion architecture was added in this audit.
- **Verification test:** Add a local integration test that requests deletion and asserts no accessible or stored originals/derivatives remain, while explicitly asserting which legally retained records are de-identified and retained. Test retry/idempotency and failure recovery.
- **Status:** Open; release gate.

### SEC-02 - Medium: Uploaded but unfinalized private objects can remain stranded

- **File paths:** `supabase/migrations/20261216090000_private_storage_and_processing.sql:315-340, 386-398`; `backend/src/storage/service.ts:78-100`; `backend/src/jobs/handlers.ts:3-11`; `backend/src/server.ts:21-27`.
- **Vulnerability:** A Storage object insert consumes its quota reservation and records `actual_bytes` while the asset remains `pending_upload` until a separate finalize call. The lazy expiry cleanup only scans remaining expired reservations and queues deletion for failed expired assets with no object. A successfully uploaded but never-finalized object has already consumed its reservation and does not match that cleanup path. The repository has no registered processing/deletion handlers; the server consequently starts no worker.
- **Impact:** The object is not readable under the ready-only Storage policy, but its private bytes, metadata, and used quota can remain indefinitely. Retrying/finalizing after the asset state or grant expires may not be possible.
- **Reproduction:** In the local PGlite storage-migration fixture, create a pending asset and reservation, insert its `storage.objects` row through the service-role test path, omit `finalize_storage_upload`, then inspect the asset status, reservation, object, and absence of a deletion job/consumer. No hosted database is involved.
- **Recommended fix:** Add a bounded reconciliation job for stale pending assets that detects object existence, blocks access, queues deletion for both present and absent objects, and removes metadata only after object deletion is confirmed. Register and operate an idempotent worker before enabling upload processing.
- **Verification test:** Extend `backend/tests/integration/storage-migration.test.ts` for both stale pending assets with and without an object; run the cleanup consumer twice and assert no object, quota reservation, or asset row remains after successful deletion.
- **Status:** Open; storage processing is disabled by default in `backend/src/server.ts` through the default in `backend/src/storage/supabase-service.ts:6-10`, but the SQL workflow can still exist in a hosted project.

### SEC-03 - Medium: No per-user asset-count/admission limit on the authenticated SQL RPC

- **File paths:** `supabase/migrations/20261216090000_private_storage_and_processing.sql:349-420, 555-559`; `backend/src/storage/routes.ts:94-120`; `backend/src/server.ts:18-27`.
- **Vulnerability:** `create_storage_asset` is executable by the `authenticated` role and permits `p_expected_bytes = 1`. It enforces byte quota, but no pending-asset count or creation-rate limit. Expired no-object uploads become failed assets and queued delete jobs; there is no registered handler in this checkout to drain them. The public backend upload feature is disabled by default, but authenticated clients can invoke a granted Supabase RPC directly if the migration is deployed and their workspace quota is provisioned.
- **Impact:** A valid account can accumulate asset and cleanup-job rows in repeated small-reservation cycles, increasing database/queue work without storing meaningful file bytes. Reachability depends on the migration being applied and a quota being provisioned; hosted state is unknown.
- **Reproduction:** In a disposable local PGlite fixture, invoke `create_storage_asset` with distinct IDs and `expected_bytes = 1` as the authenticated test user, advance the fixture clock beyond reservation expiry, and repeat. Compare asset and processing-job counts. Do not run against a shared database.
- **Recommended fix:** Enforce a database-side cap on pending and retained assets/jobs per owner/workspace, bound creation rate, and implement cleanup with a real consumer. Keep enforcement in the RPC because authenticated clients can call it without the backend route.
- **Verification test:** Add a PGlite test proving repeated calls hit the admission limit and that cleanup releases/deletes metadata and permits a later request.
- **Status:** Open; conditional on deployed migration and quota provisioning.

### SEC-04 - Medium: No shared short-window API rate or concurrency control

- **File paths:** `backend/src/app.ts:93-117`; `backend/src/auth.ts:13-40`; `backend/src/ai-gateway.ts:275-338`; `supabase/migrations/20261216150000_billing_entitlements_credits_ads.sql:824-833`.
- **Vulnerability:** The backend records active requests but does not reject or queue based on that count. Storage has a process-local two-upload cap and timeout, and AI has bounded input/output and plan usage windows, but no shared per-user in-flight or short-window rate limit. Billing windows support daily/monthly/billing-period/lifetime, not a short burst window. The runnable server currently does not wire an AI gateway.
- **Impact:** If exposed behind an ingress without its own rate limits, authenticated clients can create bursts of Auth validation and business requests; distinct AI idempotency keys could concurrently enter provider execution if AI is later wired. Per-process controls do not cover multiple instances.
- **Reproduction:** A local-only harness can issue concurrent requests to a gated mock verifier/executor and observe that distinct requests are not admission-controlled. Do not use a real provider or deployed API.
- **Recommended fix:** Configure edge/ingress request limits and shared, atomic per-actor and per-workspace burst/concurrency limits for expensive routes. Keep resource caps in the service/database layer so multiple instances share them.
- **Verification test:** Add concurrent mock tests that exceed the configured window across two service instances and assert excess requests receive a bounded 429/503 without provider execution.
- **Status:** Open; external ingress protections were not inspectable.

### SEC-05 - Medium: User data and AI recovery results have no age-based purge

- **File paths:** `supabase/migrations/20261216090000_private_storage_and_processing.sql:74-120`; `supabase/migrations/20261216170000_ai_request_result_recovery.sql:1-4, 47-61`; `supabase/migrations/20261216130000_background_jobs_and_schedules.sql:19-47`.
- **Vulnerability:** No general retention/purge operation was found for ready assets, extracted document text, transcripts, embeddings/cache rows, background jobs, or stored AI result payloads. The recovery migration persists generated `output` in `ai_usage_reservations.result` without an expiry field or cleanup. This is distinct from usage-event metadata.
- **Impact:** Potentially sensitive user-derived content can persist indefinitely unless explicitly deleted or removed out of band. Backups and provider copies are outside repository enforcement.
- **Reproduction:** In local migration fixtures, insert old ready assets/derived rows and a result payload, advance timestamps, and inspect available cleanup functions; no age-based purge is defined in these migrations.
- **Recommended fix:** Decide a retention period per data class, then implement auditable, bounded purge jobs that immediately block access and remove originals/derivatives/result payloads. Define backup, billing, security-log, and vendor retention separately.
- **Verification test:** Local migration tests should seed expired and non-expired records for each class, run the purge twice, and verify exact deletion/retention behavior and idempotency.
- **Status:** Open; policy decision and implementation are required before claiming data lifecycle readiness.

### SEC-06 - Low: File signature sniffing is not format validation

- **File paths:** `backend/src/storage/file-validation.ts:41-63`; `backend/tests/unit/storage.test.ts:135-142`; `backend/src/storage/document-processing.ts:104-120`.
- **Vulnerability:** A PDF is identified from only the five-byte `%PDF-` prefix. The existing unit test confirms `%PDF-1.7` alone is accepted as the detected MIME type. Signature matching alone does not validate a complete or safe file structure.
- **Impact:** If uploads and processors are enabled, malformed data can pass the preliminary MIME check and reach scanner/parser adapters. No parser exploit was confirmed; the processor is dependency-injected and no concrete scanner/extractor or handler is wired in this checkout.
- **Reproduction:** Locally call `validateFileContent(new TextEncoder().encode("%PDF-1.7"), "application/pdf", "document")`; it accepts the declaration. Do not pass the bytes to a real parser.
- **Recommended fix:** Treat signatures as preliminary checks. Before processing is enabled, use format-aware validation and isolated, resource-bounded parsers, plus malware scanning that fails closed.
- **Verification test:** Add malformed/truncated file fixtures and assert parser admission fails before extraction; test decompression/page/text limits in the isolated processing environment.
- **Status:** Open pre-enable gate; current upload/processing service is disabled by default.

### SEC-07 - Low: Prompt-injection resistance is prompt-only (conditional)

- **File paths:** `backend/src/private-ai-proxy.ts:49-55`; `backend/src/ai-gateway.ts:224-242, 349-360`.
- **Vulnerability:** The proxy tells a model to treat supplied content as untrusted, but this is an instruction to the model, not a security boundary. The gateway replaces client source text with resolver text and validates output/citations, which mitigates access-control impact. No tool execution path or concrete source resolver is wired.
- **Impact:** If AI is enabled, hostile document content may influence output or cause misleading instructions to be followed. No cross-user RAG disclosure or tool-authorized action was demonstrated; current AI routes return unavailable because the server does not wire an executor.
- **Reproduction:** With a mocked local `fetcher`, pass adversarial text and inspect the serialized request. This confirms content placement only; it does not test a live model.
- **Recommended fix:** Keep source data structurally separated from policy, never give model output direct authority over privileged actions, and adversarially test before enabling providers. Authorization must remain enforced by trusted server code and source resolution.
- **Verification test:** Mocked tests should prove malicious text cannot alter actor/workspace/source scope or invoke tools; provider red-team evaluation must be performed in approved staging before enabling.
- **Status:** Conditional pre-enable risk.

### SEC-08 - Informational: Dependency advisory status is unknown

- **File paths:** `package.json`, `package-lock.json`, `backend/package.json`, `backend/package-lock.json`.
- **Vulnerability:** No confirmed vulnerable package was established. Lockfiles are present and integrity-pinned, but no advisory database scan was run as part of this no-network audit.
- **Impact:** Known or newly published dependency advisories remain unassessed; this report must not be read as a clean dependency scan.
- **Reproduction:** Inspect lockfile-resolved versions locally. Advisory verification requires an approved vulnerability database/source; do not infer safety from pinned versions alone.
- **Recommended fix:** Run the organization's approved dependency/SCA scan in CI or an isolated environment with its advisory database, then triage findings without upgrading dependencies implicitly.
- **Verification test:** Attach a timestamped SCA report for both root and backend lockfiles and rerun after dependency changes.
- **Status:** Unverified.

## Controls Reviewed Without Confirmed Bypass

- **Supabase JWT validation:** `backend/src/auth.ts:13-40` uses Supabase Auth `getUser(token)`, accepts only a UUID user ID, bounds token size, and fails closed on auth outage. `src/lib/supabase/middleware.ts:32-59` also validates protected sessions with `getUser`. Hosted issuer/project configuration is unknown.
- **RLS and cross-user isolation:** Workspace/project policies bind `owner_id` to `auth.uid()` in `supabase/migrations/20261211170000_personal_workspaces_and_projects.sql:22-72`. Private asset/library policies bind rows to the owner and ready assets in the storage and personal-library migrations. Sensitive AI, billing, job, and storage tables revoke browser-role writes and use restricted service-role RPCs. Local tests include foreign-owner access cases; hosted grants/policy deployment was not queried.
- **Workspace/admin access:** Backend routes derive actor identity from the verified token and pass it to RLS-protected queries. Billing admin routes use a dedicated configured bearer secret and `timingSafeEqual` (`backend/src/billing/routes.ts:34-40, 110-155`); this is a shared-secret control, not per-operator identity, and secret storage/rotation/ingress restrictions are unverified.
- **BYOK:** `backend/src/byok.ts:54-72, 97-119` uses AES-256-GCM, random IVs, authentication tags, and associated data bound to owner/provider/key/credential versions. Unit tests cover tampering and owner/provider isolation. Runtime BYOK service construction/keyring wiring is absent from `backend/src/server.ts:29-37`.
- **API auth, CSRF, CORS:** Business APIs validate bearer JWTs. The Next BFF verifies the user and session match and requires same-origin mutation requests (`src/app/api/backend/v1/[...path]/proxy.ts:118-166`); direct workspace/personal-knowledge mutation handlers have similar Origin checks. The backend does not enable permissive CORS. No cookie-authenticated backend route or confirmed CSRF bypass was found.
- **SSRF and URL import:** No server-side arbitrary user-URL import/fetch handler was found. The private AI proxy pins an HTTPS host/path and disables redirects (`backend/src/private-ai-proxy.ts:144-163`); provider transport requires exact HTTPS allowlisted hostnames and disables redirects (`backend/src/providers/transport.ts:129-139, 256-263, 311-314`). Client document URLs are allowlisted for browser fetch; browser fetching is not server-side SSRF.
- **Private files and signed URLs:** The migration declares the asset bucket private and requires matching owner/workspace/ready asset for reads (`supabase/migrations/20261216090000_private_storage_and_processing.sql:232-263`). The storage adapter constrains signed URL host/path and TTL (`backend/src/storage/supabase-storage.ts:21-24, 121-128`). Hosted bucket and RLS state are unverified.
- **Malware/parser wiring:** `backend/src/storage/document-processing.ts:104-120` fails closed when scanner/extractor dependencies are unavailable; there is no concrete processing handler registered. This is an enablement gap, not evidence of active malware scanning.
- **Provider response validation:** AI task outputs, citations, usage values, embeddings, and private proxy response sizes are schema/bound checked (`backend/src/ai-gateway.ts:341-360`; `backend/src/private-ai-proxy.ts:75-96, 178-209`). These paths are unit-tested with mocks but not wired into the runnable server.
- **Webhook and credit concurrency:** Polar webhook routes require signature headers and SDK verification before calling billing storage (`backend/src/billing/routes.ts:75-108`; `backend/src/billing/polar.ts:16-19`). Credit and usage reserve/settle functions use row locks and idempotency keys (`supabase/migrations/20261216150000_billing_entitlements_credits_ads.sql:605-695, 792-907`). No concurrency flaw was confirmed from source review.
- **Logging and errors:** Backend request logs contain route/method/status/timing/resource counts but not bodies (`backend/src/app.ts:95-117`); provider logs avoid query/body/key fields (`backend/src/providers/transport.ts:335-340`). Error handlers normalize responses (`backend/src/app.ts:120-143`). No prompt or raw provider error logging path was confirmed.

## Audit Decision

**NOT PASS** because SEC-01 is High and unresolved. SEC-02 through SEC-05 remain material medium-severity readiness issues. The source-level controls above do not establish production security; repeat verification against an explicitly approved staging deployment is required before enabling private processing, AI, billing, or public registration.
