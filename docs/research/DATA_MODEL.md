# Brintellio Data Model and Database Blueprint

Status: proposed schema. Supabase PostgreSQL is the single primary database. Actual SQL migrations must be generated, reviewed, and tested before implementation/deployment. This blueprint avoids presenting private data as publicly accessible.

## 1. Conventions and ownership

- UUID PKs (`gen_random_uuid()`), UTC `timestamptz`, `created_at`/`updated_at` as applicable. FK columns indexed when used for joins/deletion. Use constrained enums or `text` plus CHECK for stable status fields; use `jsonb` only for versioned, non-authoritative provider metadata/payloads.
- `auth.users` is authoritative identity. Domain `profiles.user_id` references it with `ON DELETE CASCADE`. `owner_user_id` and `workspace_id` are explicit, not buried in JSON.
- All user-owned rows have one direct owner or workspace scope. Workspace access is determined by membership and role; personal workspace initially has only its owner. Cross-user data access is denied by RLS.
- Database privileges: client role receives only needed table/view privileges; migrations use controlled deployment credentials; service role is server-side only and used sparingly. Never expose service key or provider secrets in client-readable tables.
- External/public source metadata can be shared read-only where legally appropriate. User saves, source queries/history, documents, notes, conversations, reports and usage details remain private.

## 2. Relational schema catalog

The following are candidate relations; combine/drop tables when there is no independent lifecycle or query benefit. All listed private entities are RLS-protected.

### Type and schema conventions

Unless a table is explicitly shared/catalog data, use `uuid` primary/foreign keys; `timestamptz` in UTC; bounded `text` for identifiers/statuses with CHECK constraints; `boolean` for flags; `integer`/`bigint` for counters and byte sizes; `numeric` for monetary amounts (never floating point); `jsonb` only for versioned, validated provider metadata or safe job payloads. Large user text belongs in explicitly retained text columns, not `jsonb`. Use nullable dates when source truth is unknown. Every private content relation carries a direct `owner_user_id` or derives access through a parent that does; never rely on an unvalidated polymorphic resource ID for authorization.

`user_preferences` is the initial home for user settings (locale, theme, digest defaults and personalization) so a separate `user_settings` table is unnecessary unless settings gain a distinct access/lifecycle requirement. `alerts` handles topic and keyword monitoring, so a separate `topic_subscriptions` table is intentionally not created; `user_topics` remains for feed personalization/follow state. `article_cluster_items` is required as the join relation; it was omitted from the original candidate list because clusters are many-to-many. The logical catalog below is a blueprint, not copy/paste SQL: column lengths, enums, nullability and generated fields are to be fixed in reviewed migrations.

