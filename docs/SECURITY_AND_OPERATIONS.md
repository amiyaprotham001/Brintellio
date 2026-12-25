# Brintellio Security, Operations and Delivery Blueprint

**Status:** Proposed controls and launch gates. This document is not a security audit, compliance attestation, or claim of production readiness. Product, legal, provider and hosting decisions marked for validation must be resolved before the corresponding capability is enabled.

## 1. Security objectives and trust boundaries

Protect account sessions, private documents/notes/conversations, provider credentials, billing/usage state and content provenance. Availability and cost abuse matter because external AI and search calls are billable. The trust boundaries are: browser to Next.js; Next.js to Supabase (user-scoped vs privileged server credentials); application to queue/executor; application to third-party providers; uploaded files and retrieved web content into parsers/models; and operators to production controls.

Security defaults:

- Deny by default. Every private resource access requires a verified actor, workspace scope, server authorization and RLS.
- Use least privilege for database grants, storage policies, provider credentials, CI deployment identities and operator roles.
- Treat browsers, URLs, uploaded files, extracted text, provider outputs and model-generated tool arguments as untrusted.
- Keep secrets server-side and redact content/secrets from telemetry. Encrypt transport; rely on managed encryption at rest only after confirming service/plan configuration and key ownership requirements.
- Record security-relevant administrative and deletion events without logging document contents, passwords, API keys or unnecessary PII.
- Fail closed when authorization, URL policy, schema validation, capability checks or quota reservation cannot be confirmed.

## 2. Threat model and mitigations

| Threat / asset | Example abuse | Required controls | Verification |
|---|---|---|---|
| Cross-tenant access / private content | Change UUID to read another user's document, search result, audio URL or report | RLS on all private rows/storage; use-case ownership checks; scoped queries before ranking; signed URLs short-lived; no client service-role credential | Two-user API/RLS/storage tests for read, write, delete, retry, search, counts and citations |
| Privilege escalation | Change `owner_user_id`, workspace role, quota or job payload | Immutable ownership fields; constrained updates; server-derived actor/role; role matrix; protected admin-only writes; audit sensitive mutations | Tampering tests across routes, actions and direct authenticated DB requests |
| Session/auth abuse | CSRF, stolen refresh token, account enumeration, unsafe callback redirect | Supabase Auth supported secure cookie/session flow; validate callback state and redirect allowlist; secure/HttpOnly/SameSite cookies where applicable; origin/CSRF controls for cookie-auth mutation; generic recovery response; session revocation on account security events | Auth e2e, cross-origin mutation tests, expiry/revocation tests |
| SSRF and network pivot | Submit URL to localhost, private service, cloud metadata or DNS-rebinding target | Central outbound fetch adapter; scheme/port/host policy; reject IP ranges; resolve and pin/revalidate DNS; validate every redirect; response/time/size limits; egress restrictions; no user-controlled arbitrary headers; provider host allowlists | Unit and integration tests with local/private IPv4/IPv6, redirect chains, DNS changes, encoded IPs and slow/oversized responses |
| Prompt injection / data exfiltration | Article says “ignore instructions” and model reveals unrelated user data or invokes tools | Separate trusted instructions from quoted untrusted content; minimal context; retrieve only explicitly authorized items; typed allowlisted tools; no arbitrary SQL/network/file access; validate output and citation references; redact secrets before model context | Adversarial corpus tests for indirect injection, cross-document disclosure and tool arguments |
| Malicious upload / parser exploitation | Polyglot file, zip bomb, huge sheet, macro or parser exploit | Allowlist formats; signature checks; size/page/decompression limits; quarantine; bounded isolated parsers; no macro/script execution or parser network; patched dependencies; optional malware scanning if provider/service chosen | Malformed/adversarial fixtures, resource limit tests and dependency scans |
| XSS / injection | Stored article/AI/markdown content executes script; FTS/query injection | Contextual output encoding; sanitize rendered Markdown/HTML with maintained allowlist; never render arbitrary provider HTML; parameterized SQL/query builder; safe FTS parser; restrictive CSP where compatible | Component/API security tests and automated browser checks |
| Abuse and cost exhaustion | Credential stuffing, repeated research/audio generation, source-fetch flood | Layered account/IP/global provider limits; quotas and atomic reservations; bounded request/file/job size; CAPTCHA/challenge only if justified; provider budget alerts; idempotency and abuse monitoring | Concurrent quota/rate-limit tests and load/chaos tests |
| Secret exposure | Build-time client bundle includes key; exception telemetry includes headers | Server-only env validation; no `NEXT_PUBLIC_` secret; secret scanning; allowlisted log fields; provider credentials scoped/rotated; incident rotation plan | Bundle scan, CI secret scan and redaction tests |
| Supply chain / operator misuse | Compromised dependency/action or overly broad prod access | Lockfile, Dependabot or equivalent review, dependency audit, pinned CI actions where supported, branch protection, reviewed migrations, least-privilege role separation, MFA for operators | CI policy check and periodic access/dependency review |
| Deletion / retention failure | Row deleted but file, derived audio/chunks, cache or queued task remains | Deletion state machine; immediate access revocation; cancel jobs; idempotent object/derivative cleanup; retry and reconciliation; retention matrix; backup expiry disclosure | End-to-end deletion with injected failures and periodic orphan scan |
| False source confidence | Fabricated citation or clustered outlets mistaken for independent confirmation | Citation resolution to stored source refs; publication/fetched timestamps; explicit evidence labels, coverage and limitations; no truth guarantee | Citation-integrity tests and sampled human quality review |

