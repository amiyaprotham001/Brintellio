# Deployment Authority And Release Contract

**Authority:** The latest owner direction (2026-12-25), recorded in `14-cloud-only-hosting-direction.md`, requests Cloudflare Pages for the frontend and a cloud Azure Linux VM for the Hono backend; the main development PC is not a production runtime. This supersedes the earlier Workers frontend preference. The existing Next.js app is not compatible with Pages static export, so a feature-preserving Pages migration is a hard release gate. This direction does not authorize deployment, spend, DNS changes, or secret changes.

## Authoritative Topology

```mermaid
flowchart LR
  Browser --> Pages[Cloudflare Pages: target, migration blocked]
  Pages -->|same-origin authenticated API/BFF| VM[Azure Linux VM: Hono API]
  Pages --> Auth[Supabase Auth]
  Pages --> DB[(Supabase PostgreSQL + RLS)]
  Pages --> Storage[Supabase Storage]
  VM --> Auth
  VM --> DB
  VM --> Storage
```

| Boundary | Authoritative target | Runtime contract |
|---|---|---|
| Frontend | Cloudflare Pages (latest requested target; not yet implemented) | The current static-export option cannot preserve the app's SSR/RSC, middleware, Server Actions, cookie-backed auth, or dynamic Route Handlers. A Pages-compatible replacement must preserve these product/security flows and pass cloud staging before release. The current OpenNext Worker is not the requested deployment target. |
| Backend | Azure Linux VM | Node 24.x Hono API under `/backend`, supervised by systemd and bound to loopback behind Nginx/TLS. The frontend uses a fixed server-side backend origin; the backend independently verifies the Supabase JWT and authorizes every operation. VM SKU, region, networking, cost, and capacity remain approval gates. |
| Identity/data | Supabase Auth, PostgreSQL, Storage | Auth is the identity authority, PostgreSQL is the business system of record, and Storage holds private objects. No new canonical database or default Azure Blob/R2 is implied. |

The current Next.js implementation uses request-scoped Supabase SSR clients and cookie handling. Any Pages-compatible migration must preserve the same security contract: validate actions/routes, derive actor identity from verified Supabase claims, prevent shared caching of session-bearing responses, and never expose service-role credentials. The Azure VM must independently verify user tokens and must not trust a user ID or role asserted by the frontend. Exact cookie/JWT settings, allowed origins, hostnames, and secret delivery must be tested in isolated staging before production.

## Runtime Proof And Compatibility

Cloudflare's Pages Next.js guide documents static export only. Static export cannot preserve this repository's middleware, server actions, cookie-backed auth, request-time Route Handlers, private SSR, and user-created dynamic IDs. Pages Functions do not provide a Next.js server runtime. The existing OpenNext Worker retains the current behavior but is not the owner's latest requested target. A feature-preserving Pages architecture and migration are required; do not silently deploy the Worker or ship static output that drops these behaviors.

Historical implementation evidence: on 2026-12-23, the OpenNext build emitted dynamic routes and middleware; local Worker preview returned `200` for `/` and `/login`, redirected unauthenticated `/app` with `307`, and returned a safe `503` for an unconfigured workspace route. A Worker dry run validated bundle/bindings without deploying. This does not verify Pages compatibility, production deployment, or live Supabase/Azure integration. The build ran on Windows Node 26.15.0, outside the declared supported engine range; release acceptance requires Node 24.x on Linux.

## Independent Build Contracts

Frontend and backend are separate release units. Neither pipeline may overwrite, bundle, or deploy the other's artifacts.

