# Independent Brintellio Final Acceptance Audit

> **Historical acceptance snapshot (2026-12-17):** This audit's App Service B1 versus VM and active-host findings are superseded by the 2026-12-23 owner decision. Use `docs/production/13-remediation-and-acceptance-report.md` for current source-verified release acceptance and `docs/production/07-deployment-authority-and-release-contract.md` for current targets.

**Audit date:** 2026-12-17  
**Disposition: FAIL**  
**Scope:** current working tree, owner requirements, implementation, migrations, configuration, selected tests and current-run browser attempt. This audit does not rely on prior completion summaries as proof. No production or hosted service was contacted; no secret values were read; no resources were provisioned.

## Decision

Brintellio does not pass final acceptance. The tree contains useful, locally tested foundations, but multiple owner-required product workflows are disconnected or disabled, production authorization/configuration is unverified, account erasure is unresolved, and current browser verification cannot start. There is no confirmed Critical vulnerability in this source review, but open High findings and required acceptance gates prohibit PASS.

## Method And Repository State

- Read owner decisions in `docs/backend/09-approved-requirements.md`, historical conflicts, current implementation/integration matrices, deployment material, migration and security reports, and targeted source/test evidence.
- Independently ran root and backend tests, typecheck, lint and build. The exact results are in **Reproduced Checks** below.
- Current `git status --short` shows a dirty working tree. `/backend/`, new backend migrations, BFF/personal-knowledge routes, workflow files and many audit docs are untracked; frontend source/config/test files are modified; four root research documents are deleted in the working tree while corresponding research content is untracked. These were not reverted. A clean checkout of current `HEAD` does not include the untracked implementation.
- No external credentials or production values were printed or inspected. The build reported loading `.env.production.local` and `.env.local` by filename only.
- Local PGlite and mocked tests are not hosted Supabase, live provider, production tenant-isolation, or browser evidence.

## Owner Requirements And Architecture

`docs/backend/09-approved-requirements.md:12-23` records the binding requirements: same repository, root frontend and host settings preserved, backend in `/backend`, Azure App Service Basic B1, Supabase Auth/PostgreSQL, private Supabase Storage, platform AI keys by default, no Free BYOK and optional Pro BYOK, Polar, Monetag only for eligible Free accounts, complete product scope, and no provisioning without approval.

The older `/backend` topology records App Service B1 (`11-deployment-topology.md:17,61-67`). New VM preparation is expressly marked a proposal requiring owner resolution (`62-azure-deployment.md:5-13`; `66-deployment-approval-checklist.md:11-14,73-88`). The VM price and benchmark therefore do **not** resolve or validate the owner's B1 target. Historical Vercel/Pages/Worker statements remain in old docs; they are superseded design history, not evidence of the active host.

Root Next.js/OpenNext/Wrangler configuration remains in place and was not migrated. Existing root source was modified for integration and UX; the configuration preservation rule is not evidence that the production host is known. `package.json` still has Cloudflare preview/deploy scripts. No App Service configuration or backend deployment workflow was verified.

## Critical Path Inspection

