# Deployment Conflict Register

> **Historical snapshot superseded (2026-12-23):** Its App Service B1/current-host authority is no longer current. The owner has selected Cloudflare Workers + OpenNext and Azure Linux VM. See `docs/production/07-deployment-authority-and-release-contract.md`. The audit evidence below explains the former conflict; it must not be used as current release authority.

**Audit date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED for local documents/configuration. Actual hosting/dashboard state is unverified.

## Authority Recorded At Audit Date (Superseded)

At the time of this 2026-12-15 audit, the Version 2.0 charter selected **Azure App Service Basic B1** and preserving the frontend host. That host decision is superseded by the 2026-12-23 selection of Cloudflare Workers + OpenNext and Azure Linux VM.

This paragraph is a historical decision only. Current target selection does not imply that any Worker deployment, VM, endpoint, current price/capacity, or production deployment exists. No billable resource may be created or deployed without separate approval.

## Evidence Register

| Source / configuration | Recorded target | Observed status | Resolution |
|---|---|---|---|
| `docs/architecture/README.md:14-24,75-89` | A single Next.js modular monolith on Vercel; no separate backend. | Historical design blueprint, explicitly partial/proposed; no evidence of deployment. | Vercel target superseded; compatible product/domain requirements remain informative. |
| `ARCHITECTURE.md:9,13-19,48-69` | Next root frontend on Vercel; Hono TypeScript Cloudflare Worker. | Historical topology. The current Next.js frontend runtime is Cloudflare Workers + OpenNext; Hono backend targets Azure VM. | Vercel/old Worker-backend proposal superseded; use current release authority. |
| `docs/FRONTEND_AZURE_INTEGRATION.md:5,16,22-32` | Cloudflare Pages frontend and Azure API boundary. | Its static-export incompatibility evidence remains valid; current target uses OpenNext Worker runtime and Azure VM, with API contract gaps outstanding. | Use the updated doc plus central release contract. Supported-runtime and service integration checks are required before deployment. |
| `docs/research/Brintellio_Frontend_Prompt_Master_BN_v2.md:9,49-50,260-271,1094-1125` | Vercel frontend, Cloudflare Worker backend, R2 candidate; frontend-only phase forbids backend implementation. | Historical, untracked research prompt, not an active deployment decision. | Vercel/Worker/R2 target instructions superseded; retain compatible UX/product requirements only. |
| Current tracked runtime build/config | `package.json`, `open-next.config.ts`, `wrangler.jsonc`, `next.config.ts`. | OpenNext/Wrangler is the active Worker build; local build/preview passed. No Cloudflare production deployment or Azure VM deploy workflow/live host is verified. | Use active OpenNext scripts and `docs/production/07-deployment-authority-and-release-contract.md`; retain production approval gates. |
| Current owner target | Cloudflare Workers + OpenNext frontend; backend `/backend` on Azure Linux VM. | Local Worker build/preview passes; supported runtime and Cloudflare/Azure production releases are not verified. | Binding target architecture; VM SKU/region/cost/resource approval and Worker release gates remain open. |

## Compatibility and Environment Findings

- The frontend uses Next server actions, middleware, authenticated dynamic routes and `/auth/callback` (`src/app/(auth)/actions.ts`, `src/middleware.ts`, `src/app/(product)/app/layout.tsx`, API handlers). A static Pages export cannot simply host it unchanged, as correctly cautioned by `docs/FRONTEND_AZURE_INTEGRATION.md:22`.
- Root scripts expose OpenNext build/preview/deploy commands. The local build/preview was tested; no Cloudflare production deploy was run.
- `wrangler.jsonc` contains active Worker runtime and custom-domain configuration. Local configuration does not establish current hosted DNS/Auth state or approve a production release.
- `.env.example` documents Supabase public URL/anon key and frontend `APP_BASE_URL` plus upload origins; the Worker backend-origin binding and VM endpoint remain unverified.
- The backend Linux workflow packages artifacts but does not deploy to Azure. No Azure VM deployment identity was found. A read-only inventory on 2026-12-24 found a running untagged VM, but did not classify it as staging or inspect the guest; see `docs/production/10-azure-linux-vm-backend-deployment.md`.
- A passing local OpenNext build/preview proves the Worker bundling/runtime path for the exercised routes only; it does not prove supported Node 24 Linux, live auth, VM capacity, production deployment, storage or complete API wiring.

## Unresolved Deployment Decisions (Need Owner/Platform Evidence)

1. Worker production/preview hostnames, Supabase Auth callbacks, bindings/secrets, and whether/when an approved production cutover is scheduled; historical live state has not been rechecked.
2. Azure VM SKU/region/runtime and deploy authorization for `/backend`; no billable resource/provisioning is authorized by target selection alone.
3. Azure backend endpoint, Worker server-side origin binding, API versioning, and the fixed same-origin Next.js BFF contract.
4. Supabase Auth JWT/session handoff to Azure: issuer/audience/signature keys, refresh/revocation, cookie/token transport, CORS and CSRF policy.
5. Safe non-production API/DB arrangement and test environment before any real integration.
6. Supported Node 24/Linux OpenNext build and isolated preview validation, including auth, private routes, BFF and rollback before any production release.

## Prohibited Inference

Do not infer that local OpenNext proof means a Cloudflare production deployment or that a running Azure VM means the API is deployed; do not provision, deploy, purchase, alter DNS, or change production resources without separate explicit authorization.
