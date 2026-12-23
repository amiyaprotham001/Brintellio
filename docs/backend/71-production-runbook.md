# Production Runbook (Gated Proposal)

**Status:** NOT APPROVED / NOT EXECUTED  
**Target:** unresolved. Owner requirements currently say Azure App Service Basic B1; a different Linux VM was separately proposed.  
**Rule:** this is a safe operational sequence for a future approved release. It is not permission to deploy, create resources, set production secrets, change frontend routing, or apply migrations.

## 0. Hard Stop Conditions

Do not begin staging provisioning or production work until the accountable owner gives explicit written approval for the target/resource scope and maximum spend. Do not proceed to production until the High account-deletion finding (SEC-01) and required release gates are resolved or formally disposed by the correct security/privacy authority. A successful build, a health check, an API response, or this runbook is not approval.

Current stop facts:

- Acceptance result is FAIL (`67-independent-acceptance-audit.md`).
- The App Service B1 vs VM target, region, price envelope, SLO, RPO/RTO and downtime are unresolved.
- No supported Node 24 run, selected-host capacity test, hosted migration/RLS check, production secrets, API DNS/TLS, deploy identity, backup restore rehearsal or live browser/backend journey exists.
- The current Playwright command cannot start on Node 26; current browser test count is zero.
- AI/providers, BYOK, background jobs/storage processing, Polar payments/refunds and Monetag must remain off.

## 1. Approval And Change Record

Before an authorized change, record in the change ticket/release record:

- Explicit approving owner and scope: environment, resource IDs, target, region, app/service name and maximum spend.
- Approved frontend-host preservation statement and separately approved API origin/BFF switch (if any).
- Release commit SHA and clean/reproducible artifact provenance. The currently audited backend/migrations are untracked; do not release from an unreviewed working tree.
- Supported Node 24 version, lockfile digests, test/security scan results, build artifact checksum and test environment IDs.
- Migration IDs and compatibility approval; named database owner and backup/restore reference.
- Secret names/version references only, custody/rotation owner and validation result; never copy secret values into this runbook/ticket.
- Named release approver, deploy operator, monitor/on-call, rollback operator and incident contact.
- Owner-accepted SLO, traffic profile, observation window, maintenance notice, downtime limit, RPO/RTO and abort thresholds.

## 2. Preconditions And Environment Separation

1. Resolve App Service B1 versus VM explicitly. If B1 remains binding, retarget all deployment, cost, benchmark and monitoring plans to App Service; the B2ats_v2 VM estimate/runbook is not a substitute. Confirm runtime availability and exact startup/health contract for the selected App Service Linux region.
2. Preserve frontend app location, host, DNS, OpenNext/Wrangler settings and workflow. Confirm actual active frontend host from its owner; checked-in Cloudflare config is not proof of a live host.
3. Build and test root frontend and `/backend` independently. Use Node 24 satisfying `/backend/package.json` `>=24.0.0 <26.0.0`; use a root-supported version. Do not treat Node 26 test/build outputs as release proof.
4. Use isolated non-production Supabase project and disposable accounts. No test command may use production credentials or create user-facing side effects. Keep Polar sandbox only if its product/catalog is expressly configured and approved; otherwise mock.
5. Keep feature gates disabled: `BACKGROUND_JOBS_ENABLED=false`, `POLAR_BILLING_ENABLED=false`, `POLAR_REFUNDS_ENABLED=false`, `MONETAG_ENABLED=false`, and no AI/BYOK/provider credentials. No provider registration, model seeding, job handler or ad tag activation without separate signed feature approval.
6. Confirm environment-specific setting and secret names against `63-production-environment.md` and actual `/backend/src/config.ts`. Never print values. Never place server secrets in root frontend build arguments or `NEXT_PUBLIC_*` variables.

## 3. CI And Artifact Gate

Run only in a protected, non-production CI job on the reviewed commit:

