# Maintenance And Upgrade Plan

> **Host target updated (2026-12-23):** References to App Service B1 below are historical. Azure Linux VM is the selected backend target; verify the approved VM OS/runtime/region when planning runtime upgrades.

**Prepared:** 2026-12-17  
**Status:** PROPOSED - NO PRODUCTION SYSTEM OR MAINTENANCE WINDOW VERIFIED  
**Cadence note:** schedules below are recommendations for owner approval, not existing operations or an SLA.

## Current Maintenance Baseline

- Backend uses TypeScript/ESM, Hono and Node. `/backend/package.json` allows Node `>=24.0.0 <26.0.0`; tested local runtime was Node 26 and therefore not supported. Establish and test the approved Node 24 runtime before release, then track its vendor support lifecycle.
- Frontend and backend have separate dependency manifests/lockfiles. Upgrade them independently; avoid root workspace conversion or broad framework/runtime changes without owner review.
- Current backend, migrations and workflow artifacts were untracked in the inspected working tree. Establish a reviewed, committed release baseline before using this maintenance plan operationally.
- No production dependency scan, patch window, deployment workflow, backup restore exercise, telemetry sink or on-call rotation was verified.

## Proposed Cadence

| Cadence / trigger | Review and required action | Gate/evidence |
|---|---|---|
| Every change/PR | Root and backend typecheck, lint, unit tests, PGlite migration tests, build on supported runtime; inspect lockfile changes, route/API compatibility, secrets, RLS, privacy and cost effects. | Attach CI result to reviewed commit. Do not merge a migration without schema/security review. |
| Every release candidate | Full backend/root checks on supported Node, browser suite on supported Playwright Node, approved SCA scan, artifact reproducibility, release notes and change/rollback plan. | Current audit has 914 local tests on unsupported Node 26 and E2E blocked; rerun required. |
| Monthly (proposed) | Review dependency advisories and patch exposure, runtime support calendar, failed CI, auth/session behavior, budget/quota, provider quota/licensing freshness, Polar webhook backlog, alerts and restore evidence. | Owner sets accountable reviewers and documented due dates; no SCA report or live provider state presently exists. |
| Quarterly (proposed) | Review access/secret owners, least privilege, service-key use, data retention/deletion, tenant-isolation test, threat model, backup restore, DNS/TLS renewal and disaster/rollback procedures. | Keep evidence in the approved security/operations system, not secret values in this repository. |
| Before provider or plan change | Refresh official API/spec, license, attribution, commercial, privacy/retention, limits, prices and failure behavior; verify live account quota; update feature/plan mappings and tests. | No provider is active. Recheck provider entries last reviewed 2026-12-15; model rates/capabilities are unconfigured. |
| Before schema release | Review pending migrations from known migration ledger; test expand/contract and RLS/grants; obtain DB owner approval and restorable backup. | App startup never runs migrations. Hosted schema/backup status is unknown. |
| On security incident, key compromise or vendor terms change | Disable affected feature/credential; preserve safe evidence, rotate/revoke through approved custody, assess data/provider effects, notify owners and follow incident/privacy policy. | No live secret inventory, SIEM or incident runbook is configured here. |
| Runtime/platform end-of-support notice | Test new supported Node/platform runtime in isolated CI/staging; update engine, CI, lockfiles and host configuration in separate reviewed changes. | No App Service B1 or selected region was tested; no runtime upgrade window exists. |

## Dependency And Runtime Upgrades

1. Review primary release notes and security advisories for the exact package/runtime. Keep the lockfile authoritative. Do not combine a major framework/runtime migration with unrelated product changes.
2. Keep root frontend and `/backend` upgrades separate so the frontend hosting/deploy boundary remains intact.
3. Run the complete relevant checks under the proposed supported Node version, not only the contributor's machine. Build backend from a clean checkout and exercise health/start/shutdown on the selected host class in isolation.
4. Run integration/migration tests and targeted auth/RLS, private-file, webhook, entitlements, retry/idempotency and failure-path tests affected by the change.
5. Review bundle/runtime/native module compatibility, environment-variable changes, log redaction, memory/CPU and timeout behavior. Update this handoff/runbook only from verified evidence.
6. Deploy only under the approved release procedure. Maintain previous immutable backend artifact; do not assume B1 deployment slots or zero downtime. Obtain explicit approval for any production deployment.

## Migration And Data Lifecycle Maintenance

