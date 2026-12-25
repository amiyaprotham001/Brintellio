# Deployment Topology

> **Superseded (2026-12-23):** This document records the former App Service B1 + preserved-host topology. The current target is Cloudflare Workers + OpenNext and Azure Linux VM. Use `docs/production/07-deployment-authority-and-release-contract.md`; this document is retained as historical rationale only.

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
The deployment design is complete; no resource exists or was provisioned in this phase.

## Target Topology

```mermaid
flowchart TB
    Dev[Owner / VS Code workspace]
    Repo[Single Brintellio Git repository]
    Front[src/ and root Next.js frontend]
    Back[/backend Hono TypeScript app/]
    Migrations[supabase/migrations<br/>single SQL migration system]
    FEHost[Existing frontend host/config<br/>do not change; active deployment unverified]
    B1[Azure App Service Basic B1<br/>Node LTS, Linux target]
    SB[(Supabase PostgreSQL<br/>canonical DB + RLS + queue/job ledger)]
    SA[Supabase Auth]
    SS[Supabase Storage<br/>private objects]
    CD[Cloudinary<br/>optional appropriate media only]

    Dev --> Repo
    Repo --> Front
    Repo --> Back
    Repo --> Migrations
    Front --> FEHost
    Back --> B1
    FEHost -->|same-origin BFF HTTPS forward| B1
    FEHost --> SA
    B1 -->|JWT verify / user-scoped access| SA
    B1 -->|TLS, user JWT/RLS| SB
    B1 -->|short-lived authorized grants| SS
    Front -.->|direct object transfer under scoped grant| SS
    B1 -.->|approved public image/media adapter only| CD
    Migrations -->|reviewed, authorized release operation| SB
```

Cloudinary is dotted and optional; Azure Blob, MongoDB, Redis, Search products, App Gateway, API Management and separate queue/worker services are not in the initial topology.

## Repository and VS Code Boundary

- Keep the existing Next.js app and all current frontend paths at root. Do not convert the repository into a new root workspace layout or move files.
- Add backend project files only below `/backend`. Both are opened via the same Brintellio workspace/repository root.
- Keep the frontend root manifest/lockfile untouched; the proposed backend uses its own `package.json` and lockfile under `/backend` with path-scoped `npm ci`/build output. Do not introduce root npm workspaces or intermix backend dependencies into the frontend deploy artifact in this architecture phase.
- Keep canonical SQL migrations at `supabase/migrations/`. Backend startup and deployment must never run schema migrations implicitly.
- Use independent build/test/deploy commands and path-scoped artifacts for frontend and backend. Do not let backend deploy steps overwrite `.next`, `wrangler.jsonc`, `open-next.config.ts` or frontend host configuration.
- A shared API contract may be generated from `/backend` OpenAPI output for client types. Share schemas/contracts only; do not share server business/data-access modules into client bundles.

## Network and Request Flow

1. Browser authenticates using existing Supabase Auth/SSR session.
2. Browser calls same-origin `/api/backend/v1/...`; Next BFF checks exact origin on unsafe methods, rejects unknown method/path/headers, applies bounded body size/deadline, obtains/forwards the appropriate Supabase access JWT, strips identity assertions and sends only to the fixed backend origin.
3. Azure App Service accepts HTTPS, independently validates Supabase JWT and actor/resource/plan authorization, enforces rate/cost budgets and produces sanitized response/request ID.
4. Backend uses Supabase PostgreSQL as canonical data. A normal user operation carries the verified actor JWT so RLS policies run. A background worker can only use separately restricted/audited queue operations; it must not reuse a blanket service key in ordinary route code.
5. Private browser uploads/downloads use Supabase Storage after server-side ownership authorization and a short-lived object-scoped grant. Content does not pass through a React component/server proxy unless a measured product need requires it.
6. External research/model/payment/ad adapters remain disabled until official API, terms, data rights, rates, webhook authenticity and privacy rules are approved. Secrets exist server-side only.

The selected boundary avoids browser-to-Azure CORS. It does not make the BFF an identity authority: direct callers to Azure must receive the same JWT verification, authorization and rate limits. The exact Supabase session encoding, cookie attributes and token-refresh sequence remain a release test, not an assumption.

## App Service B1 Constraints and Deployment Duties

