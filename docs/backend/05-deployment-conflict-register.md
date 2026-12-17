# Deployment Conflict Register

**Audit date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED for local documents/configuration. Actual hosting/dashboard state is unverified.

## Current Owner Authority

The Version 2.0 charter in the current owner prompt locks the backend target to **Azure App Service Basic B1**, places backend source under `/backend` in this repository, keeps the existing frontend at root, and says not to alter frontend deployment configuration until the audit proves necessity and owner approves. No billable resource may be created or deployed without explicit approval.

This is the authoritative decision over all earlier Vercel, Cloudflare Pages, Cloudflare Workers, R2 and alternate-backend proposals. It does not imply that a B1 plan or app exists, that its current price/capacity is verified, or that the frontend must move.

## Evidence Register

| Source / configuration | Recorded target | Observed status | Resolution |
|---|---|---|---|
| `docs/architecture/README.md:14-24,75-89` | A single Next.js modular monolith on Vercel; no separate backend. | Historical design blueprint, explicitly partial/proposed; no evidence of deployment. | Superseded on backend topology by the owner's same-repository `/backend` decision. It does not authorize moving frontend. |
| `ARCHITECTURE.md:9,13-19,48-69` | Next root frontend on Vercel; Hono TypeScript Cloudflare Worker; release blocked because auth/deploy contract conflicts with Pages/Azure handoff. | Worker directory/config does not exist; no auth contract. | Superseded. Do not implement Worker or migrate workspace routes. |
| `docs/FRONTEND_AZURE_INTEGRATION.md:5,16,22-32` | Cloudflare Pages frontend and Azure API boundary. | Says no Azure endpoint/base URL/OpenAPI/backend repository; Pages Next static export does not preserve current middleware/server actions/dynamic routes unchanged. | Superseded as hosting target by Azure B1 backend charter. Compatibility analysis still warns that static export would break current functionality; no export/migration is currently configured. |
| `docs/research/Brintellio_Frontend_Prompt_Master_BN_v2.md:9,49-50,260-271,1094-1125` | Vercel frontend, Cloudflare Worker backend, R2 candidate; frontend-only phase forbids backend implementation. | Untracked research prompt, not an active decision. | Superseded by current charter; retain only compatible frontend constraints. |
| Current tracked runtime build/config | `package.json:8-18,47,67`; `open-next.config.ts:1-3`; `wrangler.jsonc:1-18`; `next.config.ts:1-6`. | OpenNext Cloudflare and Wrangler are configured. `deploy:cloudflare` would build/deploy a Cloudflare worker; Wrangler names generated `.open-next/worker.js` and assets; no static `output: export`, Azure settings or App Service backend. This proves configuration intent, not deployed service. | Preserve as existing configuration until frontend hosting is reconciled and owner approves change. This conflicts with assuming that the current frontend is Vercel-hosted; actual production host is not verified. |
| Current owner target | Root frontend unchanged; backend `/backend` on Azure App Service B1. | No `backend/`, Azure App Service manifest, Dockerfile, deployment plan, Azure pipeline or API contract exists in current file map. | Binding future target; no resource was created, changed or billed. |

## Compatibility and Environment Findings

- The frontend uses Next server actions, middleware, authenticated dynamic routes and `/auth/callback` (`src/app/(auth)/actions.ts`, `src/middleware.ts`, `src/app/(product)/app/layout.tsx`, API handlers). A static Pages export cannot simply host it unchanged, as correctly cautioned by `docs/FRONTEND_AZURE_INTEGRATION.md:22`.
- The current deployment scripts explicitly offer Cloudflare build/preview/deploy (`package.json:17-18`), and `wrangler.jsonc` configures a Workers entry. They have not been run in this audit. No tracked Vercel configuration was found in the inspected root map.
- `wrangler.jsonc:8-10` contains an `APP_BASE_URL` default ending in `workers.dev`; this is a public origin value, not secret evidence or proof a deployment exists. Its usage must be reconciled with owner-approved current hosting before a deployment operation; it was not edited.
- `.env.example` documents Supabase public URL/anon key and frontend `APP_BASE_URL` plus upload origins; it has no Azure API endpoint. No Azure base URL, B1 config, backend CORS origin or auth contract is present.
- No GitHub Actions/Azure pipeline/app-service config or deployment-plan directory was found in inspected repository paths. External dashboards, subscriptions and resource groups were not inspected.
- `npm run build` succeeding only proves local Next production compilation under current runtime and environment; it does not prove B1 runtime compatibility, deployment config, hosting domain, auth callback, storage or API wiring.

## Unresolved Deployment Decisions (Need Owner/Platform Evidence)

1. Which existing frontend hosting integration is actually active (or whether none is deployed), given checked-in Workers config, old Vercel proposals and the instruction to keep the current deployment unchanged.
2. Azure App Service B1 runtime contract and deploy mechanism for the future `/backend` app; no billable resource/provisioning is authorized by this charter alone.
3. Azure backend public/private endpoint, environment variable name/delivery, API versioning, frontend call boundary and whether frontend remains same-origin or uses approved cross-origin transport.
4. Supabase Auth JWT/session handoff to Azure: issuer/audience/signature keys, refresh/revocation, cookie/token transport, CORS and CSRF policy.
5. Safe non-production API/DB arrangement and test environment before any real integration.
6. Whether existing Cloudflare Wrangler files remain relevant for frontend development or become obsolete; do not remove or mutate in this audit.

## Prohibited Inference

Do not infer that current Cloudflare configuration authorizes Worker backend or a frontend move; do not infer Azure API exists from the charter; do not create an Azure app/B1 plan, deploy, purchase, provision, alter DNS, or change build/deploy settings without explicit authorization.
