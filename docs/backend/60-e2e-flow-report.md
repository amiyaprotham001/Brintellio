# End-to-End Flow Report

Date: 2026-12-17  
Result: **No end-to-end browser workflow was executed in this run.** The configured Playwright command failed while loading the config on Node `v26.15.0`, before discovery, web-server startup, or browser launch. Therefore the table distinguishes existing isolated test evidence from verified end-to-end behavior.

## Browser Evidence

| Required capture | Result for every requested flow in this run |
|---|---|
| Route actually visited | None; no browser launched. Route column below names the intended product area only. |
| Viewport / theme | Not captured. |
| User state | Not captured in browser. Existing tests use synthetic sessions; no test account was signed in. |
| Screenshot path | None. No screenshots were produced. |
| Interaction result | No browser interaction was performed. |
| Console errors | Not observed; no page was loaded. |
| Network errors | Not observed; no browser requests were made. |
| Playwright command | `npm run test:e2e` from repository root; blocked by the Node 26 guard in `playwright.config.ts:4-5`. |

System Chrome is installed at the path configured by Playwright, but it was not launched. Existing files under `test-results-diagnostic/` predate this run and are not presented as current evidence.

## Requested Flows

For each of the 20 rows, the exact browser command was `npm run test:e2e` from the repository root. Per-flow executed test count is **0** (Playwright failed before test discovery); skipped count is **not applicable**, not zero; each flow is blocked before execution. The local evidence references below are unit/component/integration tests only and are not a substitute for that blocked browser run.

| # | Flow / intended area | Current-run result | Existing local evidence and dependency status |
|---:|---|---|---|
| 1 | Sign up / sign in (`/register`, `/login`) | NOT RUN in browser; no safe test credentials were supplied | `tests/e2e/auth-experience.spec.ts` is synthetic browser coverage but did not run. `.env.local` contains public Supabase client settings; that alone does not establish a test tenant/account. |
| 2 | Session forwarding | NOT RUN end to end | Synthetic bearer verification and session handling are covered by backend auth/app and frontend middleware tests; no browser-to-live-backend token forwarding was verified. |
| 3 | Profile (`/app/settings`) | NOT RUN in browser | Settings component tests are local UI tests; no external profile service was verified. |
| 4 | Workspace / project CRUD (`/app/workspace`) | NOT RUN in browser; PARTIAL local API/database coverage | Backend CRUD contract tests and PGlite tenant-isolation/migration tests passed. These use test fetchers and a local embedded DB, not deployed Supabase. |
| 5 | Discover (`/app/discover`) | NOT RUN in browser | `src/components/discover/` tests use mocked responses. Provider production registry is empty/unverified; no real discovery provider call was made. |
| 6 | Research (`/app/research`) | NOT RUN in browser | Local component/task tests use mocked API responses. Backend app tests explicitly return AI unavailable while routes are unwired; no real research task was submitted. |
| 7 | Verify (`/app/verify`) | NOT RUN in browser | Local component tests use mocked API responses; no real verification provider/task was configured or called. |
| 8 | Document upload (`/app/documents`) | NOT RUN in browser; upload capability is not enabled for live use | UI and backend storage unit tests passed. No safe test storage endpoint or upload browser interaction was used. |
| 9 | Document processing | NOT RUN end to end | Processor tests use in-memory storage, scanner, extractor, and repository doubles. Background jobs are not configured in backend env; no deployed worker ran. |
| 10 | Document chat | NOT RUN in browser | Component tests use mocked HTTP; private AI gateway/model is not configured and backend tests return AI unavailable. |
| 11 | Translate (`/app/translate`) | NOT RUN in browser | Component tests use mocked HTTP. No model/provider was configured, so no real translation was requested. |
| 12 | Audio (`/app/listen`) | NOT RUN in browser | Audio processor/component tests use synthetic providers/media. No real audio provider or worker was configured. |
| 13 | Library (`/app/library`) | NOT RUN in browser | Local component and personal-knowledge route tests are synthetic/local; no browser-backed hosted storage/database flow was exercised. |
| 14 | Alerts (`/app/alerts`) | NOT RUN in browser | Component tests use mocked API responses; no deployed alert backend/notification provider was verified. |
| 15 | AI usage and token reporting | NOT RUN end to end | Local AI gateway/usage tests use test repositories and provider doubles. No production model registry, provider, or usage ledger was activated. |
| 16 | Free-plan restriction | NOT RUN against checkout/service | Billing policy and route tests use local configuration. No real account entitlement was queried; billing remains unconfigured. |
| 17 | Pro BYOK eligibility | NOT RUN against a real user/provider key | BYOK encryption/route tests use synthetic key material. Backend secret/keyring configuration was not available; no key was stored or used. |
| 18 | Polar checkout / webhook (safe test mode) | NOT RUN | No Polar sandbox token, webhook secret, or configured product was found in backend env; billing is not enabled. No external webhook was sent. |
| 19 | Monetag eligibility policy | NOT RUN in browser or against live ads | `MONETAG_ENABLED` is not configured in backend env. No ad network or real eligibility decision was exercised. |
| 20 | User data isolation | NOT RUN in browser; PARTIAL local authorization/database coverage | Backend synthetic actor tests and PGlite RLS/isolation migration tests passed. No real multi-account hosted Supabase test was run. |

## Harness Limitation

`playwright.config.ts` starts a local mock Supabase server and the Next.js app; it does not start the backend API server. It also supplies a test-fixture flag, and individual E2E specs intercept/mock API responses. Even on a supported Node version, the current harness must not be described as testing actual backend responses unless it is separately configured to run the backend and the relevant specs are pointed at it. The current command failed before even this synthetic browser coverage could run.

No external flow was attempted without a verified isolated test dependency. This report does not assert successful signup, session forwarding, data mutation, document processing, AI usage, billing, ads, or cross-user browser isolation.
