# Brintellio Repository Forensic Audit

> **Historical audit snapshot, superseded for deployment (2026-12-23):** Its App Service B1 and preserve-current-host statement predates the selected Cloudflare Workers + OpenNext and Azure Linux VM topology. Use `docs/production/07-deployment-authority-and-release-contract.md` and the current acceptance report for release decisions.

**Audit date:** 2026-12-15  
**Scope:** Read-only inspection of the current checkout, public `main`, project history, docs and available checks. The nine files under `docs/backend/` are the only files created for this audit. No source, config, migration or existing report was changed.  
**Audit outcome:** COMPLETE AND VERIFIED for repository evidence; live services and browser E2E remain unverified/blocked as recorded below.

## Executive Summary

Brintellio is a Next.js 15.5.29 / React 19 / TypeScript frontend in the repository root, with Supabase SSR Auth and one implemented product API family: personal workspace/project CRUD. Most of the broad product surface exists as routes and UI contracts, not operational services. There is no `/backend` directory or backend application in this checkout. The sole SQL migration creates personal workspaces/projects and owner RLS policies; neither live migration application nor database authorization was exercised.

The current checked-out commit is the same commit as the public `origin/main` (`59c125a54ea5223a7ad76e956816e2af92702dbe`). The local worktree is not clean: it has four tracked root research documents deleted, the corresponding/research files and other research materials untracked, and an untracked `test-results-diagnostic/` directory. These pre-existing local changes were preserved. Local tracked divergence from `origin/main` consists only of those four deletions.

At audit time, the Permanent Master Engineering Charter selected `/backend` on Azure App Service B1 and preserved the then-current frontend host. Those hosting choices are superseded by the 2026-12-23 Workers + OpenNext and Azure Linux VM decision. Supabase Auth/PostgreSQL, no default Blob/R2/MongoDB, Polar intent, Monetag Free eligibility and Pro-only BYOK remain product/service constraints where separately verified.

Typecheck, lint, 732 unit tests, and a production Next build passed at audit time. Playwright E2E was attempted and blocked before browser launch because the only installed Node is v26.15.0 and `playwright.config.ts:4-6` explicitly throws on Node 26. This historical audit predates the separate OpenNext Worker build/preview proof in `docs/production/08-cloudflare-pages-deployment.md`.

## Local Git and Public Repository

| Check | Evidence / result |
|---|---|
| Branch and commit | `main`, `59c125a` (`Complete frontend QA and Cloudflare deployment setup`); `origin/main` points to the same commit. |
| Current public `main` | `git ls-remote origin refs/heads/main` returned `59c125a54ea5223a7ad76e956816e2af92702dbe`, identical to local `HEAD`. |
| Tracked worktree changes | `D docs/AI_AND_PROCESSING.md`; `D docs/DATA_MODEL.md`; `D docs/FRONTEND_API_INTEGRATION_MAP.md`; `D docs/FRONTEND_READINESS_MATRIX.md`. |
| Untracked worktree content | `docs/research/` (includes those four moved/current research files, prompt master, data-source report and provider registry); `test-results-diagnostic/`. Contents were not removed or overwritten. |
| Recent history | `59c125a` current main; `5bbab5c` readiness/regression work; `90c5308` QA; `afb3f88` trust/privacy hardening; `8d86003` merge; `9f75610` initial architecture/commit history. `git log --oneline --all --decorate -12` inspected. |
| Tracked divergence | `git diff --name-status origin/main` reports only the four deleted root docs. `git diff --stat origin/main...HEAD` is empty because local commit and public main commit match. |

## Repository Map and Stack

