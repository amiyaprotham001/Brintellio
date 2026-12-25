# Current Repository Baseline

**Source baseline verified:** 2026-12-24; **Azure inventory:** 2026-12-24  
**Repository:** `F:\m project\BRINTELLIO`  
**Remote:** `https://github.com/amiyaprotham001/Brintellio`

## Git State

| Item | Observed state |
|---|---|
| Branch | `main`, synchronized with `origin/main` at the current commit |
| `HEAD` | `9a978d04d5d08d8bd891d6044133e4145efad5db` |
| Tracked working-tree changes | Multiple pre-existing tracked changes remain; none were staged or committed during this assessment |
| Untracked working-tree content | `.agents/`, `.github/workflows/deploy-backend-staging.yml`, `.mcp.json`, `.vscode/`, `backend/deploy/` staging helpers, `docs/production/`, `skills-lock.json`, `supabase/.temp/`, and `test-results-diagnostic/`; preserved unless explicitly edited as part of this remediation |
| Recent history | `45c68c6` backend/owner handoff; current HEAD is later than that baseline |

The worktree was already dirty at assessment start. This remediation preserved unrelated tracked and untracked work, made no staging/commit, and did not change the diagnostic output directory. The exact state must not be treated as a clean checkout or as equal to the contents of `origin/main` beyond the HEAD commit.

## Current Architecture From Source And Owner Directive

- **Frontend:** Next.js 15 App Router, React 19, TypeScript, at repository root under `src/`. Owner approval on 2026-12-23 selects Cloudflare Workers + OpenNext to preserve SSR, middleware, Server Actions and Route Handlers. Local OpenNext build/preview passed; supported Node 24/Linux release and live integrations remain unverified.
- **Backend:** Node.js TypeScript/Hono application under `/backend`, with a separate `package.json`, lockfile, build, test and runtime scripts. Azure Linux VM is the selected target. A live VM exists in the active subscription but is not identified as staging, and the Hono service/runtime have not been verified on it.
- **Identity/data:** Supabase Auth and PostgreSQL are the intended identity and canonical relational data services. Fifteen migrations are present under `supabase/migrations/`. Local tests use PGlite and mocks; no hosted project was contacted.
- **Private files:** Supabase Storage, owner-scoped document catalog/upload/viewer/search/download/chat adapters, document processing, and retry migrations now exist in the worktree. Actual uploads remain fail-closed unless storage, scanner/OCR, database migration and worker configuration are available; no hosted project was contacted.
- **AI/business services:** AI, BYOK, Polar, credits, entitlements and Monetag backend code exist but registries/products/placement configuration and external credentials are absent or disabled. No production call is claimed.
- **CI:** `.github/workflows/quality.yml` runs quality checks. `.github/workflows/backend-linux.yml` validates, packages and attests backend release artifacts on Ubuntu/Node 24. `.github/workflows/deploy-backend-staging.yml` is a new manual, fail-closed staging workflow with provenance checks, protected-environment gate, Azure OIDC, target guards, authenticated smoke tests and conditional rollback. It is not configured or executed; no workflow authorizes production deployment.

## Source Inventory

| Area | Current tracked inventory |
|---|---|
| Frontend routes | Public marketing routes; Supabase-backed auth pages/callback; product routes for dashboard, workspace/projects, research, discover/topics/sources/articles, assistant, verify, translate, documents/viewer, audio/listen, library/collections, notes, alerts, digest, settings, developer pages; local Next API routes for auth callback, workspace/project CRUD, personal library/annotations/search, and backend BFF proxy |
| Frontend integration | Shared API client/contracts and authenticated BFF; workspace/project and Documents routes now have adapter paths. Research, general assistant/AI execution, sources/Discover, Verify, Translate, Audio, Digest, Alerts and several developer/billing flows remain partial, disabled or fixture-backed; see current `docs/production/13-remediation-and-acceptance-report.md` |
| Backend routes/services | Hono startup/app, Supabase token verification, workspaces, document catalog/storage/processing/search/chat adapters, AI task/BYOK interfaces, generic jobs/schedules, Polar billing, credits/entitlements and Monetag policy |
| Database | Fifteen ordered SQL migrations under `supabase/migrations/`, through `20261224124500_retry_failed_document_processing.sql`; clean-chain PGlite test passes, hosted migration status unverified |
| Tests | Frontend Vitest component/contracts/API-route tests; Playwright specs under `tests/e2e/`; backend unit tests; PGlite SQL/migration integration tests; local HTTP health test. Existing E2E fixtures/mock Supabase do not prove hosted integration |
| Deployment | Active OpenNext/Wrangler Worker config and build/preview/deploy scripts; backend Linux build plus gated Azure staging workflow are prepared; neither Cloudflare production deploy nor Azure VM deployment is verified |
| Historical audit evidence | Detailed prior audit/handoff under `docs/backend/00-73`; status and hosting references were reconciled against the current commit, not accepted as current without source confirmation |