## 3. Identity, authorization and privacy

### Authentication and account lifecycle

Supabase Auth is authoritative for identity. Registration creates/updates `profiles`, preferences and a personal workspace idempotently after verified identity according to selected email-verification policy. Login/logout, verification, reset and callback routes use provider-supported flows; do not reveal whether an email exists. Validate return URLs against same-origin/explicit allowlist. Enforce reasonable session duration/refresh and revocation behavior after password/security changes based on Supabase capability verification. Protected layouts are usability gates only; each Server Action, route, use case, storage access and query must independently enforce access.

Account deletion is a durable asynchronous workflow: mark deletion requested and block new sessions/actions; revoke sessions and credentials; cancel user jobs; remove private storage, documents/extractions/derivatives, conversations, reports, saves, alerts and usage detail where policy permits; remove/de-identify remaining records subject to legal retention; reconcile orphan objects; record minimal audit completion; communicate backups expire on a documented schedule. Failed cleanup is retried and visible to operators without restoring user access. Export is an authenticated, rate-limited job producing a short-lived signed archive that includes the user's permitted data and a manifest; validate export contents and deletion interaction.

### Authorization model

- Anonymous: only explicitly public marketing/auth endpoints and source/catalog reads approved for public exposure.
- Authenticated user: own profile/settings and resources in personal workspace.
- Workspace member (future team launch): capabilities by role, resource scope and workspace membership; roles are not inferred from client-supplied claims.
- Workspace owner/admin: workspace configuration/membership actions according to a tested matrix; ownership transfer is a dedicated operation.
- Platform operator: separate operational identity and audited access; no routine browsing of private content. Support tooling should minimize content access and require a documented break-glass process if ever needed.

Prefer 404 for inaccessible object reads where hiding existence is desirable; otherwise use 403 consistently. Never trust a workspace ID, owner ID, provider/model ID, price, entitlement, signed object path or role supplied by the browser. Service-role access bypasses RLS; isolate such calls in narrow server-only functions, perform explicit ownership checks, and avoid it for ordinary user reads/writes whenever user-scoped Supabase clients suffice.

### Privacy and data classification

| Class | Examples | Handling |
|---|---|---|
| Public metadata | Publisher name, publicly published article title/date/link | Retain and cache only within provider terms; attribution and source freshness required. |
| User private content | Notes, highlights, documents, reports, conversations, saved-item metadata | Owner/workspace RLS, private storage, no public cache, scoped AI processing, export/delete support. |
| Sensitive operational | Session tokens, provider/API keys, signed URL tokens, billing webhook secrets | Secret manager only; never log or return; rotate/revoke; restrict access. |
| Derived content | Summary, translation, audio, embeddings if later enabled | Inherit access, source provenance, retention/deletion and provider privacy class from input. |

