# Queue and Worker Decision

> **Host selection superseded (2026-12-23):** Azure Linux VM is the selected backend host, replacing App Service B1. Job-handler registration, budgets, and production worker activation remain separately gated.

**Date:** 2026-12-15  
**Status:** IMPLEMENTED BUT NOT VERIFIED AGAINST A LIVE SUPABASE PROJECT OR AZURE VM
The selected initial pattern is a bounded PostgreSQL job ledger consumed by the backend app on the Azure Linux VM only when explicitly enabled and a handler is registered. The generic ledger, RPCs, owner-scoped job API, interval scheduler, worker lifecycle, and local reliability tests are in place. There are no registered product handlers, no live project verification, no deployed VM or measured workload, and no resource was created.

## Decision

Use Supabase PostgreSQL as both canonical business store and the first durable job ledger/queue. Job state and minimal resource references live in `background_jobs`, introduced through the existing migration chain. A bounded consumer loop may run in the `/backend` Node process on the selected Azure Linux VM only after workload/capacity acceptance. Recurring fixed-interval schedule state is persisted in `background_job_schedules` and dispatched by that loop. Supabase Queues (`pgmq`) and Cron (`pg_cron`) were inspected but are not runtime dependencies; actual plan/version/extension support is unknown. Do not add Redis, Service Bus, Azure Functions, Container Apps, Cloudflare Queues or Supabase Edge Functions for the first release.

This is a queue strategy, not approval to run unbounded AI, document parsing or long CPU tasks on B1. Only measured, time-bounded workloads with accepted resource cost run there. CPU-heavy parsing, OCR, large media processing or tasks that exceed request/plan budgets remain gated for a later owner-approved execution target; no approved product area is dropped.

## Implementation Status and Job Contract

Implementation details and verification are in `43-job-system.md`, `44-scheduling.md`, and `45-worker-resource-policy.md`. All types and job policies are seeded disabled. The worker has no registered handlers and is opt-in. Local migration/unit tests do not establish production or B1 capacity.

Each durable job record should capture only operational metadata:

- Opaque job ID, typed job class/version, status (`queued`, `leased`, `succeeded`, `retryable`, `failed`, `cancelled`), owner ID and workspace/resource references.
- Idempotency key, request/correlation ID, creation/update/scheduled time, `not_before`, bounded attempts and max-age/deadline policy per job class.
- Lease owner/expiry, attempt count and sanitized failure code, result reference and progress counters. Avoid verbose provider errors or user content.
- Payload contains compact, validated parameters and storage/database references only. It must never persist API keys, Supabase access/refresh tokens or whole private documents/prompts by default.
- Indexes support bounded queued-job claim, owner-scoped history/status, lease recovery and cleanup. Retention/archive must be specified per class.

Claim/ack/retry operations are atomic database operations (e.g. transactionally claim the next eligible rows with `FOR UPDATE SKIP LOCKED` or a fixed, reviewed RPC). A lease expires on process death; a periodic recovery makes the job claimable again. Provider side effects and result writes are idempotent by job/resource/version. The queue gives durable at-least-once attempts; it does **not** promise exactly-once external side effects.

For database mutations that enqueue work, persist the business request/task and queue job atomically through one Postgres transaction/RPC or a transactional outbox. Do not update one via REST and enqueue separately while claiming atomicity.

## Worker Execution Boundary