- Root contains the existing Next app/configuration and npm lockfile; no `backend/` path was found.
- `package.json:33-47` includes `@supabase/ssr`, `@supabase/supabase-js`, Next `^15.5.0`, React/React DOM `^19.1.0`, TypeScript and Zod. Lockfile resolves Next 15.5.29 and Vitest 4.1.12.
- `tsconfig.json:2-23` uses strict TypeScript, bundler module resolution and `@/*` → `src/*`.
- `package.json:8-18` scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:watch`, `test:e2e`, plus Cloudflare preview/deploy scripts.
- Root routes are organized into public, auth and product route groups. The complete route and feature inventory is in `02-feature-and-route-inventory.md`.
- The actual `src/app/api/v1/` product handlers are three workspace/project route files; the auth callback is a separate handler. No API route directory exists for the other advertised capabilities.
- Supabase migration inventory contains only `supabase/migrations/20261211170000_personal_workspaces_and_projects.sql`.
- `playwright.config.ts` configures Chromium and local mock Supabase; Node 26 throws before the suite begins.

## Configuration and Environment Names

Variable names found in source/configuration or the two ignored local environment files (values deliberately not read or reported):

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `APP_BASE_URL`, `NEXT_PUBLIC_UPLOAD_ORIGINS`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, `CI`, `PLAYWRIGHT_PRODUCTION`, `P1_VISUAL_BEFORE`, `BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES`, and `NODE_ENV`.

`Test-Path` confirmed `.env.local` and `.env.production.local` exist. Key names extracted from them, without values, are `APP_BASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SUPABASE_URL`. Their values, account, production applicability and validity were not checked. `.env.example:1-9` contains neutral public Supabase placeholders, `APP_BASE_URL`, and optional upload origins. Do not treat the presence of ignored env files as proof of deployment configuration.

## Confirmed Facts

- Historical baseline claims of Next 15 / React 19 / TypeScript, Supabase SSR/Auth, workspace routes and many product interfaces still match package/config/source evidence.
- Supabase Auth code and protected route checks exist. Registration is intentionally closed in `src/lib/auth/registration-readiness.ts:1-5`.
- Personal workspace/project handlers verify the Supabase user, derive ownership server-side, validate input and same-origin mutations, query owner-scoped data, and set `private, no-store`; see `src/lib/workspace/server.ts:11-45` and the handlers listed in report 03.
- The migration enables RLS and owner policies for only `personal_workspaces` and `projects`. It contains no storage bucket or storage policy.
- Other feature screens issue requests for APIs absent from this checkout. Existing component tests exercise mocked client contracts, not service integration.
- This remains the Source → Evidence → Understanding → Personal Knowledge product direction (see `ARCHITECTURE.md:7, 22-23` and public home `src/app/(public)/page.tsx:72-76`), not evidence the chain is operational.
- No separate worker, Supabase CLI, Cloudflare project runtime, Azure service client, Polar/Monetag SDK, or AI provider adapter was found in source.

## Unverified / Blocked

- Supabase auth lifecycle, database connectivity, migration application, authenticated workspace CRUD, live RLS enforcement, backup/retention, storage buckets/policies, and production config.
- App Service B1 compatibility/deployment and Azure API contract; no backend app exists to deploy.
- Any external source API or license, AI provider endpoint/terms/model support, billing webhook, ad delivery, storage provider contract, real AI cost or real usage.
- Live API/E2E integration, authenticated browser journeys and full visual acceptance. E2E is blocked by Node version; mock unit tests do not replace these checks.
- Current GitHub web/API surface beyond `git ls-remote` head comparison was not inspected; remote main SHA comparison is conclusive for commit identity, not remote deployment settings.

## Blocking Findings and Risks

1. There is no backend under the owner-required `/backend` boundary; most product APIs and persisted workflows are missing.
2. No canonical owner-approved service catalogue/phase map or API contract is in the checkout.
3. Existing checked-in deployment/config/docs still promote Cloudflare/Vercel alternatives inconsistent with the latest owner lock.
4. Registration is closed; privacy/terms are draft/status content; contact validation does not send messages.
5. E2E cannot start with the current Node v26 runtime; no Node 20/22/24 executable was found on PATH.
6. Audit storage is only a schema proposal; private document storage policies and lifecycle do not exist.

## Rechecked Historical Defects

- **Still a major integration gap:** P03-003 remains: non-workspace feature services have no local handlers. Auth-gated route source and API inventory confirm this independently.
- **Still open:** P03-006 Privacy/Terms remain draft/status pages; P03-007 contact is browser validation only and explicitly not sent (`src/components/marketing/contact-form.tsx:44-46,88-92`).
- **Resolved in current code:** P03-001 deep-link return now carries pathname/query in middleware and product-layout fallback (`src/lib/supabase/middleware.ts:10-20`; `src/app/(product)/app/layout.tsx:33-35`). P03-004 mobile menu closes on Escape and restores focus (`src/components/shell/public-header.tsx:36-43`). P03-005 marketing now describes a sign-in form/registration status and unavailable auth accurately (`src/components/marketing/pricing-page.tsx:7-8`; home `page.tsx:63-66`). P03-008 `.env.example` has neutral placeholders (`:1-9`). P03-009 smooth scrolling is opted in via root layout (documented in `docs/FRONTEND_DEFECT_REGISTER_P03.md:175`). P03-010 maps research search results to `?taskId=` (`src/components/shell/global-search.tsx:92-99`). P03-011 uses per-instance IDs (`src/components/research/research-report.tsx:15-18,61-65`). P03-012 route docs distinguish actual and planned paths (`ARCHITECTURE.md:134-178`).
- **Configuration remains an environment question:** P03-002 was reported locally resolved in the defect follow-up (`docs/FRONTEND_DEFECT_REGISTER_P03.md:173`); this checkout has ignored `.env.local` and `.env.production.local`, but values were not examined and no Auth mutation/live app journey was tested. Production is not verified; public registration is intentionally closed.
- **Open frontend QA:** the current quality audit still marks full visual acceptance blocked and the load-more cursor reconstruction issue not fixed; assistant attachment/audio player focus concerns unverified (`docs/FRONTEND_QUALITY_AUDIT.md:5-7,93-95`). The just-run unit suite emits a duplicate React list-key warning in a topic test, which merits focused validation.

## Commands Run

Exact commands and captured outcomes are recorded in `07-baseline-test-report.md`. No implementation failure was fixed during this read-only audit.

## Scope Boundary

No implementation or deployment changes were made. Audit output creation does not authorize moving the frontend, adding providers, applying migrations, changing secrets, deploying, provisioning or charging any resource. Stop here pending the owner's next numbered prompt.
