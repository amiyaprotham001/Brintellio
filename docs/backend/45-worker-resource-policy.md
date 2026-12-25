# Worker Resource Policy

> **Host selection superseded (2026-12-23):** This document's B1 sizing and limits are not the selected host contract. Azure Linux VM is selected; determine its SKU, capacity and resource policy from approved workload evidence before enabling jobs.

**Status:** IMPLEMENTED BUT NOT MEASURED ON A DEPLOYED VM
**Provisioning:** None. No Azure or Supabase resource was created or changed.

## Approved Placement

The initial worker, if approved, would run in the existing `/backend` Node process on the selected Azure Linux VM, sharing resources with the API. VM SKU and capacity are not approved. No verified Brintellio VM, workload profile, live provider, Supabase region/plan, or representative resource measurement exists. Do not infer application headroom or availability from a proposed SKU.

The worker is opt-in (`BACKGROUND_JOBS_ENABLED=false` by default), requires a registered task handler, and starts with one active job per process. A singleton Postgres claim lock additionally serializes claims across app instances sharing the database. Each type remains disabled in SQL until its handler, timeout, retry, cost and resource requirements are approved. The database caps job timeout at 10 minutes, active submissions at 5 per owner/workspace, schedules at 20 active per workspace, and retry count at 5. These are initial guardrails; owner-approved load and entitlement policy remains a release gate.

Do not run untrusted CPU-heavy parsing, OCR, local embeddings, large media transforms, or inference in this API process. Job/provider implementations must stream or byte-bound I/O, enforce their abort signal, avoid unbounded buffers/child processes and return only result references. A Node worker thread shares the same B1 CPU/RAM and is not a resource-isolation boundary.

## Measurements Implemented

- Each API request log includes active request count, duration, HTTP outcome and process RSS bytes.
- Each job attempt logs duration, process CPU user/system time, sampled peak RSS, active worker jobs and the concurrency limit. CPU includes other concurrent API/process work; it is not attributed solely to the handler.
- Every 60 seconds while the worker is active, a service-only database metrics RPC reports queued/running counts, expired leases, dead letters and oldest queued age. The worker logs those with RSS, CPU time over the sampling window and active concurrency.
- Queue admission and schedule dispatch are bounded. Resource metrics use counts/references only; they do not log job input, document text, prompts, credentials or provider errors.

These are instrumentation hooks, not observed measurements. The worker has no handler registered and does not start in the current checkout; no actual B1 CPU/memory/concurrency/backlog benchmark can be claimed. Measurements need a deployed, approved test environment and representative synthetic workload.

## Provisional Stop/Defer Criteria

Use the existing `docs/backend/20-performance-budget.md` provisional guardrails as a benchmark starting point, not an SLO:

- Keep sustained/peak process RSS under the documented 70% share of listed plan memory (approximately 1.225 GB) until owner/platform defines whether App Service counters include other workers/overhead; retain remaining memory for runtime, GC, buffers and diagnostics.
- Target p95 CPU below 70% during an accepted representative mixed API/job load. Reduce or stop noncritical claims if interactive latency or CPU headroom degrades.
- Keep worker concurrency at 1 per B1 instance. Do not raise it based on queue depth alone; measure database/provider concurrency, memory, CPU and API latency together.
- No execution may exceed its configured job timeout or provider deadline. A cancelled/timed-out handler must stop at a safe side-effect boundary; otherwise retry only when its downstream effect is idempotent.
- Alert/review queue depth, oldest queued age, expired leases, retry/dead-letter growth, schedule lag, RSS, CPU and active API requests. A growing queue is a signal to shed/defer work or investigate; it does not authorize a second paid worker.
- If metrics/health logging fails, fail closed on new billable/unbounded work. The durable ledger remains available for later recovery; do not retry in a tight poll loop.

Stop job admission or disable the affected type if measured headroom is lost, control/API latency regresses, leases repeatedly expire, job backlog age violates its approved target, or cost/usage limits cannot be enforced. No target numerical backlog SLA is set because source/provider cadence and launch traffic are not approved.

## Separate Worker Decision Record

**A separate worker is not currently justified or approved.** There is no deployed B1 baseline, representative handler or measured throughput/duration, so no evidence shows the bounded B1 consumer is insufficient. If later measurements prove isolation, duration, CPU, memory, throughput, or backlog SLO needs cannot fit after tuning, request owner approval before selecting/provisioning anything.

| Required decision | Current answer |
|---|---|
| Why separate worker would be needed | No measured need established. Candidate reasons are repeatable B1 headroom/SLO failure, tasks exceeding the 10-minute execution contract, or untrusted parser isolation that cannot safely share the API process. |
| Where it could run | Not selected. A separately deployed backend worker on an owner-approved Azure compute target is a candidate only after comparing measured workload and isolation requirements. |
| Cost | Unknown and not estimated. Region, schedule/uptime, SKU, networking, database load and provider usage must be priced from current official terms. |
| Resources | Unknown until profiling. Measure peak RSS, CPU time, duration, in-flight provider/database work and queue arrival/service rates first. |
| Free-tier alternatives | Keep the existing single B1 consumer and throttle/defer; use the same PostgreSQL ledger (no separate queue resource); consider Supabase `pgmq`/`pg_cron` only if current project plan/version supports them. Free-tier limits and usage costs are unverified, and these alternatives do not create compute isolation. |
| Operational risk | Extra service identity/secrets, networking, deployment/version compatibility, monitoring, retry ownership, duplicate consumers, data-egress/security surface, cost and incident/on-call responsibility. |

Redis, Azure Service Bus, Azure Functions, Container Apps, Supabase Edge Functions, and a separate App Service plan/worker are not introduced or provisioned. A measured requirement alone is not budget approval; the owner must approve the target and spend separately.