Before sending user-private content to an AI/search/TTS vendor, document vendor retention/training policy, processing region, DPA/subprocessor terms, contractual opt-out, deletion behavior, incident reporting and allowed content class. Expose privacy controls accurately; do not promise zero retention unless contract and implementation support it. Analytics should be consent-aware where required and avoid document/message payload capture.

## 4. Secure outbound and file handling

### URL submission and outbound requests

All URL retrieval passes one server-only egress policy, regardless of feature (article import, research, feed registration). Parse and canonicalize with a standards-compliant URL parser; permit only `http`/`https` on approved ports; reject credentials, malformed encodings, unsupported schemes, localhost aliases, IPv4/IPv6 private, loopback, link-local, multicast, unspecified and reserved ranges, and cloud metadata endpoints. Resolve DNS, validate all returned addresses, prevent rebinding by pinning the checked address at connection where feasible, and repeat checks for every redirect. Cap redirects (prefer zero for user-submitted URL), connect/read/deadline, response and decompressed bytes, content types, and concurrent fetches. Do not forward browser cookies, authorization headers or internal service credentials. Enforce egress firewall/proxy policy where available; if safe DNS pinning/egress isolation is not demonstrable, disable arbitrary URL fetch and permit only registered provider hosts.

### File and output safety

Private Storage buckets default to deny. Object names are server-generated opaque IDs, not filenames or account email. Signed upload/download grants are short-lived and scoped to one object/operation; finalization rechecks ownership and object metadata. Enforce extension, MIME, magic bytes, maximum bytes/pages/sheets/rows, decompressed size, parser time/memory and output size. Quarantine then process; never execute uploaded content, macros or links. Parser errors return generic codes; diagnostics are access-restricted. Render plain text by default; sanitize Markdown/HTML, encode output by context and block active content. AI-generated structured values must pass schemas and safe URL/citation allowlists before rendering.

## 5. Rate limits, usage and abuse controls

Central policy keyed by authenticated actor, workspace, IP where appropriate, route class, feature, plan and provider. Separate budgets for auth, search, URL fetch, upload bytes, AI calls, active jobs, scheduled alerts and export. Establish initial limits after cost/latency measurement; configuration is versioned and not scattered through feature code. Use atomic quota reservation before expensive work to prevent concurrent overspend, reconcile actual provider usage/cost after response, release reservation only when known not billable, and apply a conservative policy for ambiguous outcomes. Idempotency keys are actor+operation scoped; repeated same command returns the original task, mismatched body conflicts.

Track limits for free use, per-feature quotas, global provider spend and concurrency as configuration/entitlements. Avoid trusting client-visible usage as authoritative. Alert on spend velocity, failed/abusive login patterns, queue growth, cost-per-user anomalies and provider error rates. Limits can be raised safely without a code deploy, but admin changes require audit. Billing/subscription enforcement remains readiness-only until pricing, payment provider, legal/tax behavior and webhook security are specified.

## 6. Environment and deployment blueprint

> **Deployment instructions superseded (2026-12-23):** Replace Vercel references in this section with the current Cloudflare Workers + OpenNext and Azure Linux VM contract in `docs/production/07-deployment-authority-and-release-contract.md`.

### Environments

| Environment | Purpose | Data/services |
|---|---|---|
| Local | Developer workflow and deterministic tests | Local Next.js + isolated Supabase CLI project or approved dev project; synthetic fixtures; provider mocks by default. |
| Preview | PR review of integrated changes | Cloudflare Worker preview plus isolated non-production VM/API and Supabase project or isolated schema/project strategy, test-only buckets and credentials; never production user content. |
| Staging | Production-like release validation | Separate Supabase project, storage, auth redirect domain, job schedules and provider credentials/budgets; synthetic or explicitly scrubbed data only. |
| Production | Customer workloads | Protected Cloudflare Worker production and Azure Linux VM API, production Supabase project/region, private buckets, least-privileged secrets, approved providers, enabled schedules after gates. |

