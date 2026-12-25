# Background Job System

> **Host selection superseded (2026-12-23):** App Service B1 references in this implementation note are historical; the selected backend target is Azure Linux VM. Worker handlers remain disabled until separately approved and measured.

**Status:** IMPLEMENTED BUT NOT VERIFIED AGAINST A LIVE SUPABASE PROJECT OR AZURE VM
**Migration:** `supabase/migrations/20261216130000_background_jobs_and_schedules.sql`

## Decision and Platform Findings

The durable queue is a bounded job ledger in canonical Supabase PostgreSQL. The `/backend` Node process may consume it on the selected Azure Linux VM, one job at a time, only after handlers and capacity are approved. This uses no separate queue product or paid worker. `pgmq` and `pg_cron` were reviewed, but neither is required by this implementation and neither was enabled.

Official Supabase Queues documentation describes `pgmq` as Postgres-native, recommends Postgres 15.6.1.143 or later for the documented extension, and provides logged Basic queues or unlogged queues. The docs describe message delivery within a visibility window; this does not make a consumer's external side effects exactly once. Project-level Postgres version, extension availability, plan entitlements, quotas and queue configuration are unknown.

Official Supabase Cron documentation recommends at most 8 concurrent scheduled jobs and no more than 10 minutes per job. Cron is backed by `pg_cron`; second-based syntax has documented Postgres-version requirements. The project version, extension status, plan limits and current schedules are unknown. Cron is therefore not a deployment prerequisite or runtime dependency here.

## Contract

`background_jobs` stores:

| Contract field | Storage / behavior |
|---|---|
| Job ID | UUID primary key. |
| Owner/workspace | Nullable together for system work; user submissions derive owner from verified `auth.uid()` and require an owned personal workspace. |
| Job type | `news_ingestion`, `academic_ingestion`, `research`, `document_extraction`, `ocr`, `ai_processing`, `embeddings`, `audio_generation`, `speech_recognition`, `digest_generation`, `alerts`, `notifications`, `billing_reconciliation`, `maintenance`. |
| Input reference | Bounded JSON object, up to 8 KiB; references only, never credentials, raw documents or full prompts. |
| Status | `queued`, `running`, `succeeded`, `failed`, `cancelled`, `dead_letter`. |
| Progress | Bounded JSON object persisted by the worker heartbeat. |
| Idempotency key | Unique per owner/workspace/job type, including global system scope. Duplicate submission returns the existing row. |
| Retry count | Bounded count of retries, separate from total attempts. The configured retry limit is snapshotted on submission. |
| Timeout | Per-job integer seconds, 1 through 600, further capped by job-type policy. |
| Result reference | Bounded JSON reference only; must not contain private result text. |
| Error category | Safe enum only; raw provider/exception messages are not persisted. |
| Created/updated | `timestamptz`, maintained on state transitions. |

Per-type policy rows are seeded **disabled**. An operator must enable a type and set its maximum timeout/retries only after an implementation, provider, cost and resource policy are approved. No type is enabled by this migration.

## Execution and Reliability

- `create_background_job` validates the authenticated workspace, enabled type, reference shape, idempotency key and timeout. Workspace row locking makes duplicate admission and active-count enforcement atomic.
- Initial admission cap: 5 queued/running jobs per owner/workspace. A duplicate submission returns its existing job even when the cap is reached. This is a conservative structural guard, not a measured plan entitlement; revise only with workload evidence.
- `claim_background_job` uses `FOR UPDATE SKIP LOCKED`, claims only enabled types with registered handlers, and increments attempts atomically. A singleton database claim lock plus the live-lease check enforces at most one running job across worker instances sharing the same Supabase project; each process also has a fixed concurrency limit of 1.
- Leases expire after the job timeout plus a short grace. Claiming again recovers expired work. If a worker repeatedly crashes past its finite attempts, the row becomes `dead_letter`; a cancellation request is terminally honored instead.
- Heartbeat persists progress and extends the lease. The same heartbeat polls cancellation. Handlers receive an `AbortSignal`; they must honor it at provider and side-effect boundaries. Complete/fail RPCs require the current worker lease, so an expired worker cannot publish late results.
- Timeouts abort the signal and use the retry path. Retryable errors use capped exponential backoff plus jitter; type policies cap retries at 5. Handlers must classify transient/permanent errors explicitly. Unknown exceptions fail closed as non-retryable `internal` errors.
- Worker shutdown stops new claims, wakes the poll loop and aborts active work into retryable recovery. A forced process kill leaves a durable lease for later reclamation.
- User job reads are filtered by RLS owner identity. Cancellation is an authenticated RPC: queued jobs are cancelled immediately; running jobs receive a durable cancellation request.
- The effect ledger has a unique `(effect_type, idempotency_key)` constraint and lease-checked insertion for duplicate-charge/effect prevention. It does not integrate a credit wallet or guarantee exactly-once external payment. A future billing handler must combine internal credit debit and ledger insertion transactionally; external charges additionally require the provider's idempotency key and reconciliation.
- `dead_letter` is terminal and observable, not automatically replayed. No admin replay endpoint or credit/billing provider was added. Any future replay must preserve the effect idempotency key and be audited.

## API

- `POST /api/v1/jobs`: authenticated submission; requires workspace, job type, reference input and idempotency key. Returns `202` after durable acceptance.
- `GET /api/v1/jobs/{jobId}`: owner-scoped status, progress, result reference and safe error category; foreign/missing jobs are indistinguishable `404`.
- `POST /api/v1/jobs/{jobId}/cancel`: authorized cancellation request.
- `POST /api/v1/job-schedules`: creates an owner-scoped recurring interval schedule for an enabled type.
- `DELETE /api/v1/job-schedules/{scheduleId}`: disables an owned schedule.

These are infrastructure contracts, not evidence that an ingestion, research, OCR, AI, audio, notification or billing handler exists. The handler registry is currently empty. The worker remains stopped unless `BACKGROUND_JOBS_ENABLED=true` **and** at least one application handler is registered. API job/schedule admission now also requires a registered, enabled handler; with the current empty registry, creation returns `503 JOB_TYPE_DISABLED` instead of leaving work queued forever. All job types remain disabled by default.

The existing `storage_processing_jobs` and `audio_processing_jobs` tables remain legacy domain queues; no enabled parser/scanner/audio handlers or migration adapter into this generic ledger has been verified. Storage upload/finalize/deletion mutations now fail closed when no processor is available, avoiding durable assets stuck in `queued`/`deleting`. Do not enable both paths for a workflow. Connect a single idempotent handler/adapter before activating those processing features.

## Verification and Remaining Gates

Local PGlite migration tests cover concurrent duplicate submissions, owner RLS, bounded admission, claim/reclaim after a simulated worker crash, retry exhaustion/dead-letter, progress/cancellation, duplicate credit-charge effect keys, recurring schedule coalescing and queue metrics. Unit tests cover bounded concurrency, timeout, retry classification/backoff, cancellation and failed heartbeats. These tests do not validate deployed Supabase role/REST grants, extension/plan availability, real concurrent PostgreSQL load, provider side effects or B1 capacity.

Before activation: apply the migration in an approved non-production Supabase project; verify grants, RLS, current DB version/plan/quota and query performance; register only approved handlers; use service-role credentials solely from the worker process; test restarts and lease overlap; apply provider/cost limits; configure monitoring, retention, alerts and audited dead-letter replay.
