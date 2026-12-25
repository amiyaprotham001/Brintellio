# Job And Document Pipeline Report

**Overall status:** Queue primitives exist; business workers and document/media processing are not operational.

## Generic Jobs

- Tracked migration `20261216130000_background_jobs_and_schedules.sql` defines `background_jobs`, job type policies, schedules, leases, retries/dead-letter, cancellation and service RPCs.
- `backend/src/jobs/runner.ts` claims/heartbeats/completes/fails jobs. `createJobHandlers()` registers only `billing_reconciliation`, and only when a configured Polar billing service is supplied (`backend/src/jobs/handlers.ts:11-45`). The server starts a worker only when `BACKGROUND_JOBS_ENABLED=true` and at least one handler is present (`backend/src/server.ts:48-54`). Other business job handlers do not exist; the example keeps the worker disabled.
- Existing job tests cover generic worker behavior and PGlite queue operations. No live handler, VM restart/recovery, completed business side-effect, throughput, resource, lease/cancellation across process exit or real dead-letter alert has been tested.
- The route/SQL composite response mismatch was fixed locally: API parses returned DB columns but projects only its documented public DTO. `backend/tests/unit/jobs-routes.test.ts` verifies full RPC rows and that lease/internal fields do not leak.
- Schedule RPCs are generic; no production registration or scheduler ops monitoring exists.
- The readiness migration terminalizes expired final-attempt storage/audio/document leases, updates asset failure state, bounds transient document retries, and releases a claim that completes during shutdown. The ordered PGlite chain test covers those paths; real external workers/providers remain unconfigured.

## Intended Feature Jobs And Current State

| Job type | Intended feature | Real handler | Processor/provider | Current state |
|---|---|---|---|---|
| `news_ingestion`, `academic_ingestion` | Discover/source ingestion | None registered | Provider registry empty; rights not approved | DISABLED |
| `research`, `digest_generation`, `alerts`, `notifications` | Research/digest/alert/delivery | None registered | No feature API/persistence/provider adapter | DISABLED |
| `document_extraction`, `ocr`, `embeddings` | Document processing/index | None registered | No real parser/OCR/malware scanner/embedding model | DISABLED |
| `ai_processing` | AI task | None registered; AI gateway not wired to server | Model registry empty | DISABLED |
| `audio_generation`, `speech_recognition` | Listen/audio | None registered | No provider or audio processor | DISABLED |
| `billing_reconciliation`, `maintenance` | Billing recovery/purge | Billing reconciliation conditionally registered when Polar service is configured; maintenance none | Polar credentials, approved policy, and worker enablement required | DISABLED BY DEFAULT / NOT LIVE-VERIFIED |

## Document Lifecycle

Expected lifecycle: owner/workspace authorization → bounded upload grant → private object upload → signature/MIME/size validation → scanner/parser in isolation → durable processing job → extraction/chunk/index → ready/failed result → owner-authorized view/download/delete.

Actual source state:

- Backend storage routes and Supabase repository/provider exist for signed asset grant, raw transfer, finalize/status/download/delete.
- File validation enforces allowed kinds, declared size and basic signatures (`backend/src/storage/file-validation.ts`). `%PDF-` prefix checks are preliminary format identification; not full structural validation or a malware scan.
- Upload storage is private by default and bounded in application code; per-owner quota row provisioning is absent for new users. Processing is explicitly disabled by default (`backend/src/storage/supabase-service.ts:6-10`).
- Frontend routes call `/api/v1/documents/**`; backend exposes a different generic storage route family. No adapter currently aligns upload/list/status/retry/viewer/content/chat DTOs.
- No registered real PDF parser, OCR service, archive extractor, audio processor, malware scanner, parser sandbox, virus database refresh, document indexing, citation/RAG retrieval or processing retry exists.
- No stale pending upload reconciliation, derived object purge, dead-letter handler or age-based retention process exists.
- Frontend document UI disables upload when capabilities are unavailable; preserve that fail-closed behavior rather than claiming success.

## Safe Activation Requirements

- Owner-approved private storage limits/budget/retention and quota provisioning; no inferred default quota.
- Real antivirus integration or fail-closed state, file magic plus robust parser validation, archive/decompression ceilings, MIME/size bounds, memory/time/concurrency limit, least-privileged isolated worker.
- Register exactly tested handlers; idempotency keys/fingerprints and atomic external-effect ledger; bounded exponential backoff with jitter/max attempts, terminal dead-letter transition and alert.
- Keep API and worker as separate systemd processes or explicit supervised roles. Measure CPU/RSS before concurrency; do not run unbounded OCR/audio on a small VM.
- Frontend/API DTO adapter, owner-scoped status/errors/loading/empty/retry/cancel and real isolated browser/integration workflow.
- Per-class data lifecycle and idempotent deletion across original/derived files, extracted text, indexes, notes, jobs and audit references.

## Tests And Evidence

- Backend unit suite and PGlite integration suite passed as local checks; the full ordered migration chain includes all 14 migrations. The current workstation uses Node 26.15.0, outside the declared range, so these are not supported-runtime release evidence; see `13-remediation-and-acceptance-report.md`.
- PGlite/mock tests are not hosted Storage access, scanner/parser execution, work scheduling, real OCR/audio, retry recovery, throughput or Linux resource evidence.
- No external worker/provider was called. Processing status remains **NOT OPERATIONAL / NOT VERIFIED**.