| Area | Actual finding | Evidence and disposition |
|---|---|---|
| API/authentication | Backend derives actor from Supabase `auth.getUser(token)` and validates bounded bearer input. Workspace queries forward actor token. | `backend/src/auth.ts:13-67`; `backend/src/workspaces.ts:138-175`; local tests pass. No production Supabase/JWT configuration tested. Implemented but not hosted-verified. |
| Schema and RLS | Migrations define personal workspaces/projects and newer storage, knowledge, AI, jobs and billing data. Owner policies/service-only functions are present; tests use PGlite. | `supabase/migrations/20261211170000_personal_workspaces_and_projects.sql:22-72`; `backend/tests/integration/`. No production migration ledger/grants/RLS verification. |
| Private files | The bucket is private; read checks require owner/workspace, ready asset and matching path. Signed download grants are short-lived; upload claims are rechecked. | `20261216090000_private_storage_and_processing.sql:232-263`; `backend/src/storage/service.ts:138-152,179-214`; `backend/src/storage/routes.ts:152-177`. These primitives do not make upload processing operational: storage is disabled at server startup and handlers are absent. |
| BYOK | AES-256-GCM encryption binds ciphertext to owner/provider/credential version. Routes/service are optional and not wired into default server startup. BYOK entitlement checks return configured feature flags; migration does not establish that only the Pro plan can receive `byok`. | `backend/src/byok.ts:47-119`; `backend/src/server.ts:29-37`; `20261216150000_billing_entitlements_credits_ads.sql:274-305`. Pro-only policy is not proven; keep disabled pending trusted plan rules and key custody. |
| AI, RAG, cache | AI gateway validates task/model/limits and has actor/workspace/version-scoped exact cache keys. Authorized source replacement/citation checks exist when a resolver is injected. The registry is empty; neither gateway nor BYOK is injected in server startup, and there is no concrete RAG resolver. | `backend/src/ai-cache.ts:3-26`; `backend/src/ai-gateway.ts:224-263,349-352`; `backend/src/server.ts:29-37`; `backend/src/ai-routes.ts:154-161`; `backend/src/model-registry.ts:25-26`. AI task execution returns unavailable; no live RAG or model call occurred. |
| Prompt/response caching | Provider-side prompt caching, semantic response caching and embeddings are explicitly inactive. AI exact cache is local, bounded and private-scoped; it is not provider prompt-cache proof. | `docs/backend/33-ai-gateway.md:29-33`; `backend/src/ai-cache.ts`. |
| Provider/license checks | Production provider runtime requires enabled registration, recent complete verification and approved license; full-text use checks per-operation permission. Registry is empty; no provider is production eligible and no content feed is active. | `backend/src/providers/registry.ts:9-18,42-43`; `runtime.ts:119-138`; `canonical.ts:151-156`; `docs/backend/29-provider-verification.md:477-479`. No source rights are inferred from public endpoints. |
| Credit/payment safety | SQL reservation/settlement uses locking/idempotency, Polar route uses official signature validation and event ID deduplication. However, reuse of a reservation/idempotency key with changed request parameters is not compared against the original request. No deployed product/plan config or live Polar flow exists. | `20261216150000_billing_entitlements_credits_ads.sql:605-695`; `20261215180000_ai_gateway_and_usage.sql:129-134`; `backend/src/ai-gateway.ts:173-185`; `backend/src/billing/routes.ts:79-103`; `backend/src/billing/polar.ts:16-19`. No double charge was reproduced; medium correctness/idempotency issue remains. |
| Product/plan provisioning | Billing migration does not seed a Free plan, plan features, Polar product map, or Monetag placement. Integration tests insert sample configuration themselves. A fresh deployment therefore fails closed rather than providing a configured product. | `20261216150000_billing_entitlements_credits_ads.sql:1-58,274-306`; `backend/tests/integration/billing-migration.test.ts:30-61`; `backend/src/billing/repository.ts:52-61`. |
| Monetag | SQL/API eligibility requires feature enablement, eligible Free plan, placement and consent; paid plans are excluded. No placement is seeded and frontend has no ad renderer/consumer. | `20261216150000_billing_entitlements_credits_ads.sql:999-1025`; `backend/src/billing/routes.ts:237-244`; proxy allowlist is not frontend activation. No ad serving or revenue claimed. |
| Jobs/storage processing | Generic queue SQL implements durable acceptance, leases and retry/dead-letter primitives, but handler registry is empty and server does not start the worker; all job types reject as disabled. Storage processor defaults false. Storage queue's exhausted lease can remain leased without a failure/dead-letter transition. | `backend/src/jobs/handlers.ts:3-11`; `backend/src/server.ts:18-27,35`; `backend/src/jobs/routes.ts:124-127`; storage migration claim logic `20261216090000_private_storage_and_processing.sql:562-588`. Queue primitives are tested, not an operating feature pipeline. |
| Frontend transport | Workspace/project client uses BFF only when explicitly configured; checked-in example/default is `legacy`. Most product screens call `/api/v1/...` paths with no corresponding backend adapter. Generic backend AI/jobs/storage contracts and UI DTOs differ. BFF buffers request/response bodies and caps responses; it is not transparent SSE streaming. | `src/lib/workspace/client.ts:19-24`; `.env.example:5-8`; `src/components/dashboard/overview-interactions.tsx:146-155`; `docs/backend/50-frontend-backend-integration.md:24-33`; `src/app/api/backend/v1/[...path]/proxy.ts:6-10,22-79,128-215`. |
| Errors/performance | Errors are sanitized and requests have bounds. There is no global shared burst/concurrency limit; readiness is dependency-blind. Worker SQL globally serializes work. A health-only desktop microbenchmark is not service capacity evidence. | `backend/src/app.ts:93-143`; `backend/src/jobs/runner.ts:196-200`; `62-azure-deployment.md:28-33,37-54`. |
| Private-data deletion/retention | No account deletion workflow, general purge, stale-upload reconciliation worker or AI-result expiry is implemented. | `docs/backend/56-security-audit.md:13-21,23-61`; `supabase/migrations/20261216170000_ai_request_result_recovery.sql:47-61`. SEC-01 is an open High release gate. |

