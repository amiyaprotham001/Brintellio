# Known Limitations

**Reviewed:** 2026-12-17  
**Overall acceptance:** FAIL / NOT PRODUCTION READY  
This list is based on the current working tree and local test evidence. It deliberately distinguishes code, tests, and live service status. A route, migration, mock, fixture or passing unit test is not production activation.

## Release-Blocking Product And Architecture Limits

- The owner-reconciled target is Azure App Service Basic B1, but a separate VM proposal exists. No final owner decision superseding B1, endpoint, resource, region or cost approval is evidenced.
- Product API integration is partial. Workspace/project and document-personal-knowledge routes have local handlers; most feature UI API paths (Discover/source feeds, Digest, Research, Verify, Documents processing/chat, Assistant, Translate, Audio, Alerts, billing UI) do not reach complete matching backend feature adapters.
- The JSON BFF buffers responses with a 1 MiB cap. A separate authenticated `/api/backend/stream/v1/...` SSE pass-through for assistant messages and document chat now enforces same-origin POSTs, idempotency keys, an allowlist, 16 MiB byte cap, 120-second timeout and downstream cancellation. Backend assistant/document-chat capabilities still report `streaming: false`; no product streaming workflow is enabled or end-to-end verified.
- Backend, migrations, routes and workflow content exist in untracked working-tree state. A clean checkout at inspected `HEAD` will not contain those uncommitted artifacts. There is no reproducible committed release artifact.
- No public registration activation, final legal/privacy/terms text, contact delivery or approved feature launch/plan matrix was verified.

## Backend And Runtime Limits

- Backend is Hono/TypeScript/Node ESM under `/backend`; engine is `>=24.0.0 <26.0.0`. Local machine uses Node `v26.15.0`; builds/tests on it are exploratory. The selected Azure runtime, app settings, deploy workflow, host startup, Linux behavior and shutdown have not been tested.
- App Service B1 is documented at 1 vCPU / 1.75 GB / 10 GB and has no deployment slots. Actual regional availability, price, app fit, concurrent usage, monitoring overhead and SLO are unknown.
- Current `GET /health/ready` is static and dependency-blind. Health 200 does not prove Supabase or provider availability.
- No shared short-window per-actor/workspace rate or concurrency enforcement has been verified. Request-body and storage limits exist but are not a capacity benchmark.
- Generic job SQL is tested, but handler registry is empty, worker is not started, and every job type remains disabled. Generic SQL globally serializes work. Storage queue has a terminal state gap after final lease expiry.

## Identity, Data, Security And Privacy Limits

- Supabase Auth `getUser` verification, owner filters and RLS are implemented/tested locally. No hosted Supabase Auth, grants, schema ledger, RLS, bucket or two-user isolation test has run.
- Migration tests use PGlite, not the hosted Supabase project. Current hosted database, Storage bucket, migration state, project region, plan and role privileges are unknown.
- SEC-01 High: no account deletion/private-data erasure workflow; direct Auth deletion can strand Storage bytes and leave job/ledger records. Do not claim export/deletion or offer account deletion.
- SEC-02: pending uploaded objects can be stranded without a reconciliation consumer. SEC-03: authenticated asset RPC lacks row-count/rate cap. SEC-04: no shared short burst/concurrency limit. SEC-05: no age-based purge for user-derived data and AI recovery output.
- Private file policies and signed grant code exist, but processing is disabled. No live malware scanner, safe PDF/parser validation, OCR/extraction, audio handler, or deletion worker is registered. `%PDF-` prefix is only preliminary MIME detection.
- The private document path and UI contract are not integrated. Upload/processing success must not be claimed. Supabase object deletion and account-wide erasure remain unverified.
- Code logs structured request metadata and redacts known fields, but production proxy/log sink/monitoring retention, access control and incident response are absent/unverified. SCA/advisory scan was not run.

## AI, Providers, Cost And Usage Limits

- Model registry is empty; source provider registry is empty. No platform model/provider is active and no real provider call, token usage, invoice, rate, cost per task, quality/citation evaluation or cost saving was measured.
- AI gateway is not injected in server startup. AI routes fail closed. No production AI executor, platform secret, budget seed or approved model endpoint exists.
- BYOK crypto is implemented, but service/keyring/repository wiring is absent. Current feature gate data does not independently prove Pro-only access; do not make BYOK available.
- Exact AI response cache is process-local, bounded and private-scoped. It is not a shared cache. Provider prompt caching, semantic cache, embeddings, batching and production RAG are not active. No concrete authorized source resolver is wired.
- Synthetic benchmark cache hit rate 50% was prescribed by its 500 miss + 500 hit test design. It is not observed user traffic or provider cached-token data.
- Usage reservation/settlement primitives do not equal an operating wallet. Plan/budget records are not seeded, shared burst controls are absent, and ambiguous AI reservation reconciliation has no operational pathway. Reuse of an idempotency key with changed request parameters is not fully rejected.
- No provider is production eligible. Candidate registry verification was dated 2026-12-15; quotas/terms are dynamic, many account quotas and legal rights remain unknown. Do not use candidate list as an allowlist.
- Provider limitations include BBC commercial RSS permission, Jago terms, item-level academic/content licenses, unknown Europe PMC quota/rights, WHO commercial-use incompatibility absent written rights, non-commercial Open-Meteo free tier, restrictive public Nominatim policy, and NewsAPI Developer production restriction.

