# Azure VM Deployment Preparation

> **Superseded proposal:** The VM target is now selected by the 2026-12-23 deployment decision. This older preparation document is retained as evidence only; use [`docs/production/10-azure-linux-vm-backend-deployment.md`](../production/10-azure-linux-vm-backend-deployment.md) and [`docs/production/07-deployment-authority-and-release-contract.md`](../production/07-deployment-authority-and-release-contract.md) as current. The App Service B1 conflict text below is historical. No VM provisioning or deployment is authorized by this decision.

**Prepared:** 2026-12-17
**Status:** PREPARATION ONLY - NO AZURE RESOURCE CREATED OR CHANGED
**Target under review:** one Linux VM, `Standard_B2ats_v2`

## Historical Decision Boundary

This document prepares the existing `/backend` Node.js API for a possible VM deployment. It does not authorize provisioning, purchasing, deploying, changing DNS, configuring secrets, running hosted migrations, or changing the frontend host.

This document originally treated App Service B1 versus VM as unresolved. That host conflict is superseded by the 2026-12-23 decision selecting an Azure Linux VM. The specific VM SKU, region, cost, capacity, endpoint, and resource deployment still need explicit approval and current verification.

The frontend target is Cloudflare Workers + OpenNext for the full-stack Next.js app. Local build/preview proof is documented in `docs/production/08-cloudflare-pages-deployment.md`; supported Node 24/Linux, isolated service, and production release gates remain in `docs/production/07-deployment-authority-and-release-contract.md`. Do not deploy Cloudflare or Azure resources without separate approval.

## Target Characteristics And Suitability

Microsoft's current Basv2 size page lists `Standard_B2ats_v2` as **2 vCPUs, 1 GiB RAM, x86-64 AMD EPYC**, with 20% base CPU performance, 60 initial CPU credits, 24 credits banked/hour and 576 maximum banked credits. It has no local/temp disk; managed remote disks are separate billable resources. The VM is burstable: after available CPU credits are consumed, CPU performance is constrained to its baseline until credits accrue.

This is not evidence that the complete application fits. One GiB must accommodate the Linux OS, Azure agents, any TLS reverse proxy, Node, native buffers, concurrent uploads, and operational headroom. A reverse proxy on the same VM further reduces API headroom. Do not deploy CPU-heavy parsing or assume sustained two-core performance from the SKU name.

| Question | Evidence-based finding |
|---|---|
| Node runtime | `backend/package.json` requires `>=24.0.0 <26.0.0`. Use a supported Node 24 LTS x64 build. The available local Node was 26.15.0 and is outside the package engine range; repeat tests on Node 24 before release. |
| Linux/Windows | The application uses Node, Hono, ESM, HTTP, and TypeScript output; no Windows-only backend filesystem/API dependency was found. Linux x86-64 is the proposed VM OS. Windows x64 is technically possible but not the proposed host. Confirm the selected Linux distribution and Node 24 packages before approval. |
| Startup | From `/backend`: `node dist/server.js` (the `start` script is equivalent). Configure a supervised Linux service; do not run the development watcher. |
| Build output | `npm run build` passed locally and TypeScript emits `backend/dist/` (`tsconfig.build.json`). The output is compiled JS plus source maps. The local build used unsupported Node 26 and is exploratory, not a release artifact. Rebuild and test on supported Node 24 in CI. |
| Bind/port | `PORT` defaults to 3000 and `HOST` defaults to `0.0.0.0`. Use an owner-approved internal port (e.g. 3000) and bind to `127.0.0.1` when a same-VM reverse proxy is selected. Expose only the reverse proxy's approved TLS ports; never expose the Node port publicly. |
| Health | `GET /health/live` and `GET /health/ready` return static `{ "status": "ok" }`. `GET /api/v1/health` is the versioned API health route. Readiness currently does not test Supabase or other dependencies; a 200 is not proof those dependencies work. |
| Shutdown | `server.ts` handles SIGINT/SIGTERM, stops worker admission, closes HTTP connections, force-closes after `SHUTDOWN_TIMEOUT_MS` (default 10 seconds), awaits the worker task, and closes Polar. Do not enable work that ignores cancellation. OS/service-manager shutdown was not exercised in this benchmark. |
| Filesystem | No runtime file persistence was found in backend source. `dist/` is a deployable build artifact, not authoritative data. Uploads are buffered in memory (maximum 25 MiB, at most two active backend uploads, 60-second read deadline). Do not persist user files, job state, or backups on local/temp disk. |
| Memory/CPU | Only a local health-route benchmark was measured (below). No Linux VM or representative production workload was measured. Fit is unproven. |
| Database/pooling | Backend uses Supabase Auth/PostgREST/Storage over HTTPS (`fetch`/Supabase JS), not a direct PostgreSQL driver. No application-configured SQL pool or pool limit exists. Do not infer DB connection capacity from the HTTP test; measure outbound in-flight requests and Supabase project limits in approved staging. |
| Request timeouts | No single global API deadline is configured. Auth and Supabase REST calls default to 5 seconds; AI gateway defaults to 30 seconds; frontend BFF generally allows 10 seconds and AI task requests 40 seconds; uploads read for up to 60 seconds; jobs accept 1-600 second timeouts at the route/schema layer. Align any reverse-proxy idle/request timeouts with these contracts and client behavior. |
| Logs | Pino structured JSON goes to stdout. Request logs include request ID, method, route template, response status, duration, active requests, and process RSS. Sensitive fields are redacted. On Linux, forward journald/service output to approved Azure monitoring with bounded retention and access; never enable payload/token logging. |
| Deployment method | Not implemented. Proposal: immutable CI artifact, GitHub Actions with OIDC/workload identity, narrowly scoped Azure RBAC, controlled artifact retrieval, versioned release directories and a systemd restart. No workflow was created. |

