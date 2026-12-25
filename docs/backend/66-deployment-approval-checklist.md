# Azure Backend Deployment Approval Checklist

**Prepared:** 2026-12-17
**Current state:** NOT APPROVED FOR DEPLOYMENT
**Execution performed:** Documentation and local-only benchmark; no Azure or production resource operation

This checklist is for explicit owner/platform/security approval after evidence is attached. Checking items in this document is not itself a deployment command or authorization. Do not deploy until every blocking item has an accountable owner and evidence.

## A. Target And Architecture Approval

- [x] Backend target: Azure Linux VM selected by owner instruction dated 2026-12-23; this supersedes App Service B1. This records target selection only and is not resource/deployment approval.
- [ ] Run supported Node 24/Linux OpenNext build and preview; verify Next SSR, middleware, Server Actions, callback, dynamic handlers, authenticated API/BFF, and private caching against isolated services.
- [ ] Classify the existing untagged public VM before any access/deployment. It is not an approved staging target; NSG currently allows SSH 22 and TCP 2202 from any source. Use a dedicated isolated staging VM or obtain explicit owner approval and a network-hardening change before reusing it.
- [ ] Approve VM SKU `Standard_B2ats_v2` with clear acceptance that it is 2 vCPU, 1 GiB RAM and 20% burstable CPU baseline; attach representative Linux measurements demonstrating the whole host/application stack fits. Current evidence is only a Windows/Node 26 local health-route test and is not sufficient.
- [ ] Select region, subscription, resource group, OS distribution/version, architecture, availability/restore requirements, instance count and capacity/quota; verify live availability and price with the resource owner.
- [ ] Approve complete monthly cost envelope, alerts/budgets, billing owner and maximum spend. The `$6.86/month` figure is VM compute-only in East US and is not a total.
- [ ] Name service owner, security owner, database owner, DNS/domain owner, deploy approver, rollback operator and incident contact/on-call.
- [ ] Define availability target, maintenance window, maximum planned/unplanned downtime, traffic profile, RPO/RTO and observation window.

## B. Application And Capacity Gates

- [ ] Rebuild with supported Node 24 x64. Backend package engine is `>=24.0.0 <26.0.0`; local Node 26 build/test results do not clear this gate.
- [ ] On an approved isolated Linux test host with the intended VM shape, record startup, idle and peak system/process memory; CPU and CPU credits; authenticated concurrency; p50/p95/p99 request duration; throughput; event-loop delay; outbound Auth/REST in-flight requests; database/Supabase limits; upload peaks; restart and long-job behavior.
- [ ] Test the actual BFF-to-backend path over TLS and representative authenticated routes with sandbox/test data; separate DNS, TLS, BFF, Auth, Supabase REST/Storage and application spans.
- [ ] Agree measurable acceptance thresholds with evidence. Do not claim fit from the health endpoint microbenchmark or from theoretical CPU/RAM.
- [ ] Keep `BACKGROUND_JOBS_ENABLED=false`; verify there are still no registered handlers. Do not run OCR, PDF extraction, audio workloads, local embeddings, or unrestricted AI on the API process.
- [ ] Review 25 MiB buffered upload / two-active-upload behavior against the 1 GiB whole-VM envelope and approved upload path.
- [ ] Confirm direct DB connection pooling is not assumed. If a future direct PostgreSQL connection is introduced, define connection pool caps and total connections across all replicas before release.

## C. Security, Privacy, And Secrets

- [ ] Resolve release/security blocker SEC-01 (High account-deletion/private-data erasure) or obtain a documented, time-bounded exception from the correct security/privacy authority. Current audit/release documents remain NOT PASS.
- [ ] Close or explicitly disposition the browser/E2E blockers from `docs/backend/61-release-defects.md`; run supported-Node real-backend tests without contacting production or using production user data.
- [ ] Verify all hosted migration, RLS, role/grant, storage bucket, Auth/JWT, service-key privilege and private object controls in the correct isolated/production project by authorized reviewers.
- [ ] Approve a VM managed identity and least-privilege Key Vault access; implement and test a non-persisting secret-to-environment startup mechanism. The application currently reads environment variables only; no Key Vault integration exists.
- [ ] Populate only owner-approved secret versions for `SUPABASE_SECRET_KEY`, `STORAGE_UPLOAD_SIGNING_SECRET` and any explicitly enabled provider keys. Keep them out of Git, artifacts, client variables, terminal history and logs.
- [ ] Set `NODE_ENV=production`; configure the approved `SUPABASE_URL` plus publishable key; confirm production startup validation and least-privileged operations.
- [ ] Leave AI proxy/keys, BYOK key ring, Polar billing/refunds, Monetag and background jobs disabled until separately approved and provider sandbox/end-to-end evidence is attached.
- [ ] Approve data region, residency, privacy notice/terms, processors, retention/deletion, data egress, backup retention and breach-response owner.
- [ ] Review log redaction and verify no tokens, keys, user prompts, document text, upload contents, or private query values are retained in stdout, proxy logs, VM disk or monitoring.