| Relation | Key columns and role | Constraints, indexes, ownership, retention |
|---|---|---|
| `profiles` | PK/FK `user_id → auth.users.id`; display name, avatar, locale | One per user; user self read/update. Cascade on account deletion. |
| `user_preferences` | `user_id`, language, theme, digest defaults, personalization | Unique user; self RLS; export with account. |
| `workspaces` | id, `owner_user_id`, kind, name | Owner FK; create personal workspace at onboarding; unique personal workspace per owner (partial unique index). |
| `workspace_members` | workspace_id, user_id, role | Unique pair; role CHECK (`owner`,`admin`,`member`,`viewer`); indexes by user and workspace. Team roles dormant until collaboration release. |
| `projects` | workspace_id, creator, name, description, status | Index workspace/updated_at; accessible through workspace policy. |
| `sources` | publisher identity, type, canonical homepage, language, status | Shared catalog; uniqueness on normalized source identity; operational write permissions. |
| `source_feeds` | source_id, feed URL, kind, schedule, last status, etag/modified | Unique endpoint per source; validate URL/outbound policy; secrets (if any) never exposed through user policy. |
| `articles` | source_id, canonical_url, title, description, published_at nullable, fetched_at, language, hash, rights_class | Unique canonical source key; indexes `(published_at DESC)`, source, language, hash; FTS GIN on normalized searchable fields. Separate published and fetched time. |
| `article_versions` | article_id, content hash, extracted text/excerpt, extractor version, rights state | Unique article/hash; retention according to license; do not store full copyrighted text by default. |
| `article_clusters` | cluster metadata, algorithm version, created_at | Platform-level; confidence belongs to cluster membership and never implies factual equivalence. |
| `article_cluster_items` | cluster_id, article_id, assigned_at | Unique pair; indexes both sides. |
| `article_summaries` | article/version, kind, language, text, prompt/model version, status | Unique `(article_version_id, kind, language, prompt_version)`; citations separately or validated structured payload. |
| `topics` | slug, label, optional description, visibility | Unique normalized slug; differentiate catalog topics from user-private topics if introduced. |
| `user_topics` | user_id, topic_id, interest/follow state | Unique user/topic; private RLS. |
| `research_tasks` | owner/workspace/project, question, status, progress, idempotency key, cancel flag, timestamps, safe error code | Unique `(owner_user_id,idempotency_key)`; status/created index; owner RLS. |
| `research_steps` | task_id, sequence, step kind/status, progress, safe output/ref, timestamps | Unique task/sequence; task owner access; size caps; redact secrets. |
| `research_sources` | task_id, source/article/document reference, URL, retrieved_at, relevance, evidence text/ref | Unique task/reference; require real provenance; owner via task. |
| `research_reports` | task_id, version, report text, status, limitations, created_at | Task FK; owner via task; citations must map to research_sources. |
| `documents` | owner/workspace, storage key, name, MIME, size, checksum, status, retention, timestamps | Private bucket; key unique; per-owner checksum dedupe optional; strict access. |
| `document_pages` | document_id, page/slide/sheet/section locator, extracted text | Unique document/locator; page ordering index; private. |
| `document_chunks` | document_id, ordinal, text, locator, token estimate, `tsvector` | Unique document/ordinal; GIN FTS; private; chunk size and text retention policy. Embedding column/table deferred. |
| `document_processing_jobs` | document_id, job idempotency, extractor/version, state, attempts, error class | Unique idempotency; status index; internal worker writes, owner may view safe status. |
| `conversations` | owner/workspace, title, context mode, created/updated | Owner RLS; owner+updated index. |
| `messages` | conversation_id, role, content, state, task/model metadata, sequence | Unique conversation/sequence; role CHECK; private; prompt retention/erasure policy. |
| `message_sources` | message_id, source kind and source FK/reference/locator | Unique message/reference; citations validated and access-checked. |
| `saved_items` | owner/workspace, resource type/id, optional note | Unique scope/type/resource; app validates referenced resource access. Avoid polymorphic FK without validation. |
| `collections` | owner/workspace, name, description | Scope access; unique normalized name per scope if desirable. |
| `collection_items` | collection_id, resource type/id, position | Unique collection/resource; order index; validate resource access. |
| `notes` | owner/workspace, body, optional resource ref | FTS; private; export/delete with owner. |
| `highlights` | owner/workspace, resource reference, quoted text, locator, note | Enforce source/document access and excerpt limits. |
| `audio_assets` | owner/workspace, storage key, source ref, voice/format/duration/state | Private object; owner RLS; object lifecycle linked to row. |
| `audio_jobs` | owner, input reference/hash, state, provider/model, attempts, idempotency | Unique owner/idempotency; retry/status indexes; avoid duplicate billable work. |
| `alerts` | owner/workspace, query/topic, cadence, timezone, next_run, active | Private; schedule checks and active+next_run index. |
| `notifications` | owner, kind, safe payload, read_at, created_at | Owner RLS; owner/created index; bounded retention. |
| `ai_model_registry` | provider/model ID, capabilities, context, allowed tasks, enabled | Admin-managed; only non-secret fields; capability versioning. |
| `user_ai_credentials` | owner, provider, encrypted credential envelope/key version, timestamps | Future only; no client read; managed encryption/KMS and rotation/revocation design required before use. |
| `ai_usage_logs` | user/workspace, provider/model/task, tokens, estimated/actual cost, status, correlation, time | Append-only; index owner/time and provider/time. Never store prompt/body/API key. Aggregate/retention policy. |
| `usage_quotas` | scope/plan, feature, window, max units, effective dates | Controlled writes; config-driven entitlement rules. Do not hardcode quotas throughout code. |
| `usage_counters` | scope, feature, window boundaries, used/reserved units | Atomic quota reservation/settlement; unique scope-feature-window; internal writes. |
| `usage_reservations` | actor/workspace, feature, units, idempotency, status, expiry | Pending quota hold for asynchronous work; unique actor-operation key; expire/reconcile safely. |
| `subscriptions` | owner/workspace, provider refs, entitlement state, period dates | Future; never trust browser; signed/idempotent billing webhooks. |
| `background_jobs` | type, versioned payload, status, priority, attempts/max, next_run, lease, idempotency, timestamps, safe error | Unique idempotency key within scope; indexes `(status,next_run,priority)`, lease expiry. Payload contains identifiers, not secrets/private body. |
| `audit_logs` | actor, action, resource type/id, outcome, correlation ID, timestamp | Append-only, restricted reader; exclude secrets and content. Retention policy required. |

