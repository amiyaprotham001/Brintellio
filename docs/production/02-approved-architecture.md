# Production Hosting Direction

**Authority:** The owner's latest direction (2026-12-25), recorded in `14-cloud-only-hosting-direction.md`, requests Cloudflare Pages for the frontend and an Azure Linux VM for the Hono backend, with no main-PC production runtime. This supersedes the earlier Workers frontend preference. The current app is not Pages-compatible because it requires a Next.js server runtime; Pages migration is a release blocker, not an excuse to publish a lossy static export. This direction does not authorize deployment, spend, DNS changes, or secret changes. The release contract is `07-deployment-authority-and-release-contract.md`.

## Decisions

| Boundary | Latest requested target | Implementation constraint |
|---|---|---|
| Frontend | Cloudflare Pages | This is the requested target, not the current implementation. A migration must preserve App Router behavior, private/authenticated data boundaries, and required API/action flows; no lossy export is acceptable. |
| Backend | Azure Linux VM | Keep Hono/Node 24.x in `/backend`, supervised by systemd behind Nginx/TLS. SKU, region, capacity, budget, network, and resource deployment remain approval gates. |
| Identity | Supabase Auth | Keep the current cookie-backed `@supabase/ssr` lifecycle on the Next.js server runtime. The backend independently verifies Supabase JWTs and authorizes every operation. |
| Relational data | Supabase PostgreSQL | Sole canonical relational/business database. RLS enforces user/workspace isolation. No second canonical database. |
| Private objects | Supabase Storage where appropriate | Private-by-default. Azure Blob is not default; Cloudinary is optional only for appropriate media if cost/privacy/access terms are suitable. |
| Billing/ads | Polar; Monetag for eligible Free users only | Paid users must never see ads. Payment/ad credentials and live configuration remain owner-gated. |
| AI | Platform-managed keys by default; optional Pro BYOK | Free users cannot register personal keys. Paid entitlement is server-derived. Provider/model terms, pricing, limits and credentials must be verified before activation. |
| Additional infrastructure | None by default | MongoDB is not mandatory. Do not introduce Redis, a second database, queues or paid services without measured need and approval. |

## Runtime Evidence

Cloudflare's current Pages Next.js path is static export and cannot run this application's request-time Next.js behavior. Pages Functions are independent handlers, not a Next.js App Router runtime. The repository currently builds an OpenNext Worker, but that is implementation evidence only and does not satisfy the owner's latest Pages target. See the compatibility report and owner direction for the required migration gate.

The OpenNext build and local Workers preview were run on 2026-12-23. The build emitted the dynamic Next.js route inventory and bundled middleware. In preview, `/` and `/login` returned `200`, unauthenticated `/app` returned the expected middleware redirect (`307` to `/login?next=%2Fapp`), and an unconfigured authenticated workspace API returned its safe `503` response. The auth Server Action test suite passed 17 tests. This proves a local Worker build/runtime path, not production deployment or live Supabase/backend integration. See `08-cloudflare-pages-deployment.md` for detailed evidence and limits.

## Runtime Boundaries

- The requested Pages frontend must preserve a same-origin application/API boundary and all required auth/session/private-data behavior. No Pages-compatible implementation has yet been verified.
- Azure VM hosts the separately versioned stateless Hono API and explicitly registered worker processes; Supabase remains canonical storage and identity. Do not expose the Node port publicly.
- The Next.js BFF forwards only approved requests to a fixed backend origin and verified user token. The backend independently authenticates and authorizes each operation.
- Migrations are reviewed SQL files in `supabase/migrations/`; no production migration is run as part of local remediation.
- Production credentials, provider registrations, plans/prices, DNS, payment products and resource identities are owner-controlled inputs, not inferred defaults.

## Superseded And Unresolved Items

- Superseded implementation preference: Cloudflare Workers + OpenNext as the frontend target. Workers remain the current code configuration, not the latest requested production target. Azure App Service B1 and Vercel remain superseded.
- Runtime acceptance gates: first verify a Pages-compatible architecture that preserves current behavior, then run supported Node 24/Linux checks, real Supabase auth/API flows, Cloudflare preview/rollback, and custom-domain/Auth redirect checks before release.
- Owner-controlled: real Azure VM sizing/region/network, backend FQDN/CORS, secrets custody, SLO/RPO/RTO, budget, approved provider/model/source terms, plan matrix, payment/ad configuration and legal data-retention policy.