## Storage, Billing And Advertising Limits

- Supabase private Storage is the intended initial option; live project/bucket/policy/quota/plan/price/backup are unknown. Current proposed ceiling: 25 MiB, two active uploads, 60-second grant. Quota is not provisioned/validated against an account.
- Cloudinary is an unconfigured candidate for suitable non-private media only. Azure Blob/R2/other storage is not selected.
- Polar integration source implements signature/idempotency controls, but provider record says merchant status `created`, checkout/renewal/payout disabled, no products and no webhook endpoint. No live checkout/payment/webhook test exists.
- Billing migrations do not seed Free/Pro/Paid plans, product mapping, entitlements or Monetag placements. Checkout and entitlements fail closed on fresh unseeded configuration. Owner prices/tax/proration/past-due/refund policy is missing.
- Credit ledger is local-tested; no deployed billable flow. Idempotency parameter mismatch and ambiguous reservation reconciliation are open concerns. SQL tests exercise concurrent reservation/idempotency primitives, but no end-to-end provider-charge plus ledger duplicate-charge scenario or live provider reconciliation run occurred.
- Monetag is not active: no approved account/site/zone/tag/format/consent manager or UI renderer; Free-only eligibility has local SQL assertions but no real browser proof. Do not show ads or count ad revenue.

## Performance, Accessibility And Testing Limits

- Local 3,000-request benchmark was Windows Node 26 loopback health-only. It had zero remote dependencies and does not establish B1/VM fit, API SLO, memory headroom, CPU credits or supported runtime performance.
- No real API route latency, frontend-to-backend trace, authenticated DB query profile, upload peak, live worker, Core Web Vitals, provider cache hit rate, tokens/task or total monthly cost exists.
- Root/backend typecheck, lint, builds, and 914 total tests passed locally on unsupported Node 26. Root typecheck briefly failed while overlapping `next build` and passed on sequential rerun.
- `npm run test:e2e` aborts before Playwright discovery/browser launch on Node 26. Current-run browser test count is zero, with no screenshot, trace, axe output, console/network capture, live responsive test, or screen reader run.
- Playwright harness uses mock Supabase and fixtures and does not start the backend. Even when it runs, existing suite alone cannot prove live backend workflows.
- Manual NVDA/JAWS/VoiceOver/TalkBack and Firefox/Safari checks remain open; automated axe coverage is not certification.

## Deployment, Cost And Operations Limits

- No Azure resource, App Service, VM, subscription authorization, quota/capacity lookup, domain, DNS, certificate, firewall, OIDC identity, Key Vault, deploy workflow, monitoring sink or production secret was verified/created.
- The source/example defaults workspace/project calls to BFF and uses loopback only for local development. No approved production `BACKEND_API_ORIGIN` or active frontend deployment setting was verified; BFF calls fail closed without an origin. Preserve the hosted settings until the approved origin and authenticated browser flow are available.
- Only workspace/project has a matching backend DTO and default BFF transport. Explicit Next.js handlers for library, annotations and search remain on the compatibility path; other allowed proxy paths are not evidence that their feature adapters or DTOs are complete. Playwright retains legacy fixtures and adds a separate authenticated BFF scenario.
- Database startup does not auto-run migrations. Hosted migration order/state, backup/PITR entitlement, object backup, restore, RPO/RTO and downtime procedure remain unverified.
- Only alternative VM pricing exists: East US B2ats_v2 compute at approximately `$6.86/month` for 730 h; this is not App Service B1 pricing or complete system cost. All Supabase, IP/network, disk, monitor, backup, storage, email, AI, billing, domain, tax and operator costs remain unknown.
- No committed release artifact, controlled deployment, monitoring/alerts, on-call, disaster recovery, or practiced rollback is evidenced. Single-instance B1/VM option does not imply zero downtime.

## Evidence References

- `67-independent-acceptance-audit.md`: reproduced commands, critical source review, cost and browser result.
- `68-final-defect-register.md`: High/Medium/Low/Informational findings and disposition.
- `69-feature-completion-matrix.md`: per-module acceptance status.
- `50-frontend-backend-integration.md`: connected versus unconnected workflows.
- `56-security-audit.md` and `58-remediation-register.md`: security findings and release gates.
- `62-azure-deployment.md` through `66-deployment-approval-checklist.md`: explicitly unapproved deployment proposal and gates.

**Owner gate:** do not call the system production-ready or accept production users, payments, ads, uploads, AI/provider traffic or migrations while these relevant limitations remain. Await explicit owner approvals and verify each gate independently.
