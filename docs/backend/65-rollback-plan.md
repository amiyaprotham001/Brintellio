# Azure VM Release, Backup, And Rollback Plan

**Prepared:** 2026-12-17
**Status:** RUNBOOK PROPOSAL - NOT EXECUTED
**Target under review:** one Linux `Standard_B2ats_v2` backend VM

No VM, Key Vault, database, backup vault, DNS record, identity, certificate, monitoring resource, or deployment has been created or changed. This runbook requires owner/platform/security approval and an isolated rehearsal first.

## Preconditions

- Owner resolves the existing App Service B1 target vs this newly requested VM target; explicitly approves SKU, region, OS image, budget, expected downtime and owner/on-call.
- `docs/backend/66-deployment-approval-checklist.md` gates are signed. Current security audit status is still NOT PASS: High finding SEC-01 and release/test blockers in `docs/backend/61-release-defects.md` remain open. Resolve or explicitly accept only through the appropriate security/privacy authority before production.
- A supported Node 24 x64 build has passed required checks. Node 26 local results in `docs/backend/62-azure-deployment.md` are exploratory only.
- Production Supabase project/region/plan, installed schema/migration ledger, RLS and storage are verified from authoritative account evidence. A tested backup exists with an agreed RPO/RTO and restore owner.
- Secrets are provisioned and tested using the approved secret-management mechanism. No secret is included in the artifact or deployment command line.
- Backward-compatible database migration and application ordering are approved. The app does not apply migrations at startup.
- Backend DNS/TLS, firewall/NSG, reverse proxy, external health monitor, logs, cost budgets and rollback access are tested in an isolated environment.

## Release Package And State

- Build a backend-only immutable package in protected CI; record commit SHA, lockfile digest, Node version, test report, build ID and archive checksum.
- On the VM, place each release under a versioned immutable path such as `/opt/brintellio/releases/<commit-sha>/`. A controlled `current` symlink may point to the active release. Keep at least the last known-good package and manifest. Set ownership to a non-root service identity and prevent runtime writes to release files.
- Do not package frontend output, `.env*`, private user data, local upload content, test secrets, SQL execution state, or editable runtime artifacts.
- Treat Supabase database and Storage as the authoritative data planes. VM image/disk backup can recover host configuration and binaries but cannot restore remote Supabase data or undo provider side effects.

## Migration Order

1. Record current application release, schema migration ledger, database backup/restore point, storage policy, and provider feature gates.
2. Confirm the previous application version remains compatible with the proposed schema change. Prefer additive/expand-only migrations first; obtain separate database-owner approval and run using the authorized migration operator. Never run a migration from systemd start or an automatic deployment hook.
3. Verify migration output, RLS, constraints, indexes, RPC permissions and a small safe read/write smoke test against an isolated non-production project before production approval.
4. Deploy application code compatible with both pre-migration and expanded schema. Keep workers/AI/billing disabled unless their handlers, credentials, costs and policy have independent approval.
5. Verify metrics and real approved workflows. Remove old schema only in a later separately reviewed contract migration after no active release depends on it and a restore path is proven.

If a migration is destructive or cannot be rolled back safely, stop release. Prefer a forward-fix migration; restoring a database backup can discard legitimate post-backup user writes and requires data-owner approval and an explicit reconciliation plan.

## Deployment Sequence

1. Freeze unrelated releases, confirm the owner-approved maintenance window, capture baseline health/CPU/memory/disk/network and note active commit/schema identifiers.
2. Verify the artifact hash/signature and CI gate. Reject an artifact with missing provenance, tests, dependencies or supported Node runtime.
3. Retrieve only the required production secret versions using the approved managed identity/secret process. Validate presence without echoing values. Keep high-cost integrations and background jobs off by default.
4. Extract to a new release directory; apply correct read-only ownership/permissions; validate Node version, package integrity, config schema and filesystem capacity. Do not run migrations in this step.
5. Point the service to the candidate release using the approved deployment switch. With a single VM and in-place listener, expect a restart/downtime window; do not claim zero downtime or slot swap. A same-host preflight on a private port may be considered only after memory/network use is measured and approval obtained.
6. Restart systemd once. Confirm bounded startup, listener on loopback, service logs free of secrets, `/health/live` 200, `/health/ready` 200, external TLS probe, and authenticated staging/approved synthetic backend route. A static health response alone is insufficient.
7. Observe memory, available system memory, CPU/credit metric, event-loop/API latency, outbound failures, DB/Auth availability, service restarts, disk and logs through the full owner-approved observation window. Stop or roll back on safety threshold breach.
8. Only after backend validation and a separate frontend release approval, configure the fixed BFF `BACKEND_API_ORIGIN` and set `NEXT_PUBLIC_WORKSPACE_API_MODE=bff`. Preserve the current frontend host/workflow and record its independent build/deploy approval. This plan itself makes no frontend change.
9. Mark release active only after owner acceptance and monitoring confirmation. Retain previous package and audit trail for the approved rollback window.

