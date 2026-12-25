# Brintellio Final Owner Handoff

> **Historical handoff snapshot (2026-12-17):** Its App Service B1 authority and VM-proposal language are superseded by the 2026-12-23 owner approval of Cloudflare Workers + OpenNext and Azure Linux VM. Consult `docs/production/07-deployment-authority-and-release-contract.md` and `docs/production/13-remediation-and-acceptance-report.md` for current status.

**Prepared:** 2026-12-17  
**Production readiness:** **NOT READY - ACCEPTANCE FAIL**  
**Authorization:** No provisioning, deployment, hosted migration, DNS change, production credential setup, payment, or paid-provider request is authorized by this handoff.

This handoff describes the inspected working tree, not a claim that its uncommitted implementation is in the current Git commit or deployed anywhere. See `67-independent-acceptance-audit.md` for evidence, `68-final-defect-register.md` for actionable findings, `69-feature-completion-matrix.md` for module statuses, and `73-known-limitations.md` for the consolidated limits.

## Executive Decision

The project has a separate Hono backend and substantial local foundations for auth, owner-scoped SQL, private storage, AI accounting, jobs and billing. The deployed system is **not verified**. Most product flows are not connected to an active backend implementation. AI/provider registries are empty; background handlers and storage processing are disabled; Polar and Monetag are unconfigured; no production Azure target, database migration, secrets, DNS, monitoring or backup was verified. The independent audit result is FAIL.

At the time this handoff was written, the binding owner decision recorded in `docs/backend/09-approved-requirements.md` was Azure App Service Basic B1. That historical host choice is superseded; the current backend target is an Azure Linux VM, and the frontend target is Workers + OpenNext. No SKU or production deployment is approved by this handoff.

## Product Status

All approved areas remain product scope; an existing screen or UI test is not proof of an operational service.

| Product area | Actual status | Missing capabilities / limitations |
|---|---|---|
| Public home, features, about, pricing | Static Next.js pages exist. Pricing reports unavailable status rather than an active offer. | Owner-approved final product claims and plan prices are absent. Existing marketing does not establish production readiness. |
| Contact, privacy, terms | Contact validates in the browser; policy pages are draft/status content. | Contact is not delivered to an operator. Legal text, jurisdiction, processors, retention, user-rights process and approved policy remain open. |
| Login, registration, email verification, password recovery | Supabase SSR Auth code and callbacks exist. | Public registration is intentionally closed. Live Auth, email deliverability, callback allowlists and recovery/session lifecycle were not tested. |
| Overview/dashboard | Product UI and workspace reads exist; some panels depend on feature APIs. | No complete live overview aggregate; upstream source, research, document, audio and alert services are absent. Test fixtures are not real user data. |
| Discover, topics, sources, articles | UI and response contracts exist. | No active source adapters, ingestion/feed handlers, source records, owner-scoped follow persistence or verified content rights. |
| Digest | UI and mock/contract behavior exist. | No digest persistence, source feed, summary execution, schedule or delivery handler. |
| Research and Verify | UI task forms, progress and result contracts exist. | No feature-specific backend handlers, evidence persistence, active search/model provider or registered worker. Generic jobs do not implement research/verification. |
| Documents and document viewer/chat | UI and backend storage/security primitives exist. | UI/backend endpoints and DTOs do not align; storage is disabled by default, there is no active upload processor/scanner/extractor/worker, and no document-chat RAG path is wired. Do not claim upload or processing works. |
| Assistant and Translate | UI and contracts exist. | No connected conversation/translation adapter or enabled AI gateway/model. Backend AI routes fail closed when unconfigured. |
| Listen/audio | UI/player and processing scaffolding exist. | No enabled audio provider, library/history adapter, registered generation/transcription handler or real generated media. |
| Personal Library and Notes/Highlights | Same-origin Next handlers connect personal collections, saved documents, annotations and document search locally. | Supported resources are documents only; article/research/topic save and non-document annotation resources are unavailable. Hosted RLS/migrations are unverified. `DOCUMENT_SEARCH_ENABLED` defaults off and search is document-only. |
| Alerts/notifications | UI and mock states exist. | No alert persistence, scheduler, consented delivery provider or notification handler. |
| Workspace/projects | Owner-scoped Next CRUD handlers and Hono contracts exist; local tests cover the contract. | No teams/membership/admin roles. Hono is used only if BFF mode is configured; related-resource/activity views are unavailable. Hosted database/RLS and authenticated browser journey are unverified. |
| Settings | Profile/password Auth actions and browser-local theme preference exist. | Subscription/usage, export, account deletion, MFA, synchronized preferences and provider settings are unavailable. Account deletion is an open High release gate. |
| Developer portal | Informational/status pages exist. | No public developer key, usage dashboard, webhook management or supported public API lifecycle. Internal API/BFF routes are not a public developer API. |
| Billing and ads | Backend Polar, entitlement, ledger and Monetag policy code exists behind fail-closed gates. | No seeded plans/products/placements, checkout UI, active merchant/webhook, frontend ad renderer, publisher account/zone or live verification. |