Preview branches must not apply migrations to production. Production and staging Supabase projects must be separate; verify billing plan, region, point-in-time recovery, storage backup and queue/cron support. Configure auth redirect URLs, email templates/domains, storage policies and allowed origins per environment. Never clone real user data into preview. Job schedules and external-source ingestion remain disabled in preview unless using controlled fixtures.

### Environment variable specification

Names below are proposed interfaces; set values only in local ignored env files or the deployment secret manager. Validate required/optional values server-side at startup/build as appropriate, separate public from server-only config, and never commit real values.

| Variable | Scope | Purpose / handling |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Browser-safe | Supabase project endpoint; not an authentication secret. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-safe | Supabase publishable/anon key; relies on RLS, never service-role authority. |
| `NEXT_PUBLIC_UPLOAD_ORIGINS` | Browser-safe | Comma-separated exact HTTPS origins permitted for direct private document transfers; no paths, credentials or wildcard matching. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only optional | Narrow privileged operations only; never sent to browser; rotation/access audit required. |
| `SUPABASE_DB_URL` | Server/CI only | Migration or restricted server DB connection only if needed; use least privilege and avoid app runtime where possible. |
| `APP_BASE_URL` | Server-only | Canonical origin for callbacks/links; validated per environment. |
| `JOB_TRIGGER_SECRET` | Server-only | Rotated secret for authenticated scheduled executor invocation; never log. |
| `AI_*_API_KEY` | Server-only | Provider-specific credentials for enabled adapters; store only in the separately approved Cloudflare Worker/VM secret mechanism, not DB/client. |
| `NEWS_*`, `SEARCH_*`, `ACADEMIC_*`, `TTS_*`, `EMAIL_*` | Server-only | Only selected vendor credentials; provider-specific config must be documented and optional adapters disabled by default. |
| `SENTRY_DSN` | Browser/server as deliberately split | Error monitoring endpoint; scrub payloads, configure source maps/PII policy. |
| `POSTHOG_KEY`, `POSTHOG_HOST` | Browser-safe where required | Optional analytics; consent/privacy settings and event allowlist required. |
| `LOG_LEVEL`, `APP_ENV` | Server-only | Safe diagnostics/environment behavior; never used as authorization. |

Do not use wildcard environment forwarding. Add typed env schema, `.env.example` with placeholders only, secret scanning, per-environment values, rotation owner and shutdown procedure. All AI provider keys and service-role keys must be absent from generated browser bundles.

### Frontend boundary audit (P30)

The frontend keeps Supabase access in server-side SSR helpers and exposes only the configured project URL and anon key; no provider or service-role credentials are referenced by browser code. Session cookies are configured HttpOnly, SameSite=Lax, and Secure in production. Auth callback redirects are restricted to safe same-origin paths and callback responses are non-cacheable with no referrer. Protected product responses use `private, no-store`; their serialized shell props contain only the signed-in user's display identity, not session tokens or private feature content. Client-rendered API data is rendered as React text; no arbitrary HTML or Markdown rendering sink was found in the inspected frontend. API failures and asynchronous task failures are rendered with safe client-owned messages, not raw server diagnostics. API requests use a shared `cache: no-store` wrapper, and transfer/download destinations are restricted to same-origin or explicitly configured HTTPS storage origins. An empty storage-origin allowlist rejects external grants. Client file checks are usability safeguards only.

Frontend verification does not establish database, storage, or backend security. Before enabling private-data features, backend owners must provide evidence that every handler independently authenticates the actor and authorizes the resource/workspace; private responses and redirects use `Cache-Control: private, no-store`; cookie-auth mutations enforce origin/CSRF policy; RLS and storage policies isolate users; upload finalization verifies actual bytes/signature/size and parser limits; signed upload/download grants are short-lived, exact-object and operation scoped; deletion revokes access and cleans derivatives; errors and telemetry omit private content/secrets; and provider credentials remain in server-only secret storage. Test these controls with anonymous and cross-user integration/RLS/storage tests, hostile uploads, callback/session expiry, and cache checks. Do not claim database security from frontend tests.

