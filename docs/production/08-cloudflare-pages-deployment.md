# Cloudflare Pages Compatibility And Workers Runtime Proof

**Status (refreshed 2026-12-24):** Cloudflare Pages static export cannot run the current Next.js application without removing/reimplementing server behavior. Owner approved Cloudflare Workers with the existing OpenNext adapter instead. This retains App Router SSR, React Server Components, middleware, Server Actions, Route Handlers, and static assets. The Azure Linux VM remains a separate backend. This report does not authorize or perform a production deploy.

## Official Documentation Checked

- Cloudflare Pages Next.js guide: <https://developers.cloudflare.com/pages/framework-guides/nextjs/> (checked 2026-12-24). The current Pages guide directs Next.js static-site deployment; this does not provide a request-time Next.js server runtime.
- Cloudflare Next.js on Workers guide: <https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/> (checked 2026-12-24). Cloudflare recommends beta `vinext` for new full-stack Next.js on Workers and identifies OpenNext for existing applications that need compatibility coverage.
- Cloudflare OpenNext guide: <https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/> (checked 2026-12-24). It documents the existing-app path and support for App Router, Route Handlers, React Server Components, SSR, Server Actions, middleware, and streaming. Node.js-runtime middleware remains a boundary; this repository uses standard Next/Supabase SSR middleware with no Node-only imports.
- Cloudflare Workers Request API: <https://developers.cloudflare.com/workers/runtime-apis/request/> (checked 2026-12-24). Fixed-length `ArrayBuffer` request bodies get a runtime-calculated `Content-Length`; manually supplied values are ignored. The BFF sends its bounded upload as such a buffer.
- Pages Functions are independent Workers-runtime handlers. They do not turn static Pages output into a request-time Next.js runtime or restore Next.js SSR, middleware, and Server Actions.

## Repository Evidence

| Required behavior | Source evidence | Pages static export | OpenNext Worker |
|---|---|---|---|
| Protected route session refresh and redirects | `src/middleware.ts`; `src/lib/supabase/middleware.ts`; `src/app/(product)/app/layout.tsx` | Cannot execute request-time middleware or per-user SSR. | Middleware and server rendering run in the Worker runtime. |
| Cookie-backed Supabase server client | `src/lib/supabase/server.ts`; authenticated product layout | No request cookie/header context at static build time. | Request-scoped server client and cookie handling remain on the server. |
| Auth/profile Server Actions | `src/app/(auth)/actions.ts`; `src/components/auth/auth-form.tsx` | Cannot execute server mutations. | OpenNext lists Server Actions as supported; app-specific live Supabase verification remains required. |
| Auth callback | `src/app/(auth)/auth/callback/route.ts` | Cannot exchange callback codes and set session cookies as a static file. | Route Handler runs in the Next.js Worker runtime. |
| Local API Route Handlers | `src/app/api/**/route.ts` | Dynamic HTTP handlers cannot be emitted as static assets. | Route Handlers and same-origin BFF run in the Worker runtime. |
| User-created dynamic IDs/private SSR | `src/app/(product)/app/**/[articleId]`, `[documentId]`, `[topicId]`, and other record-ID pages | Cannot enumerate private IDs safely at build time or render request-time private data. | Dynamic routes render on demand; authorization still depends on verified Supabase identity and app code. |
| Node/server-only dependencies and secrets | `src/app/api/backend/v1/[...path]/proxy.ts`; `src/lib/personal-knowledge/server.ts` | Must not be moved into a static browser bundle. | OpenNext/Workers compatibility and secret bindings must be validated for each dependency/configuration. |

## Active Worker Configuration

- `wrangler.jsonc` points to `.open-next/worker.js`, serves `.open-next/assets`, enables `nodejs_compat`, and configures the `brintellio.me` Worker Custom Domain plus the production deployment label and `APP_BASE_URL_PRODUCTION`. A separate named preview Worker uses the preview deployment label; its callback and backend origins still require owner configuration. Compatibility date is pinned to `2026-12-22`, supported by the repository-locked Wrangler 4.173.1.
- `open-next.config.ts` uses `defineCloudflareConfig()` from `@opennextjs/cloudflare`.
- `package.json` exposes `build:cloudflare`, `preview:cloudflare`, and `deploy:cloudflare`. The deploy script was added but not executed.
- Cloudflare currently recommends vinext for new projects; OpenNext is intentionally retained for this existing Next.js app as a compatibility path. A vinext migration requires a separate compatibility assessment and is not implied by this change.

## Runtime Proof Performed

On 2026-12-24 in this Windows workspace:

1. `npm run build:cloudflare` completed with Next.js 15.5.29 and `@opennextjs/cloudflare` 1.21.0. Output included dynamic `/app/**`, API/auth routes, and `ƒ Middleware`, then generated `.open-next/worker.js` and assets.
2. Local preview with Wrangler 4.173.1 first failed because the config's `2026-12-23` compatibility date exceeded the CLI's newest supported date (`2026-12-22`). The config was conservatively pinned to `2026-12-22` and the Worker rebuilt.
3. Smoke requests then returned `200` for `/` and `/login`; unauthenticated `/app` returned `307`; `/api/backend/v1/documents/capabilities` returned safe `503` because no backend origin is configured in the isolated preview. This verifies route/middleware execution and fail-closed behavior, not authenticated service integration.
4. The full root Vitest suite and backend unit/integration suites passed; see `13-remediation-and-acceptance-report.md` for counts. Live Supabase Server Action invocation was not tested.
5. `npx wrangler deploy --env="" --dry-run` passed with an explicit production target, read the OpenNext assets/bindings, and exited before upload. It did not deploy or modify Cloudflare resources.

The build warned that OpenNext is not fully compatible with Windows and recommends WSL. Node `v26.15.0` also falls outside the root package's declared engine range. Treat this as a local runtime proof only; release acceptance requires supported Node 24.x on Linux/WSL and a configured isolated service environment.

## Not Yet Verified

- Supported Node 24.x Linux build and Workers preview, including all app dependencies and production bindings.
- Real Supabase sign-in, sign-up verification, password recovery, session refresh/revocation, Server Action mutations, private data access, and authenticated API behavior.
- Worker deployment token/account, current custom-domain/DNS/Auth callback state, secrets/bindings, observability, and rollback rehearsal.
- Azure VM endpoint, auth contract, deployment, and end-to-end Worker-to-VM API integration.
- The installed Node 26/Windows host is unsupported by the repository engine range; OpenNext emits its Windows compatibility warning. The local smoke is not a substitute for Node 24/Linux acceptance.

## Decision

Do not configure a Pages static export for this app or claim Pages Functions are a drop-in Next runtime. Keeping Cloudflare Pages would require a separately approved application migration: replace Next Server Actions/middleware/SSR/Route Handlers with explicit Functions and redesign all private pages and dynamic record paths. The selected Workers + OpenNext runtime preserves the current Next server behavior; it still requires supported-runtime and isolated integration verification before production release.