## Backend Architecture And API

- **Framework/runtime:** TypeScript, ESM, Hono 5 with `@hono/node-server`; backend package engine is `>=24.0.0 <26.0.0`. The start script is `node dist/server.js`; server binds configurable `HOST` and `PORT`. Audited local runtime was Node 26, which is outside the supported package range.
- **Repository boundary:** backend code, dependency manifest/lockfile, tests, and build configuration are under `/backend`. Root Next.js remains the frontend. SQL is under the single `supabase/migrations/` chain. Backend and frontend dependencies are separate.
- **API contract:** Hono/OpenAPI routes are versioned under `/api/v1`; generated contract is exposed at `/api/v1/openapi.json`. The root app has an optional fixed-origin, session-checking BFF under `/api/backend/v1/[...path]`.
- **Implemented route families:**
  - Health: `GET /health/live`, `GET /health/ready`, `GET /api/v1/health` (readiness is static, not a dependency check).
  - Workspace/projects: `GET /api/v1/workspaces/personal`; project `GET/POST /api/v1/workspaces/{workspaceId}/projects`; project `GET/PATCH/DELETE /api/v1/workspaces/{workspaceId}/projects/{projectId}`.
  - AI/BYOK: `POST /api/v1/ai/tasks`; `POST /api/v1/ai/keys`; `GET /api/v1/ai/keys/{providerId}`; revoke and delete routes. These return unavailable unless services are injected; they are not active provider routes.
  - Storage: workspace asset upload-grant, finalize, download-grant, status and delete routes; raw upload transfer route. Registration/service availability is conditional and processing is disabled by default.
  - Jobs: `POST /api/v1/jobs`, `GET /api/v1/jobs/{jobId}`, cancel, create schedule and delete schedule. No handlers are registered; job types reject as disabled.
  - Billing/Monetag: billing state, checkout, portal, subscription change/cancel, Polar webhook, operator refund/reconciliation, Monetag consent and placement. These endpoints do not imply active billing/ad configuration.
- **Database ownership:** Supabase PostgreSQL is the intended canonical business database. Backend startup does not run migrations. Supabase Auth is the identity authority; backend calls Supabase `auth.getUser` on bearer tokens. Per-user operations use user-scoped credentials/RLS where designed; narrowly privileged service operations use a server secret.
- **Migrations in current working tree:** `20261211170000_personal_workspaces_and_projects.sql`, `20261215180000_ai_gateway_and_usage.sql`, `20261216090000_private_storage_and_processing.sql`, `20261216110000_personal_library_and_annotations.sql`, `20261216130000_background_jobs_and_schedules.sql`, `20261216150000_billing_entitlements_credits_ads.sql`, `20261216170000_ai_request_result_recovery.sql`. They have PGlite test evidence only; hosted application/version/grants are unknown.
- **Authorization:** Auth identity is derived from the verified Supabase user, not a caller-supplied ID or role. SQL RLS and resource ownership checks exist in code/migrations and local tests. No hosted two-user RLS/grant test was performed. There is no teams/admin membership model.

## AI, Plans, Providers And Storage

### AI and Entitlements