## Trigger To Abort Or Roll Back

Abort before customer traffic or initiate rollback if any of the following occurs:

- process fails to start, repeatedly restarts, or health/TLS checks fail;
- unauthorized or incorrect API response, authentication/RLS regression, elevated 4xx/5xx, request timeout, or unavailable required dependency;
- memory headroom is not maintained, Linux OOM events occur, disk fills, CPU credits are depleted, or the host cannot meet the owner-approved performance envelope;
- schema compatibility or migration verification fails;
- secrets are exposed, logs contain user/private content, or identity/firewall access is broader than approved;
- provider cost/budget guard fails, unapproved worker runs, or billable integration is activated;
- backup/restore proof, alerting or rollback access is missing.

Numerical service thresholds and observation duration must be set by the owner from representative Node 24 / Linux workload measurements before deployment. Do not transplant local health-route numbers as production thresholds.

## Application Rollback

1. Stop the candidate service cleanly using systemd so it receives SIGTERM and its configured shutdown grace. Check logs for `server shutdown complete`; do not force-kill as the normal path.
2. Repoint the `current` release reference to the recorded known-good package, or restore its immutable versioned directory. Verify checksums and runtime config.
3. Restart once and run local/external health and the safe authenticated smoke suite. Confirm the API is serving the expected old commit and compatible schema.
4. If the old binary is incompatible with a migration, do **not** roll back data blindly. Keep the service read-only/offline or put only the affected route into maintenance, preserve evidence, and request an owner-approved forward fix or restore/data-reconciliation plan.
5. Keep BFF/frontend switched to maintenance or the last verified backend route until backend health, Auth/RLS and representative real flows pass. Do not silently change the frontend host.
6. Reconcile any ambiguous external provider/billing operation by provider idempotency/reference and invoice/usage evidence before retry. Application rollback cannot reverse a completed external side effect.
7. Record incident timeline, release IDs, migration IDs, impact, secrets/keys touched, database restore point, provider effects and follow-up owner decisions.

## VM And Data Recovery

- Host recovery: provision/restore only under an approved recovery authorization, restore a protected host image/disk or rebuild a clean approved OS from IaC, reapply hardened configuration, attach the managed identity, retrieve current secrets, restore the immutable backend artifact and verify network/TLS/monitoring. Do not use a VM snapshot as proof of application/data consistency.
- Supabase recovery: follow the actual Supabase plan's backup/PITR/export capability and retention. Record RPO/RTO and restore into a separate isolated project first; verify migrations, RLS, Auth and object ownership. No Supabase recovery entitlement was verified here.
- Storage recovery: verify object and metadata consistency with a provider-supported backup/export plan. Do not assume database backup contains storage bytes or vice versa.
- DNS/TLS recovery: retain the prior TTL/record value and certificate renewal ownership. DNS rollback is not immediate due to resolver caching; test origin directly with the approved host/SNI before changing records.
- Secret recovery: Key Vault/credential versions are separate from VM snapshots. Verify access logs, enabled state and rollback version before cutover; rotate/revoke after compromise instead of restoring a compromised secret.

## Rollback Limitations

- The requested design is one VM. It has no second warm instance, autoscale group, load balancer, or deployment slot. An in-place service restart can interrupt API calls.
- VM/OS disk restore, reserved capacity, static IP recovery, backup retention, DNS propagation, Key Vault recovery and monitoring dependencies have not been designed or priced.
- The VM contains no durable app data by design. Source repository/CI artifacts and Supabase data each need distinct custody and recovery procedures.
- Long-running work is currently disabled/no handlers are registered. If a worker is later enabled, prove lease recovery, idempotency and cooperative cancellation across VM restart before relying on rollback.

## Recovery Test Record

Before approval, rehearse release plus rollback against an isolated Linux environment with the same Node 24 version, service account, filesystem layout, proxy limits, health probe, secret delivery, and representative backend requests. Record exact elapsed time and verify the owner-approved RPO/RTO. No such rehearsal has run for this document.