- Maintain one SQL migration chain at `supabase/migrations/`; do not introduce Prisma/Drizzle or another schema authority.
- Include migration ID, purpose, owner, pre/post schema, lock/availability impact, RLS/grant diff, backup/restore requirement, backward compatibility and rollback/forward-fix in review.
- Test against PGlite and a disposable isolated Supabase project before proposing production. PGlite tests do not establish hosted extension, role, or policy behavior.
- Apply migrations through the database owner's controlled process, never app startup. Separate migration approval from app release. Prefer additive expand migrations followed by later contract migrations.
- Define retention first, then add bounded, idempotent cleanup for private originals, extracted text, audio, jobs, AI recovery output, financial/security records and backups. Currently there is no general retention purge, account deletion or stale-upload reconciliation.
- Restore database and Storage separately into an isolated project at an owner-approved cadence. Verify row/object consistency, migration state, RLS with separate accounts and recovery timings. No current backup plan/entitlement is known.

## Secret, Identity And Key Maintenance

- The application consumes environment variables; Azure Key Vault/managed identity integration is only proposed. Select a secret delivery mechanism and owners before production, then audit access and rotate according to provider/organization policy.
- Maintain a secret register outside source control containing only approved metadata: owner, purpose, secret reference/version, created/expiry/rotation date, dependent systems and revocation test. Never copy secret material into this repository, ticket, shell history, artifact or logs.
- Rotate Supabase elevated server key, upload-signing secret, Polar token/webhook secret and future AI keys through a rehearsed coordinated change. `AI_BYOK_KEYRING_JSON`, if ever used, requires retaining approved key versions for ciphertext decryption until migrated/revoked; do not regenerate or discard keys blindly.
- Perform least-privilege review of service keys, billing admin shared secret, CI identity and operator accounts at the proposed quarterly access review and after staff/role changes.

## Provider, AI And Billing Maintenance

- Provider runtime requires recent verification: source runtime gates use at most 90 days since general verification and 30 days since quota check. Revalidate official docs, rights, endpoint schema, commercial/privacy/retention terms, rate limits and account quota before use. The research registry's date (2026-12-15) is not a live quota balance; no adapter is enabled.
- Model registry and provider rates are empty. Before adding a model, verify exact version, tokenizer, input/output limits, prices (including cached input), privacy/retention, allowed tasks and timeout/ambiguous billing semantics; re-run fixed quality/citation and cost benchmarks.
- Preserve default-deny content use and item-level store/display/summarize/attribution restrictions; review license changes, takedowns and purge effects before source updates.
- Polar SDK/doc API version is pinned/reviewed in the provider record; recheck webhook schema, signature generation, delivery retries, state ordering, refunds and tax terms before SDK/API version changes. Reconcile verified event/order/refund state without treating checkout return as payment.
- Keep Polar and Monetag disabled until plans/products, live sandbox verification, consent, policy and owner/legal approval exist. Re-test Free/Pro/paid/delinquent/canceled/refunded ad and entitlement boundaries on any plan change.
- Monitor usage budgets, reservations, ambiguous outcomes and provider invoices separately. No real task cost or configured global cap exists today.

## Platform, Monitoring And Cost Review

- Preserve the existing frontend host and deployment settings. Confirm production host with its owner; do not infer it from OpenNext/Wrangler config.
- Revisit Azure plan/resource price, quota, availability, runtime, region, backup, monitoring and network costs before any resource change. The current `$6.86/month` estimate prices a different VM's compute only, not B1 or the full system.
- Once approved telemetry exists, trend latency/error by route, RSS/heap and available memory, CPU/event-loop, restart/health, outbound Supabase/provider failures, queue age/retries, storage bytes/grants, actual provider cost and budget alarms. Do not log prompts, document text, tokens, or signed URLs.
- The current `/health/ready` endpoint is static. Use it only for liveness/listener checks until an approved, bounded dependency readiness contract is implemented.
- Configure retention/access/ingestion caps before enabling monitoring; telemetry and alerts can incur cost and contain sensitive operational metadata.

## Owner Decisions Needed To Activate This Plan

Approve maintainers and cadence, Node 24/runtime lifecycle, target platform, SLO and alert thresholds, patch windows, supported-browser matrix, SCA provider, secret custodians/rotation policy, DB migration owner, backup RPO/RTO and restore interval, retention periods, provider review owner, billing reconciliation owner, spend caps and incident contacts. Until those owners and systems exist, this document remains a proposal.