- From `/backend`: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, `npm run build`.
- From repository root: `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and Playwright suites using supported Node plus installed approved browser.
- Run approved SCA/advisory scanning against both root and backend lockfiles. Resolve or formally disposition findings before release.
- Use a Playwright configuration that actually starts the backend for the integration scenarios. Existing fixture-only Playwright coverage is UI evidence, not live backend evidence. Use sandbox/isolated Auth and database. Save test output, screenshots/traces, viewport/account fixture identity without secrets, and console/network failure summary.
- Create a backend-only immutable artifact with lockfile production dependencies, manifest, commit SHA, Node version, checksums and test provenance. Exclude `.env*`, tokens/keys, user data/uploads, local database state, test fixtures and root frontend output. Do not build on the production host or deploy a mutable branch.

Do not continue if supported-runtime checks fail, the artifact cannot be reproduced from a clean checkout, a test unexpectedly calls a live provider, or an authorization/cost/privacy regression is open.

## 4. Database And Migration Gate

Current migration order in the repository is:

1. `20261211170000_personal_workspaces_and_projects.sql`
2. `20261215180000_ai_gateway_and_usage.sql`
3. `20261216090000_private_storage_and_processing.sql`
4. `20261216110000_personal_library_and_annotations.sql`
5. `20261216130000_background_jobs_and_schedules.sql`
6. `20261216150000_billing_entitlements_credits_ads.sql`
7. `20261216170000_ai_request_result_recovery.sql`

This is repository filename order, not a statement that any migration is applied remotely or that all are safe to apply to an existing project. Before any hosted migration:

1. Database owner identifies the target Supabase project/environment and inspects the actual migration ledger/schema drift.
2. Review each pending migration and privilege/grant/RLS change; create a backward-compatible plan and test against a disposable non-production clone with realistic roles.
3. Verify project version/extension/plan requirements and run local PGlite integration tests with `npm run test:integration` from `/backend`. PGlite is not hosted Supabase proof.
4. Confirm documented, restorable database **and separate Storage object** recovery point, owner-approved RPO/RTO, retention and restore operator. VM snapshots do not back up Supabase.
5. Obtain explicit database-owner approval for the migration window and operation. Apply through the approved migration process only; application startup must not execute migrations.
6. Verify migration ID, row counts, grants, RLS using at least two isolated users, constraints/RPCs, storage bucket/policies if applicable, safe read/write behavior and rollback/forward-fix compatibility. Do not expose traffic if checks diverge.

No destructive schema rollback is assumed. Prefer forward-fix; restoring an older database can discard valid writes and requires data-owner approval/reconciliation.

## 5. Host, Secrets, Network And Frontend

### Azure Target

- Owner-approved App Service B1 is the current recorded target. Its Linux plan is documented as 1 vCPU, 1.75 GB RAM and 10 GB; no deployment slots. Region-specific price/availability and app fit are unknown.
- If owner explicitly replaces it with a VM, that is a separate architecture approval and runbook. The current VM candidate is 2 vCPU/1 GiB/20% burst baseline; its desktop microbenchmark does not show capacity.
- Configure only the exact selected host. Backend listens on `HOST`/`PORT` (defaults `0.0.0.0:3000`); approved ingress must prevent unintended direct exposure. App Service networking/startup differs from the VM systemd proposal and must be validated on the selected platform.
- No deployment workflow, OIDC trust, managed identity, Key Vault integration, App Service app or VM was verified. Do not assume any exists.

### Environment And Secret Names

Inventory is in `63-production-environment.md`. Names to review (values deliberately absent):

- Core runtime: `NODE_ENV`, `PORT`, `HOST`, `LOG_LEVEL`, `SHUTDOWN_TIMEOUT_MS`.
- Supabase: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (legacy alias `SUPABASE_ANON_KEY`), `SUPABASE_SECRET_KEY` (legacy alias `SUPABASE_SERVICE_ROLE_KEY`), auth/REST timeout settings.
- Private upload signing: `STORAGE_UPLOAD_SIGNING_SECRET`.
- AI future gates: `AI_PROXY_BASE_URL`, `AI_PROXY_API_KEY`, `AI_BYOK_KEYRING_JSON` (currently do not configure/enable without approved model and secret/key lifecycle).
- Billing/ad future gates: `POLAR_BILLING_ENABLED`, `POLAR_ENVIRONMENT`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `POLAR_REFUNDS_ENABLED`, `BILLING_ADMIN_API_KEY`, `PUBLIC_APP_URL`, `MONETAG_ENABLED`.
- Frontend BFF: server-side `BACKEND_API_ORIGIN` is required; the source/example workspace mode defaults to `bff`, and `legacy` is an explicit compatibility override. The checked-in loopback origin is local-only. Do not deploy until the approved production HTTPS origin and authenticated browser-to-backend path are verified.

Use an owner-approved secret custody system with least-privileged access and rotation/audit. Application currently reads environment variables and does not implement Key Vault fetching. Configure neither a key vault nor production app setting without explicit authorization. Never echo secret values during checks.

### Domain And TLS

Before DNS: owner identifies backend FQDN/zone, registrar/DNS operator, certificate issuer/renewal path, TLS termination, origin verification, allowed ingress, body/idle limits, HSTS/redirect policy and network owners. Preserve existing frontend DNS and host. Require valid TLS on the browser/frontend-to-BFF and BFF-to-backend hops. If the frontend host cannot reach the selected private/public backend origin, stop and return for architecture approval; do not silently change to direct browser calls or add a service.

## 6. Deployment And Smoke-Test Sequence

Only after all gates above and explicit target-specific release approval:

1. Freeze unrelated changes and capture current release/schema identifiers, approved baseline metrics, backup references and maintenance notice.
2. Verify artifact signature/checksum and provenance; reject untracked/unreviewed input or secret-bearing packages.
3. Stage only approved secret version references; validate configuration schema without printing values. Set production mode. Keep AI, BYOK, jobs, storage processing, billing/refunds, search feature flags and Monetag disabled unless each has independent approved evidence and configuration.
4. Deploy to the authorized isolated staging target first if a staging resource is approved and available. B1 does not provide deployment slots. Use only platform-specific documented commands after its operator has authorization; this runbook supplies no resource-creation or deployment command.
5. Test startup/shutdown, `/health/live`, static `/health/ready` (do not mistake it for dependency readiness), external TLS and the authenticated routes approved for staging. Verify Supabase Auth, same-origin/BFF token forwarding, RLS two-user isolation, safe error states and logs. Exercise only synthetic/approved data.
6. Verify BFF route/DTO mapping with real local backend responses. The current BFF is not SSE streaming; do not test/enable chat streaming through it. Confirm response/body limits, timeouts, origin protection and no secrets in browser bundles.
7. Observe the full owner-approved soak window. Compare memory/CPU/latency/outbound requests/errors/restarts/DB/Storage, cost alarms and event logs against accepted thresholds. The current health-only numbers are not thresholds.
8. Apply an independent frontend release only if approved, with the selected origin and BFF mode; retain the current frontend host/settings. Run browser flows after the change and verify console/network and paid/private route behavior.
9. Production traffic, user accounts, providers and payments remain disabled until a separate final approval that evidence satisfies the release checklist.

## 7. Monitoring, Backup And Restore

- Configure owner-approved app/host metrics, safe structured log sink, retention/access controls, alerts and external synthetic check before traffic. Monitor availability, 4xx/5xx, request p50/p95/p99, memory/headroom, CPU/event loop, restarts, disk, TLS, Auth/REST errors, queue backlog/age and cost/quota. No numeric thresholds are approved; agree them from representative tests first.
- `GET /health/ready` is static and does not test Supabase; create a separate bounded dependency check only after an approved operational contract.
- Logs must exclude request bodies, prompts, documents, access tokens, API keys, signed URLs and private identifiers. Request correlation ID is safe to use; inspect proxy/host/monitoring logs too.
- Confirm actual Supabase plan supports chosen DB backup/PITR and retention. Back up/restore DB and Storage objects independently and test in an isolated project. Include migration, ownership/RLS and object/path consistency in recovery validation.
- Host/VM backup protects host configuration/artifact only; it is not a Supabase data backup. No current RPO/RTO, restore proof or backup entitlement exists.

## 8. Abort And Rollback

Abort or take the approved maintenance action on failed startup/health/TLS, authorization or RLS regression, unexpected data exposure, elevated errors/latency, memory/CPU/disk pressure, cost-budget breach, missing dependency, secret/log exposure, unapproved worker/provider activity, migration inconsistency, or missing restore/alert evidence.

For an authorized app rollback: stop candidate safely, switch to the known-good immutable artifact, verify artifact/runtime config, restart once, run safe health/authenticated smoke tests, verify release and schema compatibility, and record incident/release identifiers. Do not blindly reverse database changes. If a new schema is incompatible with the old binary, keep affected traffic stopped/limited and require an approved forward-fix or data-reconciliation/restore plan. Reconcile uncertain external payment/provider operations before any retry; application rollback cannot undo external side effects.

The single-instance B1/VM proposals have no slot/warm-instance zero-downtime guarantee. Document expected interruption and customer communication. Test restore and rollback elapsed time before accepting RPO/RTO.

## 9. Closeout

Record release commit/artifact digest, migration IDs, start/end, checks, alerts, approvers, observed thresholds, incidents and rollback readiness. Keep gated features disabled unless each has its own approval and verification. Mark production active only after explicit owner approval. **At present, do not execute this runbook; stop and wait for owner authorization.**
