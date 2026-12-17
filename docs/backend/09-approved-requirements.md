# Approved Requirements Reconciliation

**Version:** 1.0  
**Date:** 2026-12-15  
**Authority:** Owner's PROMPT 02 requirements and the earlier Permanent Master Engineering Charter. Phase 01 audit evidence is in `00-repository-forensic-audit.md` through `08-missing-owner-inputs.md`.  
**Status:** Owner decision record. The owner subsequently requested implementation and production completion; this file remains authoritative for architecture decisions but does not supply missing commercial terms, credentials, resource identities, or deployment evidence.

## Final Owner Requirements

| Requirement | Reconciled decision | Current evidence / implication |
|---|---|---|
| Same repository/workspace | One Git repository and one VS Code workspace; no backend repo split. | Current repo is the workspace root. Keep frontend at root and backend in `/backend`. |
| Frontend boundary | Preserve the existing frontend in its present root location and do not change its hosting settings without a proven need and owner approval. | Root app is Next.js; current config includes OpenNext/Wrangler. Actual active production host is unverified (`05-deployment-conflict-register.md`). |
| Backend | Add a separate application under `/backend`, sharing repo/workspace but not React component business logic. | A Hono backend, generated OpenAPI contract, routes and tests now exist. Production bootstrap, dependencies and endpoint are not fully configured or deployed. |
| Backend hosting | Azure App Service Basic B1 is the fixed target. | This is a target decision, not evidence of an existing App Service or permission to create one. Linux pricing docs list B1 resources as 1 vCPU, 1.75 GB RAM and 10 GB storage; region/offer price was not calculated. |
| Identity | Supabase Auth remains primary. | Backend independently verifies Supabase access credentials; it must never trust an ID or identity header forwarded by the browser/BFF. Exact signing-key mode and token adapter need live project verification. |
| Canonical data | Supabase PostgreSQL remains the canonical business database. | Multiple local migrations and Supabase-backed repositories now exist. No hosted production project/migration ledger was verified. All schema and queue metadata belong in `supabase/migrations/`. |
| Object storage | Supabase Storage is the initial option for private user files/suitable assets; Cloudinary is a scoped image/media delivery candidate. | Private storage code and migrations exist, but production bucket/RLS/quota provisioning and the processing/deletion worker are not verified. Cloudinary is not the default for private documents. Azure Blob is not default. |
| Other services | A free/low-cost service is considered only for a concrete measured workload and verified commercial terms/limits, failure behavior, quota-exhaustion cost and exit path. | Do not add MongoDB, Redis, Meilisearch, Typesense, Azure Blob, Service Bus, API Management, Functions, Key Vault or another paid service just because a free tier exists. |
| AI | Platform-managed provider credentials are the default; Free cannot register personal AI credentials; Pro may opt into BYOK. | Gateway/accounting code exists, but no production provider executor/model/rate is approved or configured and the model registry is empty. BYOK activation also requires provider validators, encrypted credential persistence/key custody and owner-approved entitlement rules. |
| Payments and ads | Polar is the intended payment provider. Monetag is for eligible Free users only; Pro/paid users never receive Free-plan ads. | Polar/Monetag backend code exists and Polar production OAuth verified organization `brintellio` with USD currency. Polar status is `created`, checkout/renewal/payout capabilities are false, and no products exist. Plans/prices/webhooks/secrets and ad placements remain unconfigured. |
| Product scope | Preserve all approved areas, routes and plans, including Source → Evidence → Understanding → Personal Knowledge. | No phase label or incomplete route silently removes features. Phase changes require documented owner approval and explicit dependency/acceptance rationale. |
| Security/quality/cost | Verified Auth, authorization, tenant/RLS isolation, secure files, bounded provider work/spend, tests and honest failure states are acceptance requirements. | UI/mock responses are not production completion. No fake success, invented citations, uncaught errors, unbounded retries, unsafe public files or private cross-user cache. |
| Operations | Do not purchase, provision, deploy or create billable resources absent explicit approval. | This prompt requests architecture documents only. No Azure/Supabase/Cloudinary resource was touched. |

## Architecture Conflict Resolution