## D. Network, DNS, TLS, And Frontend Boundary

- [ ] Approve backend FQDN, DNS provider/zone, static IP or edge-origin model, owner, TTL and propagation window.
- [ ] Configure NSG/host firewall so only approved public TLS ingress reaches the reverse proxy and administrative SSH is restricted to approved management sources; do not expose port 3000 or database ports.
- [ ] Select and test Linux TLS termination/reverse proxy, origin certificates, HTTPS redirect/HSTS, origin verification, request/body/idle limits, rate controls and renewal monitoring.
- [ ] Verify health check paths and alerting externally; acknowledge `/health/ready` is currently static and does not verify dependencies.
- [ ] Use active OpenNext/Wrangler settings for Worker preview/deployment; production rollout remains separately approval-gated.
- [ ] Configure the Worker's server-side backend origin and prove login, token forwarding, origin/error handling and relevant upload flows against an isolated VM target. Keep the VM origin out of browser-visible variables.
- [ ] Confirm certificate covers browser/frontend-to-edge and edge/BFF-to-backend hops, and that secret/API origin is never exposed to browser bundles.

## E. Release, Migration, Backup, And Rollback

- [ ] Approve protected CI environment, GitHub OIDC trust, artifact provenance/checksum, minimal Azure RBAC and deploy mechanism; no GitHub workflow or identity has been configured here.
- [ ] Build backend-only artifact on supported runtime, run tests/security scan, exclude secrets and frontend files, and verify production start from a fresh Linux host.
- [ ] Approve systemd service account, privilege reduction, read-only release tree, writable paths, restart/backoff behavior, stop timeout and resource limits.
- [ ] Approve schema migration separately from code deployment; attach reviewed expand/contract plan, migration owner, backup/restore point and confirmation that startup never auto-migrates.
- [ ] Define and exercise Supabase database backup/PITR/export and private object backup/restore. Verify plan entitlement, retention, restoration integrity and RPO/RTO; VM snapshots do not back up Supabase.
- [ ] Rehearse candidate deploy, real workflow verification, process restart, last-known-good binary rollback, schema compatibility/forward-fix, DNS/TLS recovery and secret rollback with measured durations.
- [ ] Confirm alert routing, log access/retention, disk pressure alerts, CPU credit/available memory thresholds, synthetic request checks, billing limits and incident escalation.
- [ ] Approve maintenance window and customer communication for single-VM in-place restart downtime; do not claim zero downtime.

## F. Service And Cost Review

- [ ] Verify Azure Retail API/Pricing Calculator rates for the actual region, OS, hours, public IP, OS disk, backup, monitoring, bandwidth and taxes; attach cost estimate and subscription-specific offer/quota evidence.
- [ ] Confirm Supabase plan, region, database/storage/Auth quotas, overage rates, backups/PITR, commercial rights and post-free-tier costs.
- [ ] Confirm current provider costs and terms for AI, OCR/PDF/audio, email, billing, ad monetization, domain/DNS, support, logging and egress. Do not count free-tier/trial credits or speculative Monetag revenue as steady-state funding.
- [ ] Set cost alerts and hard application/provider budgets. Missing rates/budgets keep billable features fail-closed.
- [ ] Decide whether monitoring and backup costs are within approved budget; estimate at production retention/volume rather than assuming the free tier.

## Final Owner Decision Record

Complete by the authorized owner/platform/security approvers after all evidence above is attached:

| Decision | Owner entry |
|---|---|
| Backend target | Azure Linux VM selected; VM provisioning/deploy NOT approved |
| Subscription / region / OS / SKU / instance count | PENDING |
| Monthly maximum spend and alert owner | PENDING |
| Downtime, SLO, RPO, RTO and traffic profile | PENDING |
| Security/privacy disposition of SEC-01 and remaining release gates | PENDING |
| Database migration and backup/restore approver | PENDING |
| Secret custody / managed identity / rotation owner | PENDING |
| DNS/TLS/network owner | PENDING |
| Frontend target | Cloudflare Workers + OpenNext selected; production deployment NOT approved |
| Deployment approval and date | **NOT GRANTED BY THIS DOCUMENT** |

## Final Status

**STOP - do not provision, purchase, deploy, change production resources/DNS, apply hosted migrations, or cut over frontend traffic.** Target selection and local Worker proof are complete, but supported-runtime/integration validation, VM SKU/capacity/cost, release/security gates, and deployment approvals remain open.