| Release unit | Build/test contract | Artifact and destination |
|---|---|---|
| Cloudflare Pages frontend | First complete a Pages-compatible architecture migration. Then use supported Node 24.x Linux CI for `npm ci`, typecheck/lint/tests, production build, and an isolated Pages preview. Exercise every preserved auth/session/API/private-data behavior against isolated services. | Produce an immutable Pages-compatible artifact and deploy it through a protected Cloudflare Pages preview/release path only after feature parity and rollback are verified. The current OpenNext Worker artifact is not a Pages release artifact. |
| Azure VM backend | In `/backend`, pinned supported Node 24.x; `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, and `npm run build`; run Linux config validation and production-start/health checks. | Immutable backend-only archive and operations bundle produced by `.github/workflows/backend-linux.yml`, each checksum-verified and attested. `.github/workflows/deploy-backend-staging.yml` is a separate manual staging workflow; it is not configured or executed. |

Never run database migrations automatically from either build, artifact install, app startup, or rollback. Review and apply schema changes separately using the authorized migration-owner workflow and a compatible expand/contract plan.

## Independent Deploy And Rollback Contracts

1. Release the backend first when an API change is needed. Deploy a backward-compatible immutable artifact to a new VM release directory using `backend/deploy/deploy-release.sh`; verify checksum, service startup, TLS, health, authenticated API behavior, Supabase authorization/RLS, and logs before directing frontend traffic to the new behavior.
2. Release the frontend independently only after the Pages-compatible migration is complete. Build and preview the exact Pages artifact in isolated cloud staging, then deploy that reviewed artifact through a protected Cloudflare Pages environment. The current OpenNext Worker artifact is not a Pages release artifact. Do not deploy the Azure backend as part of a frontend release.
3. Record separate frontend and backend commit/artifact IDs, checksums, deployment times, smoke results, migration IDs, and approvers. A frontend release does not implicitly release the backend or change Supabase schema.
4. Frontend rollback restores the last known-good Pages deployment/version and its matching runtime configuration. Verify auth/session behavior, private API behavior, and cache policy after rollback.
5. Backend rollback uses `backend/deploy/rollback-release.sh` or the VM release script's recorded prior ID, then verifies service health and the old API contract. Preserve the prior immutable artifact and runtime configuration.
6. A production deployment requires separate release approval and verified rollback. Local preview/build results are not deployment authorization.
7. Code rollback does not roll back database changes or external provider side effects. Prefer forward fixes for schema changes; any data restore, DNS cutover, or external payment reconciliation requires its own owner approval.

No deployment was performed by this validation. Read-only Azure inventory on 2026-12-24 found a running but untagged Ubuntu 22.04 VM in the active subscription, with a static public IP but no DNS label; its NSG allows inbound SSH and TCP 2202 from any source. The VM is not identified as staging and fails the new workflow's staging tags, identity and DNS/NSG checks, so it was not contacted or changed. The manual workflow requires a real protected GitHub Environment, Azure federated identity, isolated VM, private blob container, staging DNS and matching non-production backend environment. Its `STAGING_APPROVALS_CONFIGURED` variable is an owner assertion, not an API check of Environment protection; verify actual required reviewers in repository settings before setting it. Node 24, Nginx/TLS, Supabase, API traffic, alerts, deployment identity, and rollback remain unverified. Full evidence and gates are in `10-azure-linux-vm-backend-deployment.md`.

## Superseded Records And Config

- `ARCHITECTURE.md` and `docs/architecture/README.md`: historical Vercel/Worker proposals; current runtime authority is this document.
- The previous Workers + OpenNext frontend preference is superseded by the latest Pages target; the compatibility/migration gate remains open.
- `docs/backend/09-approved-requirements.md`, `11-deployment-topology.md`, and related B1 runbooks: historical Azure App Service B1 host decision. Product/data/security constraints remain relevant where compatible; the host choice is superseded.
- `wrangler.jsonc`, `open-next.config.ts`, and `package.json` Cloudflare scripts describe the current OpenNext Worker implementation only; they do not configure Cloudflare Pages.

See `02-approved-architecture.md` for the short-form decision, `08-cloudflare-pages-deployment.md` for Pages compatibility and Worker proof, `10-azure-linux-vm-backend-deployment.md` for VM operations, and `13-remediation-and-acceptance-report.md` for current release acceptance.