## Runtime And Package Baseline

- Installed runtime: Node `v26.15.0`; npm `11.21.3`.
- Root engine range: `^20.16.0 || ^22.3.0 || >=24.0.0 <26.0.0` (`package.json:5-7`).
- Backend engine range: `>=24.0.0 <26.0.0` (`backend/package.json:6-8`).
- Root scripts include Next dev/build/start, ESLint, TypeScript, Vitest, Playwright, and OpenNext Worker build/preview/deploy (`package.json:8-20`).
- Backend scripts include Hono dev/build/start, typecheck/lint, Vitest unit and integration runs (`backend/package.json:9-16`).
- Node 26 is outside both declared ranges. Passing local checks on it are exploratory, not supported-runtime acceptance.

## Previous Reports Reconciled

| Prior statement | Current reconciliation |
|---|---|
| `docs/backend/00-repository-forensic-audit.md` says there is no `/backend`, only one migration, and `HEAD` is `59c125a` | Historical 2026-12-15 snapshot, superseded by tracked `/backend`, seven migrations, and pushed `45c68c6` |
| `docs/backend/09-approved-requirements.md` and `docs/backend/67-70` select Azure App Service B1 and preserve existing hosting | Superseded by the 2026-12-23 owner instruction: Cloudflare Workers + OpenNext frontend and Azure Linux VM backend |
| `docs/backend/67-70` describes implementation files as untracked and unavailable from a clean checkout | Stale after commit `45c68c6`; implementation and migration files are tracked on `origin/main` |
| Prior acceptance reports say frontend/backend features, jobs, storage processing and providers are partly wired or disabled | Source still confirms important gaps: empty job handler registry, no verified AI model/provider registry, conditional storage service, and multiple frontend API families without matching handlers; see current defect and contract records |
| Earlier reports describe Workers as historical or Pages static export as current | Superseded by the owner's 2026-12-23 approval of Workers + OpenNext; local runtime proof is recorded in `08-cloudflare-pages-deployment.md`. |

## Baseline Status

- Git state: the worktree is dirty and has untracked files/directories; preserve them and do not treat local state as matching `origin/main`.
- Azure infrastructure inventory (read-only, 2026-12-24): one running untagged Ubuntu 22.04 VM exists; its public IP has no DNS label, and the attached NSG permits SSH and TCP 2202 from any source. It is not safe to classify or use as staging without owner confirmation.
- Source/configuration inventory: **UPDATED 2026-12-24** with Documents adapter and OpenNext compatibility fixes; remaining source gaps and external gates are recorded in the current production acceptance report.
- Supported Node runtime: **BLOCKED** on this machine because only Node 26.15.0 is established in the current shell and it violates both package engine ranges. Supported-runtime verification remains outstanding.
- Cloudflare Pages remains static-export-only for the current Next.js SSR app; official Cloudflare docs were rechecked 2026-12-24. OpenNext Worker build, local preview, and explicit production dry-run passed after pinning Wrangler-compatible date `2026-12-22`. Production deploy state, Azure VM, Supabase Auth redirect configuration, Polar, Monetag, and paid AI providers: **NOT VERIFIED**.
- Production readiness: **FAIL** pending the release gates in `12-remaining-blockers.md` and final acceptance record.