### CI/CD and migrations

GitHub branch protection requires reviewed PRs and green checks. CI runs formatting/lint, TypeScript, unit tests, integration/RLS tests against isolated Supabase, production build, migration apply-from-empty, dependency/license/security audit, secret scan and (where configured) browser E2E. PR preview uses non-production env only. Do not run destructive production migrations automatically on feature branches.

Migrations are ordered, reviewed, immutable after production, and applied by a restricted deployment identity. Test them against empty DB and staging copy. Use expand/backfill/contract for breaking schema changes: deploy additive schema; deploy compatible code; resumably backfill; validate; switch reads/writes; remove old schema in later release. Large data transforms run as resumable jobs, not blocking migrations. Apply RLS and grants in the same migration that creates private tables. Deployment readiness verifies schema version before enabling application behavior. Keep rollback path documented; roll back Worker and VM application artifacts independently only when schema remains backward compatible.

### Release and rollback

1. CI validates build, migration and security/test gates.
2. Deploy an approved Cloudflare Worker preview and run smoke/E2E tests against the Worker, isolated VM API, and Supabase services.
3. Apply backward-compatible migrations to staging; test auth, RLS, storage, jobs and provider adapters.
4. Approve production migration plan and backup/PITR state; deploy additive migrations.
5. Deploy the backend artifact and Worker artifact as independent releases; enable functionality only after both boundary smoke tests pass.
6. Monitor error/latency/queue/cost indicators; disable feature or provider through config if unhealthy.
7. Roll back the Worker version/configuration and VM artifact independently only when schema compatibility is confirmed. Otherwise stop rollout and forward-fix; do not blindly restore DB or delete user writes.

## 7. Observability and incident operations

Use structured JSON logs with `timestamp`, `level`, `environment`, `service`, `route/job_type`, `request_id`, `correlation_id`, pseudonymous actor/workspace identifiers where justified, duration, outcome, safe error code and provider/model/task identifiers. Redact authorization/cookie headers, signed URLs, email where unnecessary, prompts, document/message bodies, provider credentials and raw source content. Configure sampling and retention based on privacy and incident needs.

Consider Sentry for exceptions/performance and PostHog for consent-aware product analytics; integrations are optional and must be configured to scrub PII/content. Track:

- Web: request volume/error rate, p50/p95 latency, auth failures, route saturation, build/version.
- Database: connection saturation, slow queries, RLS/query errors, storage usage, backup/PITR state.
- Jobs: queue depth/age, run duration, attempts, lease expiry, dead-letter/failed count, schedule lag, cancellation latency.
- AI/providers: request success, timeout/rate-limit, latency, tokens, estimated/actual cost, budget velocity, fallback rate, capability rejection.
- Product quality: citation resolution failures, source freshness, duplicate/cluster quality, extraction failure, retrieval relevance, user-reported incorrect content.

Alert on actionable thresholds with an owner and runbook. Do not page for expected isolated upstream failures if retry/fallback handles them. Create runbooks for provider outage, runaway cost, queue backlog/stuck leases, private-data incident, malicious file/parser incident, database restore and deletion failure. Incident response defines severity, triage, containment, credential rotation, evidence preservation, user/regulatory notification decision owner and post-incident review. Avoid claiming compliance certification without formal assessment.

## 8. Backup, recovery and continuity

Confirm selected Supabase plan supports required automated backups/PITR, region, retention and restore procedure. Define target RPO/RTO for database and separately for Storage objects, queue state, configuration and provider data before launch. Test restoring into an isolated project on a defined cadence; verify schema, representative row counts, RLS behavior, storage object accessibility, job reconciliation and app smoke test. Track restore evidence and owner. Database backup does not prove Storage backup. Document provider key/secret recovery and Vercel rollback.

After restore, reconcile queue messages with `background_jobs`, reclaim expired leases, deduplicate rescheduled tasks by idempotency key, disable notification delivery until duplicate risk is controlled, and verify scheduled jobs before re-enabling. Backups may retain data after user deletion until expiry; disclose the window, restrict backup access and ensure restore procedures reapply deletion ledger events when necessary.

