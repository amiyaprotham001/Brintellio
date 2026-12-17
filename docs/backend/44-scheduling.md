# Background Scheduling

**Status:** IMPLEMENTED BUT NOT VERIFIED AGAINST A LIVE SUPABASE PROJECT

## Model

Recurring schedules are durable rows in `public.background_job_schedules`, not timers held only in process memory. The same bounded backend consumer calls `enqueue_due_background_schedules` before claiming work. A restart does not lose `next_run_at`; dispatch locks due schedule rows and atomically inserts an idempotent job before advancing the schedule.

The initial API supports fixed UTC intervals from 60 seconds through 31 days. It does not claim wall-clock/time-zone, weekday, calendar, or DST-aware cron semantics. Use these intervals only for workflows whose product contract accepts elapsed-time recurrence. A wall-clock digest, consent/quiet-hours, delivery window, or DST requirement needs a separately reviewed schedule contract before enabling that feature.

## Reliability and Limits

- User schedule creation requires a verified user, owned personal workspace, enabled job type, stable `scheduleKey`, bounded input reference and interval.
- Duplicate owner/workspace/schedule keys return the existing schedule. The initial maximum is 20 active schedules per workspace, enforced under a workspace row lock; this is a conservative guard, not a measured product entitlement.
- Due schedule dispatch is bounded to 10 per worker iteration (SQL caps any request at 25) and only dispatches types for which the worker has registered handlers. Unsupported/disabled job types are not dispatched.
- Job idempotency key includes the schedule ID and scheduled UTC slot. Concurrent/repeated dispatcher calls cannot create a duplicate job for a slot.
- `coalesce` creates one job for a delayed schedule and advances `next_run_at` to the first future interval. It never creates an unbounded catch-up burst.
- `skip` omits an occurrence that is more than one interval late, then advances to a future slot. It still dispatches a slightly late occurrence within one interval.
- Deleting a schedule disables future dispatch; already queued/running jobs are not implicitly cancelled. Cancel those jobs through the job endpoint if needed.
- Schedule state and job state are separate: dispatcher success does not mean the generated job has completed. The job's normal retry, timeout, cancellation and dead-letter lifecycle applies.

## Supabase Cron and Queues Review

Supabase Cron (`pg_cron`) can run database functions or HTTP work. Official guidance recommends no more than 8 simultaneous cron jobs and 10 minutes per job; exact project plan, extension enablement, database version and current schedule inventory were unavailable. Supabase Queues (`pgmq`) is Postgres-native but requires extension/queue setup and a consumer; project availability and quotas were also unavailable. Neither is enabled or required by this implementation. The durable schedule table and worker polling were selected because the approved initial architecture already uses the PostgreSQL ledger and B1 consumer without an additional resource.

No `cron.schedule()` statement, `pgmq` extension, Edge Function, Redis, Azure Service Bus, hosted worker or external scheduler was provisioned. Revisit `pg_cron` only if measured poll overhead/lag or required wall-clock semantics justify it and the project supports it. Cron should dispatch bounded work, not perform CPU/provider workflows inside the database.

## Verification and Operational Gates

PGlite tests force a schedule overdue, verify one coalesced job, prove a second dispatcher pass creates none, and confirm next-run advancement. Migration tests run no external scheduler and make no live plan/extension claim.

Before enabling schedules, approve frequency, timezone/consent semantics, per-workspace count and provider budget; verify project plan/DB version and load-test schedule locks, queue depth and lag. Monitor oldest due schedule time, dispatch count/failures, queue age, skipped/coalesced occurrences and schedule/job ownership. Keep preview/staging schedules disabled unless using controlled fixtures.