## Local Backend Measurement

An actual compiled backend server was run locally with `NODE_ENV=test`, `HOST=127.0.0.1`, `BACKGROUND_JOBS_ENABLED=false`, no Supabase credentials, and no external service calls. The measured endpoint was only `/health/live` over loopback TCP. The runtime was Node 26.15.0 on Windows, outside the declared supported runtime range.

| Metric | Local observation | Limitation |
|---|---:|---|
| Startup working set | First sample 64.1 MiB at about 343 ms after process start; sampled maximum 83.0 MiB over the first 5 seconds | Windows process working set, 25 ms sampling, not Linux VM RSS or Node heap maximum. |
| Idle working set | 66.6 MiB; sampled for 10 seconds | One local process, no proxy, remote dependencies, or Azure guest agents. |
| Request-load sampled working set | 75.6 MiB maximum during a 10-second sample window containing the test burst | Coarse Windows working-set sampling; not a representative peak or a B2ats_v2 measurement. |
| HTTP load | 3,000 requests, concurrency 16, 0 errors, 5,155.1 requests/second | Health-only, loopback; excludes auth, database, storage, business route, TLS, frontend BFF and network latency. Not a capacity or SLO claim. |
| Health-route latency | p50 2.685 ms, p95 5.708 ms, p99 8.109 ms, max 14.331 ms | Same limitations as HTTP load; local desktop scheduler and timing noise apply. |
| CPU | Process accumulated 312.5 ms CPU over a 10-second sampling window that overlapped the 0.582-second request burst | Not isolated to the load interval and not a VM CPU/credit measurement. |
| Database connections | 0 observed by construction: no Supabase configuration and no database route was called | Does not describe configured production operation. No direct SQL pool exists in code. |
| Long-running jobs | Not run; no job handlers are registered and worker was disabled | Worker code supports cooperative cancellation and bounded job timeout, but there is no representative handler to benchmark. |

Build and endpoint commands used: `npm run build`; then `node dist/server.js` on loopback, followed by a bounded 3,000-request local HTTP test. No production URL, Azure subscription, hosted database, provider, paid service, or external user data was touched. The temporary local process was stopped after measurements.

**Conclusion:** These results show the compiled server can start and answer a small health handler on the development workstation. They do not demonstrate that the API plus OS/proxy/monitoring fits in 1 GiB, that the selected VM can sustain its demand, or that customer routes meet latency/resource budgets. Repeat a representative mixed workload on the approved Linux image and supported Node 24 in an owner-approved isolated environment before declaring fit.

## Production Build And Package Proposal

Build only the backend; do not include or overwrite the root Next.js frontend, `.next`, `.open-next`, `wrangler.jsonc`, or frontend deployment configuration.

1. On a supported Node 24 x64 CI runner, run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, and `npm run build` from `/backend`.
2. Run approved security/dependency checks and production-start/health smoke tests against isolated fixtures; retain their run IDs and artifacts.
3. Create an immutable archive containing `backend/dist/`, `backend/package.json`, `backend/package-lock.json`, production dependencies only, a release manifest and checksums. Exclude `.env*`, credentials, test fixtures, `node_modules` development dependencies, repository secrets, local uploads, and hosted migration execution.
4. Store the archive in an owner-approved private artifact location. Deploy to a new versioned release directory; keep the previous known-good release for rollback. Do not build on the production VM or pull mutable branch heads.
5. Start with a systemd unit supervised by systemd, configured to restart on unexpected exit with bounded backoff, non-root service identity, restrictive file permissions, and an explicit working directory. Suggested command: `/usr/bin/node /opt/brintellio/current/backend/dist/server.js`. The exact path, port, Linux distribution, proxy, service hardening and resource controls remain to be designed and tested.

