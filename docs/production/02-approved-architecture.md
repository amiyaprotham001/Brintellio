# Approved Architecture

**Authority:** Owner approval on 2026-12-23 selects Cloudflare Workers with the existing OpenNext adapter for the full-stack Next.js frontend, plus a separate Azure Linux VM for the Hono backend. This supersedes the earlier Pages static-export target. Selection does not authorize production deployment, spend, DNS changes, or secret changes. The canonical release contract is `07-deployment-authority-and-release-contract.md`.

## Decisions

| Boundary | Approved target | Implementation constraint |
|---|---|---|
| Frontend | Cloudflare Worker running Next.js through `@opennextjs/cloudflare` | Preserve App Router SSR, React Server Components, middleware, Server Actions, Route Handlers, and static assets in one Worker runtime. `wrangler.jsonc` is the active configuration. |
| Backend | Azure Linux VM | Keep Hono/Node 24.x in `/backend`, supervised by systemd behind Nginx/TLS. SKU, region, capacity, budget, network, and resource deployment remain approval gates. |
| Identity | Supabase Auth | Keep the current cookie-backed `@supabase/ssr` lifecycle on the Next.js server runtime. The backend independently verifies Supabase JWTs and authorizes every operation. |
| Relational data | Supabase PostgreSQL | Sole canonical relational/business database. RLS enforces user/workspace isolation. No second canonical database. |
| Private objects | Supabase Storage where appropriate | Private-by-default. Azure Blob is not default; Cloudinary is optional only for appropriate media if cost/privacy/access terms are suitable. |
| Billing/ads | Polar; Monetag for eligible Free users only | Paid users must never see ads. Payment/ad credentials and live configuration remain owner-gated. |
| AI | Platform-managed keys by default; optional Pro BYOK | Free users cannot register personal keys. Paid entitlement is server-derived. Provider/model terms, pricing, limits and credentials must be verified before activation. |
| Additional infrastructure | None by default | MongoDB is not mandatory. Do not introduce Redis, a second database, queues or paid services without measured need and approval. |

## Runtime Evidence

Cloudflare Pages' documented Next.js path is static export and cannot run this application's request-time Next.js behavior. Pages Functions are independent handlers, not a Next.js App Router runtime. Cloudflare documents OpenNext on Workers as the maintenance path for existing OpenNext applications that cannot yet move to vinext because of compatibility gaps; the adapter supports the features this application uses.

The OpenNext build and local Workers preview were run on 2026-12-23. The build emitted the dynamic Next.js route inventory and bundled middleware. In preview, `/` and `/login` returned `200`, unauthenticated `/app` returned the expected middleware redirect (`307` to `/login?next=%2Fapp`), and an unconfigured authenticated workspace API returned its safe `503` response. The auth Server Action test suite passed 17 tests. This proves a local Worker build/runtime path, not production deployment or live Supabase/backend integration. See `08-cloudflare-pages-deployment.md` for detailed evidence and limits.

## Runtime Boundaries

- The Cloudflare Worker serves the Next.js application, including SSR, auth middleware/actions, API routes, and static assets. Same-origin Next API routes remain the browser's application boundary.
- Azure VM hosts the separately versioned stateless Hono API and explicitly registered worker processes; Supabase remains canonical storage and identity. Do not expose the Node port publicly.
- The Next.js BFF forwards only approved requests to a fixed backend origin and verified user token. The backend independently authenticates and authorizes each operation.
- Migrations are reviewed SQL files in `supabase/migrations/`; no production migration is run as part of local remediation.
- Production credentials, provider registrations, plans/prices, DNS, payment products and resource identities are owner-controlled inputs, not inferred defaults.

## Superseded And Unresolved Items

- Superseded: Cloudflare Pages static export + Pages Functions as the frontend runtime; Azure App Service B1 as backend host; Vercel hosting; `workers.dev` as canonical auth/link origin.
- Runtime acceptance gates: run supported Node 24/Linux checks, verify actual Supabase auth and API flows, exercise Worker preview/rollback, and confirm custom-domain/Auth redirect settings before production release.
- Owner-controlled: real Azure VM sizing/region/network, backend FQDN/CORS, secrets custody, SLO/RPO/RTO, budget, approved provider/model/source terms, plan matrix, payment/ad configuration and legal data-retention policy.
