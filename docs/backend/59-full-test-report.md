# Full Test Report

Date: 2026-12-17  
Scope: local backend/frontend test suites, production builds, migration and authorization checks, and configured Playwright/browser verification.  
Decision: **INCOMPLETE - NOT RELEASE-READY ON THIS EVIDENCE.** All runnable static checks, builds, unit tests, and local integration tests passed. Playwright did not load or launch because the available Node runtime is unsupported. No live service or browser workflow passed in this run.

## Environment And Evidence

- Node: `v26.15.0`; npm: `11.21.3`.
- Root and backend package engine ranges exclude Node 26. The Playwright config intentionally throws on Node 26 (`playwright.config.ts:4-5`). No alternate Node executable was available on PATH.
- Playwright dependency is `@playwright/test` `1.55.1`. System Chrome exists at the configured path, but it was not launched.
- Frontend `.env.local` has `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configured; values were not read into this report. Backend `.env` is absent. No backend API origin, AI provider/key, Polar credentials, or Monetag activation were found in the scanned local env files. The Playwright config overrides the frontend Supabase endpoint with its local mock server and enables test fixtures.
- The exact command outputs are summarized below in this report; no separate raw stdout log was archived. For failed Playwright initialization, see the exact error excerpt below. Test source paths are listed as reproducible supporting evidence.
- No fresh screenshots, traces, console logs, or browser network logs were produced. The pre-existing `test-results-diagnostic/` directory was not treated as evidence for this run.

## Command Results

| Area | Exact command | Result and count | Skipped / blocked | Evidence |
|---|---|---|---|---|
| Backend typecheck | `npm run typecheck` in `backend/` | PASS; TypeScript emitted no errors | N/A, not a test runner | This report; `backend/tsconfig.json` |
| Backend lint | `npm run lint` in `backend/` | PASS; ESLint emitted no errors | N/A, not a test runner | This report; `backend/eslint.config.mjs` |
| Backend unit/API/auth/security tests | `npm test` in `backend/` | PASS; 15 files, 132 tests | 0 skipped reported; 0 failed | `backend/tests/unit/**/*.test.ts`; Vitest aggregate recorded here |
| Backend integration and database migration tests | `npm run test:integration` in `backend/` | PASS; 6 files, 33 tests | 0 skipped reported; 0 failed | `backend/tests/integration/**/*.test.ts`; local PGlite migrations, not hosted Supabase |
| Backend build | `npm run build` in `backend/` | PASS; TypeScript build completed | N/A, not a test runner | This report; `backend/tsconfig.build.json` |
| Frontend typecheck | `npm run typecheck` at repository root | PASS; TypeScript emitted no errors | N/A, not a test runner | This report; `tsconfig.json` |
| Frontend lint | `npm run lint` at repository root | PASS; ESLint emitted no errors | N/A, not a test runner | This report; root lint configuration |
| Frontend unit/component tests | `npm test` at repository root | PASS; 72 files, 749 tests | 0 skipped reported; 0 failed | `src/**/*.{test,spec}.{ts,tsx}`; Vitest aggregate recorded here |
| Frontend production build | `npm run build` at repository root | PASS; Next.js 15.5.29 compiled and generated 19/19 static pages | N/A, not a test runner | This report; `.next/` build output |
| Playwright E2E, responsive, accessibility, visual checks | `npm run test:e2e` at repository root | BLOCKED during config load; no test suite started | Test discovery/count unavailable; no browser launched | `playwright.config.ts:4-5`; `tests/e2e/` |

Vitest totals: **93 files and 914 passing tests** (15 backend unit files / 132 tests, 6 backend integration files / 33 tests, 72 frontend files / 749 tests). The test summaries reported no skipped or failed tests. These checks ran on Node 26 despite the declared engine ranges excluding that runtime; passing on this unsupported runtime does not replace a supported-runtime release run.

There are no separate package scripts named API-contract, authorization, security, or component tests. Those assertions are included in the aggregate suites above. Relevant test files include `backend/tests/unit/app.test.ts`, `auth.test.ts`, `ai-routes.test.ts`, `storage.test.ts`, `billing-routes.test.ts`, `jobs-runner.test.ts`, `providers.test.ts`, `backend/tests/integration/migration.test.ts`, `src/app/api/v1/workspaces/projects.routes.test.ts`, and the corresponding component tests under `src/components/`.

## Playwright Failure Details

Exact command: `npm run test:e2e`  
Result: **BLOCKED before test discovery and before browser launch.**  
Error from `playwright.config.ts:5`:

> Playwright 1.55 trace finalization does not complete reliably on Node 26. Use a supported Node version, such as Node 22, to run browser tests.

Consequences: no route was loaded in a browser; no viewport, theme, or authenticated browser state was exercised; no interactions, console errors, or browser network errors were observed; no screenshot or trace path exists for this run. Do not interpret the build or Vitest component tests as visual/browser verification.

## Error-Handling Evidence And Gaps

The passing unit/integration tests include simulated cases, not a single real service failure matrix:

| Case | Result in local automated assertions | Evidence / limit |
|---|---|---|
| 401 / expired session | Covered with synthetic auth responses | `backend/tests/unit/auth.test.ts`, `backend/tests/unit/app.test.ts`, `src/lib/supabase/middleware.test.ts`, document/research component tests |
| 403 / cross-user access | Covered with synthetic actors and local RLS roles | `backend/tests/unit/app.test.ts`, `backend/tests/unit/ai-routes.test.ts`, `backend/tests/integration/migration.test.ts` |
| 404 | Covered for unknown routes and foreign resources | `backend/tests/unit/app.test.ts`, workspace/API and component tests |
| 409 | Covered as a mocked duplicate-document response in the UI | `src/components/documents/documents-dashboard.test.tsx`; not a live backend conflict workflow |
| 422 | Covered for invalid/unsupported local API input | `src/app/api/v1/personal-knowledge.routes.test.ts`; not a deployed API check |
| 429 | Covered in provider retry logic and mocked UI/API responses | `backend/tests/unit/providers.test.ts`, `src/components/shell/global-search.test.tsx`, translation tests |
| 500 | Covered for sanitized backend errors and mocked component failures | `backend/tests/unit/app.test.ts` and component tests |
| Provider timeout | Covered by a simulated fetch timeout | `backend/tests/unit/providers.test.ts`; no real provider was called |
| Database outage | Worker heartbeat failure is simulated | `backend/tests/unit/jobs-runner.test.ts`; no database outage was induced |
| Queue failure | Retry, lease, timeout, and dead-letter logic have local assertions | `backend/tests/unit/jobs-runner.test.ts`, `backend/tests/integration/background-jobs-migration.test.ts`; no deployed queue was exercised |
| Invalid/malicious file | Size mismatch, scanner result, extraction, and quarantine paths are simulated | `backend/tests/unit/storage-processing.test.ts`, `backend/tests/unit/storage.test.ts`; no external malware scanner was used |
| Network offline | No browser offline-mode test ran; a cross-product offline scenario is not established by these results | Playwright blocked before launch |

These results establish local code behavior only. They do not verify live CORS/ingress, Supabase, database availability, queue deployment, provider failure behavior, Polar webhook delivery, or browser no-silent-failure behavior end to end.

## Release Gate

Do not mark the release test complete. Run again on a supported Node version, launch the configured browser suite, and add/run a browser harness that reaches the real local backend before claiming actual backend response coverage. Use isolated test accounts and sandbox integrations only. The pre-existing High security finding SEC-01 remains open per `docs/backend/56-security-audit.md` and `docs/backend/58-remediation-register.md`.