## GitHub Actions Workflow Proposal

No workflow file is added by this preparation. Proposed gates:

1. On pull request: use the locked backend dependencies and Node 24; run backend typecheck, lint, unit/integration tests, supported-runtime build, dependency/security scan, and the frontend checks as separate root-scoped steps. Do not run migrations or use production secrets in CI.
2. On approved release tag: produce and sign/checksum an immutable backend-only artifact; attest the commit, Node version and test results.
3. Require a protected environment with a human deployment approval and GitHub OIDC federation (no long-lived Azure client secret). Grant the deployment identity only the artifact-read and approved VM deployment operations for the approved resource scope.
4. Transfer/pull the artifact through a private, authenticated channel; validate its checksum on the host, create a versioned directory, run smoke checks, then perform a controlled restart. Collect the deployment result and rollback command.
5. Keep frontend workflows, Cloudflare tokens, host settings and deployments unchanged. Do not switch `NEXT_PUBLIC_WORKSPACE_API_MODE` or change `BACKEND_API_ORIGIN` in this workflow unless separately approved.

The Azure identity, resource scopes, repository environment protections, artifact service, deploy mechanism, firewall path, OIDC trust, and workload tests are not configured or verified.

## Health, Logging, Monitoring, And Operational Controls

- Probe `/health/live` for process liveness and `/health/ready` for basic listener readiness. The latter is currently static and dependency-blind; add an owner-approved, bounded dependency-readiness contract before relying on it for customer traffic. Do not make health probes perform unbounded database calls.
- Use an external HTTPS synthetic check through the approved public route in addition to a local service probe. Alert separately on probe failures, service restarts, disk pressure, low available memory, CPU saturation/CPU credit depletion, and dependency failures.
- Collect VM guest memory/CPU/disk/network and systemd restart counts using an approved Azure Monitor/VM Insights design. Collect application stdout JSON with retention and access controls. App request logs already include route-template duration and RSS, but no per-query database span exists.
- Set monitor ingestion caps, retention, access and alerts before enabling collection. Do not assume monitoring is free.
- Run only bounded interactive API/control-plane work on this VM initially. `BACKGROUND_JOBS_ENABLED` stays false: no handlers are registered. Do not run OCR, PDF extraction, audio processing, local embeddings, unrestricted AI, or CPU-heavy work in the API process. Worker threads are not resource isolation.

## Migration Order, DNS, HTTPS, And Backup

- Review schema migrations independently of code deployment. If the new backend release needs a migration, obtain database-owner approval, verify a restorable backup, and apply a backward-compatible expand migration through the existing controlled migration process before application rollout. The server does not run migrations at startup. Avoid destructive schema changes until all dependent releases/data are confirmed; prefer a separately approved later contract migration.
- Confirm the frontend's current Cloudflare host and DNS remain untouched. Owner must approve the backend hostname, DNS provider/zone, VM region, static public IP or approved edge-origin arrangement, and whether Cloudflare proxies the API hostname.
- TLS must cover the backend origin and the Cloudflare-to-origin path if proxying is used. Choose certificate issuance, renewal automation, redirect/HSTS policy and origin verification before DNS cutover. Keep Node bound to loopback behind the TLS reverse proxy; restrict the VM NSG/firewall to approved HTTPS ingress and tightly restricted administrator access.
- Store no authoritative uploads, database state, queue state, or durable user artifacts on the VM. Back up and test restore of the actual Supabase database, Supabase Storage objects, and any approved secret/configuration source. Azure VM disk backup is only for host recovery and does not back up Supabase.
- Detailed release/rollback procedures and approval gates are in `docs/backend/65-rollback-plan.md` and `docs/backend/66-deployment-approval-checklist.md`.

## Sources

- Microsoft, [Basv2-series specifications and CPU credits](https://learn.microsoft.com/en-us/azure/virtual-machines/sizes/general-purpose/basv2-series), checked 2026-12-17.
- Microsoft, [Azure B-series CPU credit model](https://learn.microsoft.com/en-us/azure/virtual-machines/b-series-cpu-credit-model/b-series-cpu-credit-model).
- Microsoft, [Node.js on Azure App Service runtime/port guidance](https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs). This application target is a VM, not App Service; use as runtime/port guidance only.
- Repository evidence: `backend/package.json`, `backend/src/server.ts`, `backend/src/config.ts`, `backend/src/app.ts`, `backend/src/storage/routes.ts`, `backend/src/jobs/handlers.ts`, `backend/src/jobs/runner.ts`, `backend/tsconfig.build.json`, and `docs/backend/11-deployment-topology.md`.
- Price assumptions and price source are recorded separately in `docs/backend/64-cost-estimate.md`.