- Model registry is empty; source-provider registry is empty. No model, endpoint, platform AI credential or provider rate is approved/configured for execution.
- Platform-managed credentials are the intended default. Free users must not use BYOK; Pro may opt in. No configured plan/feature seeds establish these entitlements. BYOK encryption code uses AES-256-GCM and owner/provider-bound associated data, but the key repository/keyring/service is not wired at startup; the Pro-only condition is not independently guaranteed by the migration data model. Keep unavailable.
- Token reservation/settlement, request limits and integer micro-unit estimated/actual accounting are implemented as local-tested primitives. No actual provider token usage, billed amount, cost per task, or rate card was measured. Ambiguous provider outcomes need operational reconciliation before activation.
- Exact AI response caching is bounded, process-local and scoped by actor, workspace, permission/source/prompt/model/key-mode versions. It is not a distributed cache. Provider prompt caching, semantic cache, embeddings and RAG are inactive; no concrete authorized RAG resolver is wired.
- Limits/budgets are not production provisioned. No shared short-window user/workspace concurrency/rate cap or approved global spend ceiling was verified. Missing limits must remain fail-closed.

### Providers And Content Rights

**Active external content/AI providers: none.** The research registry contains 14 candidates but all remain disabled/ineligible pending legal, commercial, endpoint, quota and owner review. Registry/research verification dates are **2026-12-15**; published quota review is not a live account balance and must be refreshed before any activation.

| Candidate group | Current documented constraints (not permission to activate) |
|---|---|
| GDELT DOC 2.0 | Metadata/link discovery candidate; observed HTTP 429; numeric rate/quota and linked publisher article rights unknown. |
| Crossref, OpenAlex, Europe PMC | Academic metadata candidates. OpenAlex's metadata CC0 does not license underlying works. Europe PMC rate/retention/commercial terms are incomplete; OA full text remains article-license-specific. OpenAlex documented quotas/rates are account- and date-dependent. |
| World Bank, Wikidata | Structured-data candidates subject to per-dataset attribution/rights and service rate limits; not full-text news providers. Wikidata last observed 429 in the research probe. |
| BBC RSS, Jago News RSS | Feed URLs checked, but public feed access does not grant commercial republication. BBC business use requires permission; Jago terms remain unverified. |
| Internet Archive, BanglaJOL | Item/journal-level rights required; API/availability/quota facts incomplete. |
| WHO GHO | Current reviewed terms make it ineligible for the intended commercial product absent new written rights/legal approval. |
| Open-Meteo | Free tier is non-commercial and ineligible; paid commercial terms would need separate approval. |
| Public Nominatim/OSM | Public endpoint's restrictive policy is not suitable as a commercial production dependency; self-hosting and ODbL obligations are separate decisions. |
| NewsAPI.org | Developer plan is development/testing-only and not production eligible; publisher content rights remain separate even on a paid plan. |

All candidate content defaults to denied unless specific use rights (commercial use, store, display, summarize, attribution, retention/deletion) are approved. Availability of a URL, API, feed, open-access marker or metadata license is not a content license. See `29-provider-verification.md` and `32-content-license-policy.md` for provider-by-provider evidence and dates.

The following are published/documented quota facts recorded by the **2026-12-15** research pass, not live account balances or activation approvals:

| Candidate | Documented quota/rate evidence and limitation |
|---|---|
| OpenAlex | Reviewed documentation records 10 requests/second without a key, 30/second for free-key/prepaid access, and daily budget figures of $0.10 without a key and $1 with a free key; account balance/current terms remain unverified. |
| Crossref | Reviewed public limits: DOI lookup 5 requests/second, query/filter 1 request/second, concurrency 1; polite pool 10 and 3 requests/second respectively, concurrency 3. |
| Wikidata Query Service | Legacy service documentation records 60 seconds processing/client/minute, 30 error queries/minute and 5 parallel queries/IP; v2 migration/limits are unverified and a probe returned 429. |
| Open-Meteo | Free API documentation records under 10,000 calls/day, 5,000/hour, 600/minute and 300,000/month; this free tier is non-commercial and is not eligible for Brintellio commercial production. |
| Public Nominatim | Public usage policy is at most 1 request/second with no bulk/systematic use and other restrictive conditions; do not use as a commercial production dependency. |
| NewsAPI Developer | 100 requests/day, 24-hour delay and one-month history; development/testing-only, not production eligible. |
| GDELT | No verified numeric quota; the research probe observed HTTP 429. |
| World Bank, RSS, Europe PMC and several others | Numeric live quota is not established; RSS `ttl` is a polling hint, not an API quota. Refresh current terms and account-specific quota before reconsideration. |

