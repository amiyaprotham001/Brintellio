# Baseline Test Report

**Audit date:** 2026-12-15  
**Status:** PARTIALLY IMPLEMENTED (baseline checks: typecheck/lint/unit/build passed; E2E blocked; live integration not run).  
**Runtime:** Node v26.15.0; npm 11.21.3; Next.js 15.5.29. `package.json:5-6` allows `^20.16.0 || ^22.3.0 || >=24.0.0 <26.0.0`.

## Existing Checks

| Check | Exact command | Result | Captured evidence / limitations |
|---|---|---|---|
| TypeScript | `npm run typecheck` | **PASSED** | Exit 0; output `tsc --noEmit`, no diagnostics. |
| Lint | `npm run lint` | **PASSED** | Exit 0; output `eslint .`, no diagnostics. |
| Unit/component/API handler tests | `npm test -- --reporter=dot` | **PASSED** | Vitest 4.1.12: **69 test files passed, 732 tests passed**, duration 23.66s. Existing route/API tests use mocked Supabase; component feature tests mostly mock HTTP. This does not prove any live service. |
| Production build | `npm run build` | **PASSED** | Next 15.5.29 compiled, linted/types checked, collected page data, generated 14 static pages, finalized traces. Dynamic routes include the three workspace API files plus all app pages/auth callback. Exit 0. Local build is not Azure/Workers/Pages compatibility evidence. |
| Playwright E2E | `npm run test:e2e` | **BLOCKED** | Exit nonzero before browser launch. `playwright.config.ts:4-6` throws: `Playwright 1.55 trace finalization does not complete reliably on Node 26. Use a supported Node version, such as Node 22, to run browser tests.` `where.exe node` found only `C:\Program Files\nodejs\node.exe`; no alternate Node 20/22/24 executable was found. Chromium/browser execution and E2E test count: **0 run**. |
| API integration | No dedicated package script; handler tests run via unit suite. | **NOT RUN** against service | Route tests mock Supabase; no isolated DB/API endpoint contract credentials or `supabase` CLI. |
| Real Auth/DB/RLS/storage/provider | No safe external integration command configured. | **NOT RUN** | No live signup, session, migration, two-user RLS, storage, Azure, provider, payment, ad or job tests. Do not infer success. |

## Warnings Observed

- Vitest passed while emitting React warning in `src/components/discover/topic-details.test.tsx`: duplicated child key `topic-story-1` in the test `topic details > isolates navigation from pending mutations and pagination state`. It merits review of overlapping-page/story-ID deduplication; the tests themselves passed. This is a test-observed warning, not a confirmed user-facing incident.
- Vitest emitted Node experimental warning that `localStorage` is unavailable without `--localstorage-file`.
- `src/components/settings/settings-theme.test.tsx` emitted React warning about a script tag when rendering a client component.
- `npm run test:e2e` also emitted Node `DEP0205` (`module.register()` deprecated) before the explicit Node 26 guard stopped it.
- `next build` reported environment file names `.env.production.local` and `.env.local`; those ignored files exist. No values appeared in this report or were read for disclosure. Build did not contact or validate Supabase.

## Exact Command Output Summaries

```text
> brintellio@0.1.0 typecheck
> tsc --noEmit
Exit 0
```

```text
> brintellio@0.1.0 lint
> eslint .
Exit 0
```

```text
Test Files  69 passed (69)
     Tests  732 passed (732)
Duration 23.66s
Exit 0
```

```text
> brintellio@0.1.0 build
> next build
Next.js 15.5.29
Compiled successfully; type/lint passed; static generation 14/14; route collection complete.
Exit 0
```

```text
> brintellio@0.1.0 test:e2e
> playwright test
Error: Playwright 1.55 trace finalization does not complete reliably on Node 26. Use a supported Node version, such as Node 22, to run browser tests.
  at playwright.config.ts:5:9
Exit nonzero; no browser tests started.
```

## Not Run / Not Measured

- Azure App Service B1 deploy/compatibility, Cloudflare deploy/preview, and frontend deployment configuration verification.
- Authenticated browser tests, complete visual acceptance, browser screenshot review, accessibility certification, load/performance/Core Web Vitals or real-user metrics.
- Live RLS/migration application, storage-bucket policy, cross-user tests, SSRF tests, malicious file/parser tests, CSRF/CORS, rate/quota concurrency, secret scanning, audit logging or recovery/deletion.
- AI provider capability/terms/pricing, token usage, prompt caching, AI quality/citations, ad/payment provider terms/webhooks, and any billable resource.

The failing E2E precondition was not “fixed” because implementation and toolchain changes are out of scope for this audit. Do not mark E2E passed based on prior historical test runs or screenshot artifacts.
