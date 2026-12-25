# Deployment Authority And Release Contract

**Authority:** Owner approval on 2026-12-23 selects Cloudflare Workers + OpenNext for the full-stack Next.js frontend and Azure Linux VM for the Hono backend. This supersedes the earlier Pages static-export target and older Vercel/App Service B1 proposals. Selection does not authorize production deployment, spend, DNS changes, or secret changes.

## Authoritative Topology

```mermaid
flowchart LR
  Browser --> Worker[Cloudflare Worker: OpenNext Next.js app]
  Worker -->|same-origin authenticated API/BFF| VM[Azure Linux VM: Hono API]
  Worker --> Auth[Supabase Auth]
  Worker --> DB[(Supabase PostgreSQL + RLS)]
  Worker --> Storage[Supabase Storage]
  VM --> Auth
  VM --> DB
  VM --> Storage
```

| Boundary | Authoritative target | Runtime contract |
|---|---|---|
| Frontend | Cloudflare Workers + `@opennextjs/cloudflare` | `.open-next/worker.js` plus `.open-next/assets`, configured by `wrangler.jsonc`. Runs the Next.js request runtime: App Router SSR/RSC, middleware, Server Actions, Route Handlers, and static assets. Pages static export is not an equivalent runtime. |
| Backend | Azure Linux VM | Node 24.x Hono API under `/backend`, supervised by systemd and bound to loopback behind Nginx/TLS. The frontend uses a fixed server-side backend origin; the backend independently verifies the Supabase JWT and authorizes every operation. VM SKU, region, networking, cost, and capacity remain approval gates. |
| Identity/data | Supabase Auth, PostgreSQL, Storage | Auth is the identity authority, PostgreSQL is the business system of record, and Storage holds private objects. No new canonical database or default Azure Blob/R2 is implied. |

The Next.js server uses request-scoped Supabase SSR clients and cookie handling. Server actions and API routes must validate input, derive actor identity from verified Supabase claims, prevent shared caching of session-bearing responses, and never expose service-role credentials. The Azure VM must verify the user token independently; it must not trust a user ID or role asserted by the frontend Worker. Exact cookie/JWT settings, allowed origins, hostnames, and secret delivery must be tested in isolated staging before production.

## Runtime Proof And Compatibility

Cloudflare's Pages Next.js guide documents static export only. Static export cannot preserve this repository's middleware, server actions, cookie-backed auth, request-time Route Handlers, private SSR, and user-created dynamic IDs. Pages Functions do not provide a Next.js server runtime. The owner therefore approved Workers + OpenNext to retain current behavior rather than perform a broad application rewrite.

On 2026-12-23, the OpenNext build completed and emitted the Next dynamic routes and middleware bundle. Local Worker preview returned `200` for `/` and `/login`, redirected unauthenticated `/app` with `307`, and returned the workspace route's safe `503` because the isolated preview has no configured workspace service. The auth Server Action test suite passed 17 tests. `wrangler deploy --dry-run` also passed and validated the bundle/bindings without deploying. This is real local runtime evidence, not production deployment or live Supabase/Azure integration. The build ran on Windows Node 26.15.0, outside the declared supported engine range; release acceptance requires Node 24.x on Linux.

## Independent Build Contracts

Frontend and backend are separate release units. Neither pipeline may overwrite, bundle, or deploy the other's artifacts.

| Release unit | Build/test contract | Artifact and destination |
|---|---|---|
| Cloudflare Worker frontend | Root lockfile; supported Node 24.x; `npm ci`, root typecheck/lint/tests, `npm run build`, then `npm run preview:cloudflare` in Linux/Workers runtime. Exercise SSR, middleware redirects, Server Actions, callback, dynamic Route Handlers, session cache headers, and BFF behavior against isolated services. | OpenNext Worker bundle and assets under `.open-next/`, with commit SHA, lockfile digest, Node version, test/build evidence and checksum. Deploy through the approved Cloudflare Worker environment using `npm run deploy:cloudflare`; production approval remains separate. |
| Azure VM backend | In `/backend`, pinned supported Node 24.x; `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, and `npm run build`; run Linux config validation and production-start/health checks. | Immutable backend-only archive and operations bundle produced by `.github/workflows/backend-linux.yml`, each checksum-verified and attested. `.github/workflows/deploy-backend-staging.yml` is a separate manual staging workflow; it is not configured or executed. |

Never run database migrations automatically from either build, artifact install, app startup, or rollback. Review and apply schema changes separately using the authorized migration-owner workflow and a compatible expand/contract plan.

## Independent Deploy And Rollback Contracts

1. Release the backend first when an API change is needed. Deploy a backward-compatible immutable artifact to a new VM release directory using `backend/deploy/deploy-release.sh`; verify checksum, service startup, TLS, health, authenticated API behavior, Supabase authorization/RLS, and logs before directing frontend traffic to the new behavior.
2. Release the frontend independently. Build and preview the OpenNext Worker artifact, then deploy that exact reviewed source/artifact through the approved Cloudflare Worker environment. Do not deploy the Azure backend as part of a frontend release.
3. Record separate frontend and backend commit/artifact IDs, checksums, deployment times, smoke results, migration IDs, and approvers. A frontend release does not implicitly release the backend or change Supabase schema.
4. Frontend rollback restores the last known-good Worker deployment/version and its matching runtime configuration. Verify SSR, middleware/auth redirect, API behavior, and cache policy after rollback.
5. Backend rollback uses `backend/deploy/rollback-release.sh` or the VM release script's recorded prior ID, then verifies service health and the old API contract. Preserve the prior immutable artifact and runtime configuration.
6. A production deployment requires separate release approval and verified rollback. Local preview/build results are not deployment authorization.
7. Code rollback does not roll back database changes or external provider side effects. Prefer forward fixes for schema changes; any data restore, DNS cutover, or external payment reconciliation requires its own owner approval.

No deployment was performed by this validation. Read-only Azure inventory on 2026-12-24 found a running but untagged Ubuntu 22.04 VM in the active subscription, with a static public IP but no DNS label; its NSG allows inbound SSH and TCP 2202 from any source. The VM is not identified as staging and fails the new workflow's staging tags, identity and DNS/NSG checks, so it was not contacted or changed. The manual workflow requires a real protected GitHub Environment, Azure federated identity, isolated VM, private blob container, staging DNS and matching non-production backend environment. Its `STAGING_APPROVALS_CONFIGURED` variable is an owner assertion, not an API check of Environment protection; verify actual required reviewers in repository settings before setting it. Node 24, Nginx/TLS, Supabase, API traffic, alerts, deployment identity, and rollback remain unverified. Full evidence and gates are in `10-azure-linux-vm-backend-deployment.md`.

## Superseded Records And Config

- `ARCHITECTURE.md` and `docs/architecture/README.md`: historical Vercel/Worker proposals; current runtime authority is this document.
- Pages static-export handoffs and Pages Functions rewrite proposals are superseded because they cannot preserve the current Next.js request runtime.
- `docs/backend/09-approved-requirements.md`, `11-deployment-topology.md`, and related B1 runbooks: historical Azure App Service B1 host decision. Product/data/security constraints remain relevant where compatible; the host choice is superseded.
- `wrangler.jsonc`, `open-next.config.ts`, and `package.json` Cloudflare scripts are active OpenNext Worker build/preview/deploy configuration.

See `02-approved-architecture.md` for the short-form decision, `08-cloudflare-pages-deployment.md` for Pages compatibility and Worker proof, `10-azure-linux-vm-backend-deployment.md` for VM operations, and `13-remediation-and-acceptance-report.md` for current release acceptance.