### Minimum column contract

The prior catalog describes intent and key columns. This field contract makes the implementable minimum explicit while leaving optional metadata out until a use case requires it. Types follow the convention above; `FK → table.column` identifies ownership/provenance edges. Add `created_at`/`updated_at` to mutable entities and appropriate `created_at` to immutable/append-only records. Statuses are constrained enums or CHECKed text; payload JSON is versioned and validated.

| Table | Minimum non-audit fields and key constraints |
|---|---|
| `profiles` | `user_id uuid PK/FK → auth.users.id`, `display_name text`, `avatar_path text NULL`, `locale text`, `created_at`, `updated_at`. |
| `user_preferences` | `user_id uuid PK/FK`, `language text`, `theme text`, `timezone text`, `digest_settings jsonb`, `personalization jsonb`; validate supported values/schema. |
| `workspaces` | `id uuid PK`, `owner_user_id uuid FK`, `kind text`, `name text`, `created_at`, `updated_at`; unique owner where `kind='personal'`. |
| `workspace_members` | `workspace_id uuid FK`, `user_id uuid FK`, `role text`, `joined_at`; PK/unique `(workspace_id,user_id)`, role CHECK. |
| `projects` | `id uuid PK`, `workspace_id uuid FK`, `created_by uuid FK`, `name text`, `description text NULL`, `status text`; index `(workspace_id,updated_at DESC)`. |
| `sources` | `id uuid PK`, `source_type text`, `canonical_key text UNIQUE`, `name text`, `homepage_url text NULL`, `language text NULL`, `status text`, `rights_class text`; operational fields restricted. |
| `source_feeds` | `id uuid PK`, `source_id uuid FK`, `feed_url text`, `feed_kind text`, `poll_interval_seconds int`, `etag text NULL`, `last_modified text NULL`, `next_fetch_at timestamptz`, `last_status text`; unique normalized endpoint. |
| `articles` | `id uuid PK`, `source_id uuid FK`, `canonical_url text`, `original_url text`, `title text`, `description text NULL`, `published_at timestamptz NULL`, `published_at_confidence text`, `fetched_at timestamptz`, `language text NULL`, `content_hash text NULL`, `rights_class text`; unique `(source_id,canonical_url)` after conservative normalization. |
| `article_versions` | `id uuid PK`, `article_id uuid FK`, `content_hash text`, `permitted_text text NULL`, `excerpt text NULL`, `rights_state text`, `extractor_version text NULL`; unique `(article_id,content_hash)`, retention-aware. |
| `article_clusters` | `id uuid PK`, `label text NULL`, `algorithm_version text`, `created_at`; platform-owned. |
| `article_cluster_items` | `cluster_id uuid FK`, `article_id uuid FK`, `confidence numeric`, `assigned_at timestamptz`; unique pair and indexes both directions. |
| `article_summaries` | `id uuid PK`, `article_version_id uuid FK`, `summary_kind text`, `language text`, `body text`, `schema_version text`, `prompt_version text`, `model_ref text`, `status text`; unique version/kind/language/prompt version. |
| `topics` | `id uuid PK`, `slug text UNIQUE`, `label text`, `visibility text`, `created_at`; public catalog writes restricted. |
| `user_topics` | `user_id uuid FK`, `topic_id uuid FK`, `interest_score numeric NULL`, `followed_at timestamptz`; unique user/topic. |
| `research_tasks` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `project_id uuid NULL FK`, `question text`, `scope jsonb`, `status text`, `progress_stage text`, `idempotency_key text`, `cancel_requested_at timestamptz NULL`, `deadline_at timestamptz`, `started_at/completed_at timestamptz NULL`, `error_code text NULL`; unique actor/idempotency. |
| `research_steps` | `id uuid PK`, `task_id uuid FK`, `sequence int`, `step_type text`, `status text`, `safe_result jsonb NULL`, `started_at/completed_at timestamptz NULL`; unique task/sequence. |
| `research_sources` | `id uuid PK`, `task_id uuid FK`, exactly one of `article_version_id/document_id/source_id uuid NULL FK` (`source_id → sources.id` for retrieved external sources), `canonical_url text NULL`, `title text`, `retrieved_at timestamptz`, `locator jsonb NULL`, `excerpt text NULL`, `relevance numeric NULL`; citation must resolve to a stored record and source URL. |
| `research_reports` | `id uuid PK`, `task_id uuid FK`, `version int`, `body text`, `limitations jsonb`, `status text`, `created_at`; unique task/version. |
| `documents` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `project_id uuid NULL FK`, `storage_key text UNIQUE`, `display_name text`, `declared_mime text`, `verified_mime text NULL`, `byte_size bigint`, `checksum text`, `status text`, `retention_class text`; private bucket only. |
| `document_pages` | `id uuid PK`, `document_id uuid FK`, `locator jsonb`, `page_order int`, `extracted_text text`, `extractor_version text`; unique document/order and document/locator. |
| `document_chunks` | `id uuid PK`, `document_id uuid FK`, `page_id uuid NULL FK`, `ordinal int`, `locator jsonb`, `body text`, `token_estimate int`, `search_vector tsvector`; unique document/ordinal, GIN FTS. |
| `document_processing_jobs` | `id uuid PK`, `document_id uuid FK`, `background_job_id uuid NULL FK`, `idempotency_key text`, `extractor_version text`, `status text`, `attempts int`, `safe_error_code text NULL`; unique document/key. |
| `conversations` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `title text NULL`, `context_mode text`, `created_at`, `updated_at`; owner/scope index. |
| `messages` | `id uuid PK`, `conversation_id uuid FK`, `sequence int`, `role text`, `body text`, `status text`, `model_ref text NULL`, `created_at`; unique conversation/sequence. |
| `message_sources` | `id uuid PK`, `message_id uuid FK`, exactly one typed source FK, `locator jsonb NULL`, `citation_order int`; unique message/source/locator. |
| `saved_items` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, one validated resource reference, `note text NULL`, `created_at`; unique scope/resource. |
| `collections` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `name text`, `description text NULL`; unique normalized name per scope. |
| `collection_items` | `id uuid PK`, `collection_id uuid FK`, one validated resource reference, `position int`, `added_at`; unique collection/resource. |
| `notes` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `resource_ref jsonb NULL`, `body text`, `search_vector tsvector`; private FTS. |
| `highlights` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `resource_ref jsonb`, `locator jsonb NULL`, `quoted_text text`, `note text NULL`; validate referenced access and excerpt policy. |
| `audio_assets` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `source_ref jsonb`, `storage_key text UNIQUE`, `provider text`, `voice text`, `format text`, `duration_seconds int NULL`, `status text`; private object. |
| `audio_jobs` | `id uuid PK`, `owner_user_id uuid FK`, `audio_asset_id uuid NULL FK`, `idempotency_key text`, `input_hash text`, `status text`, `attempts int`, `background_job_id uuid NULL FK`; unique owner/key. |
| `alerts` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `query text NULL`, `topic_id uuid NULL FK`, `cadence text`, `timezone text`, `active bool`, `next_run_at timestamptz`; require topic or query. |
| `notifications` | `id uuid PK`, `owner_user_id uuid FK`, `kind text`, `safe_payload jsonb`, `read_at timestamptz NULL`, `created_at`; owner/date index and retention. |
| `ai_model_registry` | `id uuid PK`, `provider_id text`, `model_id text`, `capabilities jsonb`, `allowed_tasks text[]`, `pricing_version text NULL`, `enabled bool`; unique provider/model/version, no credentials. |
| `user_ai_credentials` | `id uuid PK`, `owner_user_id uuid FK`, `provider_id text`, `ciphertext bytea`, `key_version text`, `created_at`, `revoked_at timestamptz NULL`; future only, inaccessible to client role. |
| `ai_usage_logs` | `id uuid PK`, `owner_user_id uuid NULL FK`, `workspace_id uuid NULL FK`, `initiator_kind text`, `background_job_id uuid NULL FK`, `provider_id text`, `model_id text`, `task_type text`, `input_tokens bigint NULL`, `output_tokens bigint NULL`, `estimated_cost numeric NULL`, `actual_cost numeric NULL`, `status text`, `correlation_id uuid`, `created_at`; append-only, supports user and platform-scheduled work. |
| `usage_quotas` | `id uuid PK`, `scope_kind text`, `scope_id uuid NULL`, `feature text`, `window_kind text`, `limit_units bigint`, `effective_from/to timestamptz`; unique active entitlement key; privileged writes. |
| `usage_counters` | `scope_kind text`, `scope_key text`, `feature text`, `window_start/end timestamptz`, `used_units bigint`, `reserved_units bigint`, `updated_at`; composite PK by scope/feature/window; nonnegative CHECKs. |
| `usage_reservations` | `id uuid PK`, `scope_kind text`, `scope_key text`, `actor_user_id uuid NULL FK`, `feature text`, `units bigint`, `idempotency_key text`, `status text`, `expires_at timestamptz`, `settled_at timestamptz NULL`, `created_at`; unique scope/feature/key. |
| `subscriptions` | `id uuid PK`, `owner_user_id uuid FK`, `workspace_id uuid NULL FK`, `billing_provider text`, `provider_subscription_ref text`, `status text`, `period_start/end timestamptz`; future, webhook-updated only. |
| `background_jobs` | `id uuid PK`, `owner_user_id uuid NULL FK`, `workspace_id uuid NULL FK`, `job_type text`, `payload_version int`, `payload jsonb`, `status text`, `priority int`, `attempts/max_attempts int`, `next_run_at timestamptz`, `lease_expires_at timestamptz NULL`, `idempotency_key text`, `replay_of_job_id uuid NULL FK`, `correlation_id uuid`, `safe_error_code text NULL`; unique scoped idempotency. |
| `audit_logs` | `id uuid PK`, `actor_user_id uuid NULL FK`, `action text`, `resource_type text`, `resource_id uuid NULL`, `outcome text`, `correlation_id uuid`, `created_at`; append-only, minimal metadata. |