| Topic | Older proposal(s) | Current resolution |
|---|---|---|
| Backend hosting | Vercel monolith (`docs/architecture/README.md`); Vercel + Cloudflare Worker (`ARCHITECTURE.md`); Cloudflare Pages + Azure (`docs/FRONTEND_AZURE_INTEGRATION.md`); BN v2 Vercel + Worker/R2. | Azure App Service Basic B1 for `/backend`, per latest owner decision. No separate repository or Worker backend. |
| Frontend hosting | Vercel/Pages/Workers claims vary; repository has Cloudflare OpenNext/Wrangler config (`wrangler.jsonc`, `open-next.config.ts`) but no verified production host. | Preserve the host/configuration that is actually active. Do not migrate the frontend to Azure or assume Vercel/Cloudflare Pages. A full-stack Next deployment is required for the chosen BFF; validate the actual host before implementation. |
| API boundary | Older docs variously propose Next server actions/API routes or direct Azure API. | Recommended: same-origin Next route-handler BFF as a narrow transport/auth-cookie boundary forwarding to Azure. No business logic or database access in React/BFF. Direct browser-to-Azure rejected as default due to cross-origin token/CORS complexity. |
| Authentication | Older contracts leave Azure API base/token/issuer unresolved. | Supabase Auth remains identity authority. Backend verifies the Supabase access JWT and authorizes each operation. BFF may forward a verified/session-derived token but backend does not trust BFF identity assertions. Do not use Azure Easy Auth as a replacement identity provider. |
| Database ownership | Old references include Supabase, D1 and other deployment-associated stores. | Supabase PostgreSQL is the sole business system of record. Azure App Service hosts stateless API/worker processes; it does not imply Azure SQL/Postgres or MongoDB. |
| Storage | Historical Supabase private storage, proposed R2 and unverified Blob options. | Supabase private Storage is the initial private-file role; Cloudinary only eligible image/media delivery. No default Azure Blob/R2/MongoDB. |
| Background processing | Cloudflare Worker/queue patterns, platform-agnostic job sketches, no implementation. | A Postgres job ledger and bounded worker framework exist, but no handlers or storage processing-queue consumer are registered. No asynchronous feature may be represented as operational until its handler and recovery tests exist. |
| Deployment | Competing Vercel/Workers/Pages + Azure proposals. | Keep independent frontend deployment untouched; Azure App Service B1 remains the target. No app identity, endpoint, deployment workflow, or live authorization has been verified. SQL migrations stay under `supabase/migrations/`. |

## Product Areas Preserved

Phase 01 inventoried public/auth, Overview, Discover, Digest, Research, Documents, Listen, Verify, Library/Notes, Assistant, Alerts, Translate, Developer, Settings, workspace/projects, source/article/topic search, billing and ads. All remain in scope. Dependency order may stage delivery: identity/security/data foundation; source/evidence and knowledge; bounded AI/document/media workflows; alerts/developer/monetization. This is only an engineering dependency recommendation, not an owner-approved launch plan.

No feature is “complete” until actual workflow, persistence, server-side ownership/RLS, provider rights, entitlement/cost policy, failure/retry behavior, UI integration and tests are verified. See `02-feature-and-route-inventory.md` for route-level gaps.

## Implementation Guardrails

- TypeScript backend at `/backend`; no business logic in React or the BFF.
- Keep dependency/release boundaries independent: the existing root frontend `package.json`/lockfile stays as is; proposed backend dependencies and lockfile live under `/backend`, with path-scoped installation/build/deploy. Do not convert the root into an npm-workspaces migration without owner review.
- Versioned OpenAPI contract is generated from server validation schemas and consumed by the frontend; do not treat `docs/MODULES_AND_API.md` proposed routes as final API contracts.
- Route-scoped Supabase client uses validated user identity/RLS for user data. Any privileged worker access must be narrowly scoped and separately tested.
- Private/tenant-specific HTTP responses are `private, no-store`; cache keys/entries must include authorization scope, data version and invalidation and must never share private output across users.
- Provider work has input/output/time/context quotas, request deduplication, bounded retries, usage reservation/ledger and safe response/citation validation. Prompt caching, batch, streaming and model capabilities are enabled only after official verification.
- No new service enters the design without workload, measured benefit, current official/free/commercial terms, quota-exhaustion cost, failure behavior, security model and exit plan.
- All data schema changes use the existing Supabase SQL migration chain only. No Prisma/Drizzle/ORM schema migration system is added in parallel.
- `NODE_ENV`, test credentials and app settings are separate by environment; never put server secrets in `NEXT_PUBLIC_*`, source files, logs or reports.

## Owner Approval Boundary

The locked requirements above are not reopened by older documents. See `15-architecture-risk-register.md` for the precise unresolved decisions that still need owner/platform confirmation before implementation or deployment. Framework and topology selections in this architecture are engineering recommendations for owner review, not a resource-provisioning authorization.