## Reproduced Checks

Commands below were run from the stated directory in this audit. All successful test/build runs used Node `v26.15.0`, npm `11.21.3`; root engine permits `<26`, backend requires `>=24 <26`. Passing on Node 26 is exploratory and not a supported-runtime acceptance run.

| Command | Actual result |
|---|---|
| `backend: npm test` | PASS: 15 files, 132 tests passed; duration 5.28s. |
| `backend: npm run test:integration` | PASS: 6 files, 33 tests passed; local PGlite. |
| `backend: npm run typecheck` | PASS; no diagnostics. |
| `backend: npm run lint` | PASS; no diagnostics. |
| `backend: npm run build` | PASS; TypeScript build. |
| `root: npm test` | PASS: 72 files, 749 tests passed; duration 25.36s. Node emitted experimental localStorage warnings. |
| `root: npm run lint` | PASS; no diagnostics. |
| `root: npm run build` | PASS: Next.js 15.5.29; compile successful, generated 19/19 static pages, routes collected. |
| `root: npm run typecheck` | One invocation overlapped `next build` and failed because generated `.next/types` files were transiently missing; rerun after build completed passed. Do not report the concurrent invocation as a source failure or conceal the rerun. |
| `root: npm run test:e2e` | BLOCKED before test discovery/browser launch: `Playwright 1.55 trace finalization does not complete reliably on Node 26. Use a supported Node version, such as Node 22...` from `playwright.config.ts:5`. 0 browser tests executed. |
| `git diff --check` | No whitespace errors; Git emitted only existing LF-to-CRLF working-copy warnings. Untracked files are not covered by this command. |

Total passing Vitest tests reproduced: **914** (132 backend unit + 33 backend integration + 749 frontend). No test here verifies a live service. No browser route, accessibility axe scan, screenshot, trace, console or network capture was generated in the current run. The Playwright harness is fixture/mock Supabase and does not start the backend (`playwright.config.ts:27-47`), so even a supported-runtime run would not itself prove real backend integration.

## Accessibility, E2E, Deployment And Costs

- Accessibility source coverage is extensive (`tests/e2e/accessibility.spec.ts` lists 27 product URL cases/26 unique paths and public/auth cases), but no current accessibility/browser test ran. Manual screen-reader and Firefox/Safari checks remain outstanding (`docs/ACCESSIBILITY_QA.md:27-33`). Automated source coverage is not current acceptance evidence.
- Backend Node/Hono shape is compatible in principle with a Node host: backend engine is Node 24 and server uses `PORT`/`HOST` (`backend/package.json:6-16`; `backend/src/server.ts:29-40`). Azure B1 runtime availability, exact deployment/startup, Linux behavior, 1 vCPU/1.75 GB capacity, and representative load are unverified. The local VM measurement targets a different proposed SKU and unsupported Windows Node runtime.
- Cost: B1 monthly price is **unknown** because region, plan offer, uptime and current App Service price were not selected/verified. `docs/backend/64-cost-estimate.md` estimates only an alternative East US Linux `Standard_B2ats_v2` VM at `$0.0094/hour × 730 = $6.86/month` compute-only. That is not a B1 price or total system cost. Disk/IP/network/monitoring/backup, Supabase, storage, email, providers, Polar, taxes and operations are unpriced; no free quota or revenue is assumed.
- External blockers: owner decision on App Service B1 vs VM; isolated Supabase project and hosted migrations; approved secret/key custody; provider/model, model terms/rates and platform credentials; Polar products, sandbox/production token and webhook secret; Monetag publisher approval/zone/consent; backend endpoint and frontend route/DTO/stream integration; approved SLO, traffic profile, quota and spend envelope.

## Final Acceptance

**FAIL.** The High account-erasure gate remains open; the required B1 target conflicts with a separate unapproved VM proposal and is not capacity-verified; broad frontend workflows do not reach operational backend adapters; the backend jobs/storage/AI integrations are disabled or unconfigured; current browser/E2E/accessibility evidence is absent; and clean-checkout/release provenance is not established for the untracked implementation. No code change in this audit would safely resolve owner, legal, hosting, credential, or product-contract decisions.

See `67-independent-acceptance-audit.md`, `68-final-defect-register.md`, and `69-feature-completion-matrix.md` together. The three documents are an evidence-based acceptance record, not deployment authorization.