`resource_ref` is a typed domain reference validated by a resource resolver; where database referential integrity matters, replace JSON/polymorphic references with explicit nullable foreign keys plus an exactly-one CHECK. `safe_payload` and `scope` must use versioned Zod schemas and contain no credentials. Add billing provider uniqueness, enum checks, counter/cost nonnegative checks, and date/lease invariants in migrations.

### Relationship summary

- `auth.users 1—1 profiles/preferences`; user `1—many workspaces`, with a personal workspace unique per user.
- `workspaces 1—many projects`; workspace `many—many users` through `workspace_members`.
- `sources 1—many source_feeds/articles`; article `1—many versions/summaries`; article `many—many clusters` through cluster items.
- `research_tasks 1—many steps/sources/reports`; task and document/report source references are constrained to task owner scope.
- `documents 1—many pages/chunks/processing jobs`; conversations `1—many messages`, messages `many—many citations`.
- User/workspace owns saves, collections, notes, highlights, audio, alerts, notifications and usage records. Storage keys map to exactly one owning row.

### Database relationship overview

This is a bounded domain map rather than an exhaustive ER diagram; every private child inherits the parent's owner/workspace authorization and is still checked by RLS/application policy.

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : has
  AUTH_USERS ||--o{ WORKSPACES : owns
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : includes
  AUTH_USERS ||--o{ WORKSPACE_MEMBERS : joins
  WORKSPACES ||--o{ PROJECTS : organizes
  SOURCES ||--o{ SOURCE_FEEDS : publishes
  SOURCES ||--o{ ARTICLES : identifies
  ARTICLES ||--o{ ARTICLE_VERSIONS : versions
  ARTICLE_VERSIONS ||--o{ ARTICLE_SUMMARIES : derives
  ARTICLE_CLUSTERS ||--o{ ARTICLE_CLUSTER_ITEMS : groups
  ARTICLES ||--o{ ARTICLE_CLUSTER_ITEMS : belongs
  WORKSPACES ||--o{ RESEARCH_TASKS : scopes
  RESEARCH_TASKS ||--o{ RESEARCH_STEPS : tracks
  RESEARCH_TASKS ||--o{ RESEARCH_SOURCES : cites
  RESEARCH_TASKS ||--o{ RESEARCH_REPORTS : produces
  WORKSPACES ||--o{ DOCUMENTS : owns
  DOCUMENTS ||--o{ DOCUMENT_PAGES : extracts
  DOCUMENTS ||--o{ DOCUMENT_CHUNKS : indexes
  DOCUMENTS ||--o{ DOCUMENT_PROCESSING_JOBS : processes
  WORKSPACES ||--o{ CONVERSATIONS : scopes
  CONVERSATIONS ||--o{ MESSAGES : contains
  MESSAGES ||--o{ MESSAGE_SOURCES : cites
  WORKSPACES ||--o{ COLLECTIONS : owns
  COLLECTIONS ||--o{ COLLECTION_ITEMS : contains
  AUTH_USERS ||--o{ NOTES : writes
  AUTH_USERS ||--o{ ALERTS : configures
  AUTH_USERS ||--o{ NOTIFICATIONS : receives
  AUTH_USERS ||--o{ AI_USAGE_LOGS : incurs
  AUTH_USERS ||--o{ BACKGROUND_JOBS : submits
```

`ER` cardinality is conceptual. For workspace-derived ownership, actual FKs and policies must prevent a child row from referencing a workspace the actor cannot access. `research_sources` and `message_sources` may reference several resource kinds; use explicit nullable FKs with a CHECK requiring exactly one valid target, or a normalized source-reference table, rather than an unchecked `(resource_type, resource_id)` pair. Preserve historical citation provenance on source deletion according to legal retention policy without retaining disallowed source text.

## 3. Indexes, FTS and constraints

Create indexes based on observed access paths: all FK columns; owner/workspace + `created_at DESC`; task/job status + `next_run`; article `published_at DESC`, source/language; unique canonical URL/hash; active alerts + next run; conversation messages by sequence; document chunks GIN on `tsvector`; articles and notes FTS GIN. Use partial indexes for active/pending rows where useful. Avoid speculative indexes and periodically inspect query plans.

Use DB check constraints for nonnegative sizes/tokens/cost, valid statuses and role enums, `completed_at >= created_at`, document size limits where configured, and non-null idempotency keys on job submissions. Use FK `ON DELETE CASCADE` for strictly owned derived rows; use `RESTRICT`/soft deletion for shared source catalog references where deletion would break provenance. App-level deletion workflow handles storage and external derivatives before hard deleting relational data.

Quota enforcement reads active `usage_quotas` configuration, then atomically upserts/locks the matching `usage_counters` window and conditionally increments `reserved_units` only when `used_units + reserved_units + requested_units <= limit_units`. `usage_reservations` makes the hold idempotent and auditable. On completion, settle once by decreasing reserved and increasing used units; on known non-billable failure/cancellation, release once; on ambiguous provider outcomes, retain/reconcile the hold conservatively. Client roles cannot mutate counters or reservations directly. A periodic reconciler expires only holds whose job/provider outcome is known and safe to release.

## 4. RLS policy model

RLS is enabled on every private table. Revoke broad privileges by default. Policies derive `auth.uid()` and workspace membership. Example policy intent (not deploy-ready SQL):

- Personal row: `owner_user_id = auth.uid()` for `SELECT/UPDATE/DELETE`; insert requires owner equals authenticated UID.
- Workspace row: workspace ID belongs to a workspace where `auth.uid()` has role permitted for operation. Avoid recursive RLS joins; use a carefully reviewed `SECURITY DEFINER` membership helper with fixed `search_path`, minimal privileges, and tests, or denormalized policy-safe ownership where simpler.
- A user cannot change `owner_user_id`, `workspace_id`, role or storage key to claim another entity. Use column privileges or trigger/immutable-field enforcement for sensitive fields.
- `workspace_members`: only owner/admin can manage membership; users can read their own membership; owner transfer is a separate validated operation.
- Private Storage policies mirror the row model and constrain object path to an opaque user/workspace prefix. Never make private bucket public.
- Shared article/source catalog rows use read-only policies for intended authenticated/public data. Operational feed writes are restricted.
- `background_jobs`, provider credentials, quota configuration and audit logs are not directly client-writable. Expose only safe task status through owner-scoped domain queries.

Test RLS using separate authenticated user A/B, anonymous role, service role, workspace roles and malicious owner-ID mutation attempts. RLS must be supplemented by application ownership checks and exact resource-scoped queries.

## 5. Data lifecycle, migrations and operations

### Retention/deletion

Define classes and durations before launch: account/profile, user-created notes/conversations, uploaded originals, extracted text, derived AI outputs, source metadata, licensed feed content, usage, audit logs and backups. Account deletion is an orchestrated state machine: disable sessions → prevent new jobs → cancel queued work → delete private storage → delete/erase derivatives and personal records → handle legally required minimal audit/financial retention → confirm completion. Logs and backups expire according to documented windows. Export is a user-scoped archive with short-lived signed download and audit event.

### Migrations

1. Enable needed extensions (`pgcrypto`/UUID support; `pg_trgm` only if justified; vector deferred).
2. Create shared types/functions and tables in dependency order: profile/workspace → source/content → user features → jobs/usage → policies/indexes.
3. Add RLS/privileges in the same migration as each private table; do not deploy unprotected tables.
4. Migrations are forward-only, reviewed, immutable after production, tested on a fresh DB and staging snapshot. Prefer expand/migrate/contract for breaking changes. Backfills are resumable jobs, not long blocking migrations.
5. CI starts ephemeral/local Supabase, applies all migrations, runs constraints and RLS tests. Seed deterministic non-production fixture data only; no real user data in seeds.

### Backup/recovery

Use Supabase managed backups/PITR only according to purchased plan and verified configuration. Document RPO/RTO, backup encryption/region, restore owner, and restore drill cadence. A backup is not proven until restored into an isolated project and validated. Keep migration history and deployment artifacts in source control, not secrets. Storage-object backup/recovery must be verified independently of database backups.

## 6. Search storage

Initial unified search is SQL FTS over authorized article metadata/summaries, reports, document chunks, notes and optionally conversations. Use per-resource queries or a security-safe search view/function; enforce owner/workspace filter in each query before ranking, then merge/rank result DTOs. Filters include resource type, date, topic, project and source; stable cursor pagination where sort permits. Avoid a global index containing private text without equivalent access constraints. FTS indexes must be refreshed on update/deletion.

Consider `pgvector` only after evaluation shows semantic retrieval materially improves measured recall for a defined feature and privacy filtering, embedding deletion, model/version migration, cost and relevance evaluation are addressed. Hybrid retrieval requires source attribution, metadata filters before nearest-neighbor ranking, and regression tests against cross-owner leakage.
