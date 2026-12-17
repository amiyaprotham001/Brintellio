# Privacy and Retention Review

Review date: 2026-12-17  
Scope: data represented in repository code/configuration/migrations. Hosted Supabase, backups, and third-party contracts were not inspected.

## Data Inventory and Flow

| Data class | Repository evidence | Access / processing | Retention evidence |
|---|---|---|---|
| Auth identity and profile | Supabase Auth; account actions and workspace owner foreign keys | Protected UI uses `auth.getUser`; user JWT and RLS scope application rows | User deletion is unavailable in settings. No application deletion workflow or retention schedule found. |
| Workspace and project metadata | `personal_workspaces`, `projects` in `20261211170000_personal_workspaces_and_projects.sql` | RLS binds owner to `auth.uid()`; child projects cascade with workspace | Cascades on Auth deletion, but related non-database objects/jobs may persist. No age purge. |
| Private uploaded files | `storage_assets`, private bucket and object policy in `20261216090000_private_storage_and_processing.sql` | Private bucket; owner/workspace/ready asset read policy; 60-second upload/download grants in backend | Explicit asset delete queues a job; no concrete handler is registered. No age-based purge. Direct Auth deletion does not cascade `storage.objects`. |
| Extracted document text and embeddings/cache | `document_pages`, `document_sections`, `document_processing_cache` in storage migration | RLS enabled; service-role writes; owner read for selected derived rows | Rows cascade with Auth/workspace/asset metadata. No TTL or general purge; cache is persistent. |
| Audio transcripts and jobs | `audio_transcripts`, `audio_processing_jobs`, `storage_processing_jobs` | RLS and owner checks; service-side work intended | No general expiry. Job handler registry is empty; backend worker does not start without handlers. |
| Personal annotations and saved items | `personal_annotations`, `personal_saved_items`, `personal_collections` in `20261216110000_personal_library_and_annotations.sql` | Owner policies and ready-document checks | Cascades with owner/workspace/asset; no age purge or export/delete account service. |
| AI usage metadata | `ai_usage_events`, reservations and budgets in AI/billing migrations | Browser reads are owner-scoped; service-role-only writes | No event-retention schedule. This is usage metadata, not raw prompts. |
| AI recovery output | `ai_usage_reservations.result` in `20261216170000_ai_request_result_recovery.sql` | Service-role-only save/read RPC | Stores complete generated output JSON with no expiry/cleanup. AI gateway is not wired in `backend/src/server.ts`, but the schema is present. |
| Billing and credit data | Polar events/orders/refunds, credit ledger, usage reservations in billing migration | RLS; privileged RPCs; append-only credit ledger | Financial/security retention duration is not stated. Some records cascade; Polar webhook events and credit ledger have no user FK and can remain after Auth deletion. This may be intentional but needs a documented retention basis. |
| Background-job references | `background_jobs.input_ref`, status/progress/result references | Owner reads; server-side workers; SQL rejects some known top-level secret/content keys | Owner/workspace are set null on Auth/workspace deletion for jobs. No job TTL or age purge. The SQL key blocklist only covers named top-level keys, not a general data-loss-prevention policy. |
| Application/provider operational logs | `backend/src/app.ts`, `backend/src/providers/transport.ts`, `backend/src/logger.ts` | Request IDs, route, method, status, timing, resource counts, provider/operation/status; credential field redaction | No log sink retention or deletion period configured in repository. No request bodies/prompts found in these log statements. |
| Browser session cookies | Supabase SSR cookie options in `src/lib/supabase/cookie-options.ts` | HttpOnly, SameSite Lax, Secure in production | Browser/session lifecycle belongs to Supabase Auth configuration; hosted values unverified. |

## Privacy Findings

### Account access, deletion, and data subject requests

`src/components/settings/settings-workspace.tsx:17-24` says privacy controls, export, and account deletion are not connected. Public registration is hard-disabled by `src/lib/auth/registration-readiness.ts:1-5`, but existing/seeded accounts remain. No API/action or database transaction coordinates user deletion with Storage, derived text, jobs, recovery results, billing/ledger, backups, or provider-side data. See SEC-01 in `56-security-audit.md`.

### Storage, derivatives, and AI results

Private bucket policy and signed URL checks are present in source, but service-side processing defaults to disabled and no job handlers are registered. Explicit deletion therefore cannot be represented as completed physical deletion from this checkout. AI result recovery stores output JSON without age expiry; provider use is not active because server gateway/executor wiring is absent. Any future provider integration needs a purpose, consent basis, DPA/retention review, and deletion behavior.

### Logs and secrets

The inspected backend does not log request bodies, document text, prompts, BYOK keys, or provider response bodies. Request/provider operational metadata is logged. Pino redacts known credential field names. This does not establish how deployed log sinks, reverse proxies, monitoring vendors, or support exports retain data.

### External processors and backups

The repository cannot establish live Supabase region/backup retention, vendor support access, recovery windows, or provider data use/retention. No production database/provider was queried. These require owner review of current contractual terms and actual project settings.

## Required Retention Decisions

Before enabling uploads, AI, or account deletion, define approved durations and deletion semantics for originals, OCR/extracted text, transcripts, embeddings/cache, AI output recovery, usage/financial ledger, job references, support/security logs, and backups. Specify which legally required billing/audit records are retained after account closure and whether identifiers are removed or pseudonymized. Implement and test a scheduled, idempotent purge with a deletion ledger that contains no unnecessary content.

## Privacy Decision

Privacy lifecycle is **not ready** for claims of complete export, deletion, or retention enforcement. Account deletion is not available, no general age-based purge exists for user content, and hosted/backup/vendor retention is unverified. Do not describe this repository review as a privacy compliance certification.