Provider evidence may be internally inconsistent or become stale; `29-provider-verification.md` is the more detailed review and records the uncertainties. Recheck current official sources and account quota before enabling any adapter.

### Storage

- Supabase Storage is the initial private-file option in the owner decision. Code/migrations define a private bucket, owner/workspace/ready-state checks and short-lived signed grants; max upload is 25 MiB, grants are 60 seconds, and backend concurrent uploads are capped at two. Quota values require provisioning. Current server does not activate a usable processor/worker; stale upload deletion and account-wide erasure remain incomplete.
- Supabase database and object storage, quota, bucket policy, backups, plan and region have not been inspected in a hosted account. Database backup does not imply object backup.
- Cloudinary is only an optional candidate for owner-approved appropriate non-private media. No Cloudinary account, credentials, adapter or price is configured. It is not the private-document store.
- No Azure Blob, R2, MongoDB, Redis or separate paid queue is selected/configured.

## Billing And Advertising

- **Polar:** code uses the official SDK and verifies webhook signatures before processing; local tests cover signature/replay cases. Provider CLI research recorded organization `brintellio`, currency USD, status `created`, with payments/renewals/payouts disabled and no products/webhook endpoints. No checkout or payment occurred. Owner plan/product/price/tax/proration/past-due/refund decisions and sandbox verification remain missing.
- **Entitlements:** SQL lookup is fail-closed without plan/feature data. No plan/catalog/mapping seed exists in a fresh migration application; local integration tests insert synthetic plans. Free/Paid/Pro capabilities are not production-configured.
- **Credit ledger:** locked/idempotent reservation/settlement/reversal SQL is locally tested. The service is not a demonstrated production billing path. Idempotency-key reuse with changed parameters is an open correctness issue. SQL tests cover concurrent reservations and ledger idempotency, but no end-to-end provider-charge plus credit-ledger duplicate-charge scenario was exercised.
- **Monetag:** backend policy checks are designed to require eligible Free entitlement, consent, approved placement and enabled flag, excluding paid/private routes. No publisher account, approved site, ad zone, consent manager, frontend tag or ad delivery is verified. Paid-user exclusion has not been tested in a real rendered browser. Do not load ads.

## Security And Operations

- **Authentication:** Supabase Auth `getUser` verifies bearer tokens; the BFF session/token match check and same-origin mutation checks are local-source controls. Hosted Auth and browser journey are unverified. Registration remains closed.
- **RLS:** owner scopes and local PGlite tests exist; hosted roles, grants, migrations and policies are unverified.
- **Secrets:** application reads environment variables only. Key Vault/managed identity secret delivery is proposed, not implemented. Never place secrets in source, `NEXT_PUBLIC_*`, logs, artifacts or command lines. `SUPABASE_SECRET_KEY` is elevated privilege and needs least-privilege review. BYOK keyring is absent/unwired.
- **Files:** private object authorization and signed grant checks exist; no concrete scanner/parser/processing consumer is active. PDF `%PDF-` prefix recognition is preliminary and not safe format validation. SEC-02/03 and deletion/purge findings remain open.
- **Webhook:** Polar route validates raw-body signatures using the Polar SDK, with event IDs and provider timestamps used for dedupe/order controls. No endpoint is deployed or sandbox-delivery tested. Operator endpoints use a shared admin secret; no production operator identity/rotation/ingress review exists.
- **Audit/telemetry:** Pino JSON request logs include request ID, route template, status, duration, active requests and RSS; secret fields are redacted and request bodies are not logged in inspected paths. No production sink, alerting, retention, access control or dependency spans are configured.
- **Security gates:** SEC-01 account erasure High remains open; SEC-02–05 medium findings remain; dependency/SCA scan is unverified. This is not a penetration test or compliance certification.

## Performance And Cost Evidence