The current Microsoft Linux App Service pricing page lists Basic B1 at **1 vCPU, 1.75 GB RAM and 10 GB storage**. Microsoft's plan documentation says Basic is dedicated compute, applications in a plan share that plan's instances/resources, and dedicated plan cost is per VM instance. The Basic description is intended for lower-traffic workloads without advanced autoscale/traffic-management features. Region, subscription offer, tax/currency, current B1 availability and effective price are not evaluated. No price quote is claimed.

The App Service deployment-slots guide states deployment slots require Standard, Premium or Isolated; B1 cannot use a staging slot. Thus the initial B1 release cannot claim slot-based warmup/swap/zero-downtime rollback. Before production, the owner must accept a tested in-place deployment/rollback window or explicitly approve a separate staging/compute strategy. Do not scale up or create a second app/plan without approval.

Azure's Node.js App Service guidance requires listening on `process.env.PORT`, permits app settings as runtime environment variables and instructs operators to discover supported Linux runtimes with `az webapp list-runtimes --os linux`. Proposed runtime target is Node 24 LTS, which is within the current frontend package engine range; the actual Linux runtime listing must be confirmed for the target region before implementation/deploy. Build and test the exact runtime, production dependencies, startup command, health paths and shutdown.

| Responsibility | Owner / boundary |
|---|---|
| Frontend deployment | Keep current root app's active host, DNS, build/deploy workflow and env settings unchanged. Current checked-in `wrangler.jsonc`/OpenNext indicates a Cloudflare Worker target, but production deployment is not verified. Owner/platform evidence is needed to name the active host. |
| Backend build and release | Future backend pipeline builds only `/backend`, tests and packages immutable artifacts, deploys them only to an owner-approved existing Azure B1 app. This audit creates no app, identity, plan, domain, Key Vault or pipeline. |
| API contract | Backend owns `/api/v1` contract and OpenAPI. Frontend BFF maps a fixed path prefix to a fixed origin; no dynamic proxy URL or user-directed SSRF route. Frontend consumes generated types without taking over domain rules. |
| Authentication | Supabase Auth issues user credentials; BFF transports; backend validates and authorizes independently; Postgres RLS enforces data scope. Azure Easy Auth is not configured as a competing identity authority. |
| Database change | Owner-approved/reviewed SQL in one `supabase/migrations/` chain. Application deploy and schema change are separately gated; rollback compatibility must be reviewed. |
| Secret delivery | Local secrets stay ignored and never enter Git. Azure app settings are encrypted at rest; consider Key Vault references only if required and approved, accounting for an extra service/resource. Never use `NEXT_PUBLIC_*` for server credentials. |
| Operations | Health/readiness, privacy-safe structured logs, request correlation, token/key/document redaction, cost/rate caps and alerts must be designed before production. Do not enable verbose secret-bearing diagnostics. |

## Environments and Release Flow

- **Local:** frontend root and `/backend` start independently in the same checkout; use non-production Supabase and provider stubs/test credentials only. No test may contact a production provider or create user-facing success without persistence.
- **CI:** run backend typecheck, lint, unit/API contract tests, security checks and build on chosen Node LTS; run frontend checks separately. E2E requires a supported browser Node runtime (Phase 01 E2E was blocked on Node 26). Test routes against an isolated, owner-approved database before reporting integration passed.
- **Pre-production:** needs owner-approved non-production Supabase project, Azure test target and provider test/sandbox contracts. B1 slot is unavailable; a separate staging app/plan or controlled deployment process is a pending owner decision.
- **Production:** requires explicit deployment approval, region/price review, secrets/identity setup, authenticated RLS tests, backups/retention and failure rollback runbook. This is not authorized by an architecture-only prompt.

## Official References (checked 2026-12-15)

- [App Service plan compute and billing](https://learn.microsoft.com/en-us/azure/app-service/overview-hosting-plans)
- [App Service Linux pricing and B1 listed resources](https://azure.microsoft.com/en-us/pricing/details/app-service/linux/)
- [Node.js App Service runtime discovery and `PORT`](https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs)
- [App settings and secret guidance](https://learn.microsoft.com/en-us/azure/app-service/configure-common)
- [Deployment slots tier prerequisites](https://learn.microsoft.com/en-us/azure/app-service/deploy-staging-slots)
- [Supabase JWT verification](https://supabase.com/docs/guides/auth/jwts)