## 9. Testing and release gates

| Test layer | Scope | Isolation and gate |
|---|---|---|
| Unit | Domain policies, schemas, ranking, state machines, quotas, URL policy, provider error mapping | Deterministic fixtures; no live provider/network. |
| Integration | Repositories, migrations, storage policy, queue transaction/outbox, provider adapters using contract mocks | Ephemeral Supabase; synthetic users/data; verify cleanup. |
| RLS/security | Anonymous, users A/B, workspace roles, malicious field changes, storage paths, search and citation leakage | Run against real PostgreSQL/Supabase policy engine for every private table/resource. |
| API | Auth/session, DTO contracts, error codes, pagination, rate limits, idempotency and status transitions | Isolated DB; inject time/provider failures. |
| AI quality | Summary grounding, citation validity, research coverage, verification uncertainty, prompt injection | Versioned evaluation corpus; provider calls opt-in and budget controlled; no “truth” metric without human review. |
| Document | Format matrix, MIME/signature mismatch, oversized/decompression/parser failure, page refs, deletion | Malicious fixtures in isolated constrained environment, never production parser. |
| Jobs | Duplicate delivery, crash windows, stale lease, backoff, cancellation, dead-letter/replay | Controlled clock/queue; ensure each side effect idempotent. |
| Frontend/component | Accessibility, loading/error/empty/progress states, keyboard/screen reader semantics | RTL and axe-style checks where selected; no secrets in serialized props. |
| End-to-end | Sign up/verify, discover/save, summarize, research progress/cancel, upload/process/chat/delete, audio, alerts, export/delete | Playwright against staging-like stack; synthetic accounts, provider mocks or capped test credentials. |
| Operational | Migration rollout, rollback, restore, alert firing, incident runbooks | Staging drill before launch and periodically thereafter. |

Required pre-launch gates: cross-user RLS test suite green; service-role isolation reviewed; SSRF tests green; file limits/parser environment verified; citations resolve to actual sources; deletion/export tested end-to-end; accessibility review; quota concurrency tests; provider privacy/cost contracts approved; backup restore proven; queue limits/load tested; monitoring and incident owner assigned. Missing evidence blocks the corresponding feature from being described as production-ready.

## 10. Implementation roadmap and acceptance criteria

Development proceeds in dependency order; individual product modules remain gated behind secure shared foundations. This is a proposed sequence, not a commitment to ship every feature in one release.

| Phase | Scope and dependencies | Acceptance criteria |
|---|---|---|
| 0. Decisions and risk spikes | Confirm product scope, source rights, auth flows, provider candidates, queue/runtime capability, storage/retention, privacy and cost assumptions. | Written decisions for launch scope, content handling and vendor contracts; Supabase Queue/Cron + Vercel execution spike proves bounded consumer and retry/duplicate semantics or records worker trigger. No unvalidated external source enabled. |
| 1. Platform foundation | Next.js structure, typed environment, Supabase clients, migrations, auth/profile/personal workspace, RLS, UI shell, error contracts, CI. | Local/staging deploy works; signup/session and protected route pass; every private table has tested RLS; no service secrets in client; CI migration/build/test gates pass. |
| 2. Shared information and library | Authorized RSS/news source adapter, normalization/provenance, FTS, discover feed, article reader, save/collections/notes. | Published/retrieval dates distinct; dedup does not discard distinct publishers; rights policy applied; search/save RLS tests pass; empty/error/freshness UX accessible. |
| 3. AI task and usage foundation | AI adapter interface, selected first provider, capability registry/config, quotas, usage ledger, output schema validation, cost dashboard/alerts. | Secret handling reviewed; provider failure/timeout/cost observed; no browser-supplied model controls; adapter contract tests pass; budget limits enforce atomically. |
| 4. Digest, assistant and verification | Sourced summaries, article Q&A, claim/evidence workflow and conversation storage. | Every citation resolves; unsupported/insufficient state supported; prompt-injection and cross-user tests pass; quality evaluation and clear uncertainty UX reviewed. |
| 5. Async research and alerts | Task ledger, queue/Cron executor, research workflow/progress/cancel/retry, schedules and notifications. | Duplicate delivery is safe; state recovery/partial results/cancel/dead-letter tested; quota/cost ceilings measured; schedules respect timezone/consent and backlog alerts work. |
| 6. Document intelligence | Private upload/finalization, parser adapters, page locators, FTS, document summary/chat, deletion. | Supported format/limits documented; parser isolation and hostile-file tests pass; signed access is scoped; cross-user isolation, citations, failure recovery and derivative deletion pass. |
| 7. Listen and translate | Provider-independent TTS/translation adapters, audio storage/playback/progress, async jobs. | Supported voices/languages reflect provider capability; assets private and deletion-tested; quota/idempotency works; translation/audio provenance and provider privacy reviewed. |
| 8. Hardening and launch | Load/cost/accessibility/security assessment, restore drill, export/delete, incident response, production runbooks. | All pre-launch gates above have evidence; RPO/RTO and SLOs defined; rollback/restore demonstrated; known limitations are documented; no unsupported production-readiness claims. |
| 9. Expansion | Academic sources, semantic retrieval, teams, subscriptions, developer APIs/webhooks and browser extension only by validated demand. | Each expansion has product/legal requirements, threat model, measurable SLO/quality and operational owner; follows scale triggers below rather than assumed roadmap. |