- Only local Windows/Node 26 `/health/live` loopback benchmark exists: 3,000 requests, concurrency 16, zero errors, about 5,155 req/s; p50/p95/p99 2.685/5.708/8.109 ms; sampled process working set about 64–83 MiB. It uses no Auth, database, storage, TLS, BFF, business route or queue. It is not an Azure capacity/SLO measurement.
- Exact-cache synthetic experiment deliberately had 500 hits in 1,000 calls (50%); mock executor calls were avoided. This is not product hit rate, provider cached tokens, token savings or cost savings.
- No real token consumption, provider billing, per-task cost, production API latency or cache-hit rate exists.
- Owner requirement is App Service B1, documented as Linux 1 vCPU, 1.75 GB RAM, 10 GB storage and no deployment slots. There is no B1 deployment or representative Linux test. The separately prepared East US B2ats_v2 VM estimate is `$0.0094/hour × 730 = $6.86/month` compute-only; it is not a B1 estimate or a system total. Supabase, storage, IP/network, monitoring, backup, AI, email, Polar, taxes and human operations remain unpriced.

## Final Test And Security Evidence

- Frontend: `npm test` passed **72 files / 749 tests**; `npm run typecheck`, `npm run lint` and `npm run build` passed locally.
- Backend: `npm test` passed **15 files / 132 tests**; `npm run test:integration` passed **6 files / 33 PGlite tests**; backend typecheck, lint and build passed.
- Combined: **914 passing Vitest tests**. All these checks ran on Node 26.15.0, outside the declared root/backend engine ranges; supported-runtime checks remain required.
- Browser/E2E/accessibility: `npm run test:e2e` fails during config load on Node 26 before discovery. **0 browser tests** ran; no current screenshots, traces, axe scan, browser console/network evidence or accessibility acceptance exists. The configured harness mocks Supabase and does not start the backend.
- Security: source-level review found **no Critical issue confirmed**, but this is not a penetration test. SEC-01 account erasure is High/open; SEC-02–05 are open Medium findings; dependency/SCA status and hosted Auth/RLS/Storage are unverified. Polar signature checks have local assertions but no deployed/sandbox webhook exercise.

## Deployment State And Owner Actions

No Azure resource, API endpoint/domain, approved production deployment workflow, managed identity, Key Vault, hosted migration, backup, DNS/TLS, monitoring or production secret setup was verified. The frontend's production host is also unknown; preserve checked-in root/OpenNext/Wrangler configuration and current host until the owner/platform confirms it.

Owner decisions required before implementation or spend:

1. Confirm Azure App Service B1 remains the target, or explicitly supersede it with the VM proposal. Identify region, Linux/runtime, app/resource owner, downtime acceptance and capacity test target. Do not infer a VM approval from its estimate.
2. Approve product launch scope/plan matrix and Free/Paid/Pro entitlements, including BYOK, credits, ads and paid-user edge states. Supply no price assumptions by inference.
3. Have privacy/legal/security owners resolve account deletion, data-class retention/purge, approved policy text, residency, processor terms and any time-bounded exception. SEC-01 blocks release.
4. Approve isolated non-production Supabase project, database owner, migration process, test accounts, RLS/grants checks, separate database/storage backup and restore owners/RPO/RTO.
5. Approve provider/model and source allowlist with commercial license, rate/quota, privacy/retention, attribution, budget and fallback per workflow; otherwise keep providers disabled.
6. Decide Polar catalog, prices, tax/currency, proration, refund, past-due and sandbox plan; provide product IDs/token/webhook secret only through approved secret custody. Separately approve any Monetag publisher/site/zone/format/consent and paid-user exclusion.
7. Name frontend host/DNS owner, backend FQDN, BFF origin, TLS/ingress owner, monitoring/backup owners and monthly spend ceiling. Preserve existing frontend hosting settings.
8. Approve closure/disposition of the remaining defects in `68-final-defect-register.md` and the exact supported-runtime/browser/hosted acceptance evidence required for a later release decision.

After owner decisions, engineering should produce a committed/reproducible backend artifact, run Node 24 checks, complete isolated feature adapters and browser/live-backend tests, verify approved staging RLS/storage/billing, benchmark the selected host, and rehearse restore/rollback. This is future work, not an instruction to deploy now.

**STOP:** this handoff is not deployment approval. Await explicit owner authorization before any resource, cost, DNS, credential, hosted migration or production action. See `71-production-runbook.md` for gated operational sequence.
