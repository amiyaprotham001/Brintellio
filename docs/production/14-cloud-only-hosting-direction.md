# Cloud-Only Production Hosting Direction

**Recorded:** 2026-12-25, from the owner's latest instruction. This note supersedes earlier frontend-host preference records where they conflict. It does not itself authorize a deployment, DNS change, spend, secret change, or destructive infrastructure operation.

## Required Direction

- Frontend target requested: Cloudflare Pages.
- Backend target requested: an Azure Linux VM running the backend in the cloud.
- Production traffic and runtime must stay in cloud infrastructure. The main development PC is not a server or production dependency. Use cloud CI for supported Linux builds/tests and cloud runtimes for application execution.
- Keep all API keys and credentials in the appropriate cloud-side secret store; never put them in chat, source control, browser variables, or build artifacts.
- Production readiness means real staging verification and operational safeguards, not only a successful local build.

## Compatibility Blocker

The existing application is not a static Next.js site. It relies on request-time SSR/RSC, middleware, cookie-backed Supabase authentication, Server Actions, private per-user pages, and dynamic API Route Handlers. The repository's compatibility assessment in `08-cloudflare-pages-deployment.md` records that Cloudflare Pages static export cannot execute these server behaviors and Pages Functions are not a drop-in Next.js runtime.

The checked-in implementation currently uses `@opennextjs/cloudflare` and `wrangler.jsonc` for Cloudflare Workers. That is historical/current implementation evidence, not the requested Pages deployment. Do not deploy it as static Pages output, claim it is Pages-compatible, or silently substitute Workers for Pages. A Pages-compatible migration must preserve and verify authentication, authorization, private SSR/data boundaries, callbacks/actions, and dynamic APIs; if preserving them requires a product/auth behavior change, pause for explicit owner approval.

## Azure VM Gate

The previously inventoried Azure VM was untagged and not proven to be staging or production. Its NSG allowed SSH and TCP 2202 globally, and DNS/TLS, guest runtime, service state, secrets, backups, monitoring, authenticated API traffic, and rollback were not verified. Do not deploy to or modify that VM until its role and ownership are confirmed and the exposure and recovery controls are reviewed. A successful Azure CLI login on a development machine does not establish that the VM itself is safe or that production deployment is authorized.

The prepared Azure workflow is a protected **staging** workflow, not a production workflow; do not bypass its guards or point it at an unclassified VM. Use the staging workflow and a dedicated isolated environment first.

## Release Gates

- Decide and implement a Pages-compatible full-stack architecture without dropping existing server/auth behavior; run it in a supported cloud/CI environment.
- Run Node 24 Linux lint, typecheck, unit, integration, production build, and browser E2E checks from CI. Local Windows/Node 26 results are not release acceptance.
- Configure distinct, owner-approved Cloudflare preview/production bindings and backend origins; validate Supabase Auth callbacks, CORS, session refresh, private API behavior, and Worker/Pages-to-backend traffic in staging.
- Verify the Azure target, least-privilege network rules, TLS, systemd service, immutable artifact provenance, secret delivery, health/monitoring, backup/restore, and rollback.
- Review and apply database migrations separately through the authorized owner/migration workflow; verify RLS, grants, storage policies, and restore before relying on hosted features.
- Keep AI unavailable until its credential is placed directly in the cloud backend secret store and model/routing capabilities, limits, pricing/accounting, provider data terms, and privacy behavior are verified.
- Do not cut over production until the above gates pass with recorded artifact IDs, smoke results, migration IDs, rollback evidence, and owner release approval.

## Current Check

The repository is dirty and contains unrelated uncommitted alert/library work. Cloudflare CLI is not authenticated in the current environment. Azure CLI is authenticated on the development workstation, but this does not verify the requested VM or cloud deployment path. No cloud resource, production secret, hosted migration, DNS record, or deployment was changed while recording this direction.