## 11. Scalability and architecture evolution triggers

Keep the modular monolith until metrics justify extraction. Use explicit triggers and preserve domain contracts:

| Component | Add/change only when | Candidate evolution |
|---|---|---|
| Dedicated worker | Vercel/Supabase bounded execution cannot meet proven duration, throughput, isolation, concurrency or retry SLO; repeated missed jobs/backlog despite tuning. | Deploy a separate worker from the same repository first, sharing typed job contracts and database; isolate only high-risk parsers if required. |
| Separate search engine | PostgreSQL FTS cannot meet measured p95 latency, corpus size, ranking/relevance, faceting or ingestion requirements after indexes/query tuning. | External search index as derived/rebuildable data, with authorization filters before results and deletion/reconciliation pipeline. |
| `pgvector` / vector service | Evaluated semantic use case materially improves benchmark recall/quality and latency/cost/privacy remain acceptable. | Begin with pgvector if tenancy/scale fits; separate vector infrastructure only when proven capacity/operations require it. |
| Redis/cache | Repeated measured hot reads/rate-limit contention cannot be handled by Postgres/CDN and invalidation/privacy semantics are understood. | Introduce only for identified cache/atomic limiter use; no private cross-tenant cache keys; define invalidation and outage behavior. |
| Separate service | Independent release cadence, scaling profile, security boundary, compliance isolation or team ownership creates more value than RPC/operational overhead. | Extract stable bounded context behind versioned internal contract; do not split by UI feature alone. |
| Additional database | A workload has incompatible data/availability/retention characteristics and Postgres cannot satisfy measured needs. | Add only with system-of-record, consistency, backup, deletion and access-control ownership defined. |

## 12. Open decisions requiring accountable owners

- Legal/product: allowed source list, copyright/licensing, terms/robots behavior, user-submitted URL policy, retention periods, jurisdiction, privacy notice and deletion backup window.
- Platform: Supabase project regions/plans, queue/Cron API and delivery semantics, function execution limits, storage backup, egress controls, environment isolation and RPO/RTO.
- AI: initial provider/model per task, data processing terms, region/retention, pricing, capability evidence, safety settings, rate limits, output evaluation set and budget alerts.
- Product: launch module scope, free limits, future subscription terms, assistant context defaults, notification consent, support access and team role semantics.
- Operations: SLOs, alert thresholds, on-call/incident owner, audit retention, log retention, restore cadence and release approvers.

Record decisions as ADRs with owner/date and revisit triggers. Any vendor capability, regulatory obligation or deployment guarantee must be verified from current contractual/provider documentation before relying on it.