- Start with one worker loop and concurrency 1 per B1 instance; this is a conservative initial limit for the documented 1 vCPU / 1.75 GB B1, not a measured optimum. Keep HTTP request work responsive and establish per-job CPU, memory, provider timeout and output budgets.
- The backend acknowledges App Service restarts/redeploys: stop claiming on shutdown, finish only within bounded grace, retain durable state, release/expire leases and retry safely. A timer in process memory is not durable schedule state.
- A scheduled task should be persisted as `next_run_at` or another durable schedule record. On startup/recovery, use bounded catch-up rules; do not fire a missed schedule indefinitely or create unbounded retry/poll loops.
- User-visible job status APIs must authenticate the caller and filter by verified owner/workspace. Cancellation/retry is an authorized state transition, not direct queue mutation.
- Recheck ownership and entitlement when job starts and before result access. If a resource is deleted, access revoked, plan changes or cancellation arrives, stop safely and discard unpublishable output.
- Normal API routes use request-scoped verified user credentials and RLS. Worker operations are a separate privileged boundary; implement restricted DB permissions/RPCs, fixed `search_path`, narrow allowlisted operations and audit. Do not give every route a service-role credential. The safe worker role/RPC design is a pre-release security gate.
- Queue health measures backlog age, retries/dead jobs, processing latency, memory/CPU and provider usage. No private documents, user keys, access tokens or full prompts in logs.

## Options Compared

| Option | Benefits | Risks/cost | Decision |
|---|---|---|---|
| Synchronous request only | No queue resource/state. Best for short CRUD. | User waits; HTTP/platform timeout; provider outage holds request; not suitable for document, research, AI, translation, TTS or digest workflows. | Keep for bounded CRUD/read operations only. |
| **Postgres jobs table + same-App-Service bounded consumer** | Uses canonical durable DB and existing B1; no additional queue vendor/resource; job and domain state can be atomic; easy history/RLS linkage. | Polling/locking increases DB work; worker competes for B1 CPU/RAM; release restarts and duplicate attempts; privileged worker data access needs a safe narrow role. No independent scaling or isolation. | **Selected first approach** for low-volume bounded jobs, pending measured B1 test and worker authorization review. |
| Supabase Queues (`pgmq`) | Supabase documents a durable Postgres-native queue, message visibility/archival and queue management. No separate Redis-like service. | Extension/version/plan limits and project availability are not verified; message delivery semantics do not make provider side effects exactly once; still needs an executor, security model, cost/quota review and backpressure. | Do not add by default. Re-evaluate against the simple table after a concrete throughput/failure requirement and current project-plan verification. |
| Azure Service Bus / Functions / separate worker | Durable decoupled execution, independent resource scaling and failure isolation. | Adds Azure resources, networking/secrets and ongoing charges; no measured demand or approved spend; VM target does not authorize these add-ons. | Deferred. Requires measured need and separate explicit owner approval. |
| Redis/BullMQ, MongoDB or third-party queue | Ecosystem/functionality available. | Duplicates canonical job state or adds services; extra cost/terms/ops without measured benefit. | Rejected for initial topology. |

## B1 Suitability and Release Gate

B1 has 1 vCPU, 1.75 GB RAM and 10 GB storage per current Microsoft Linux pricing reference. It is a fixed dedicated plan, not an infinite worker pool; app/worker/diagnostics share plan resources. B1 does not provide deployment slots, so redeploy recycles can interrupt processing. App Service Linux runtime must be configured to stay warm only after confirming the relevant setting is supported; queue durability does not depend on `Always On` being enabled.

Before enabling background features, benchmark representative bounded tasks under B1 with frontend/API concurrency, memory, latency, restart, database/RLS and provider failure tests. Set explicit thresholds based on observed results. Do not use an invented workload limit or claim scale capability. If a feature does not fit, preserve it in scope and request owner approval for a suitable execution design/cost rather than silently dropping it or running it unsafely.

## Official Reference

- [Supabase Queues](https://supabase.com/docs/guides/queues) documents its queue as Postgres-native and pgmq-based. This audit does not establish project-plan availability or billable limits.
- [Azure App Service plan resource sharing and billing](https://learn.microsoft.com/en-us/azure/app-service/overview-hosting-plans)
- [Azure B1 Linux plan listing](https://azure.microsoft.com/en-us/pricing/details/app-service/linux/)
- [Azure App Service deployment slots require Standard, Premium or Isolated](https://learn.microsoft.com/en-us/azure/app-service/deploy-staging-slots)
