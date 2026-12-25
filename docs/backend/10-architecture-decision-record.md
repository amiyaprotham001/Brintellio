# Architecture Decision Record

> **Superseded deployment ADR (2026-12-23):** This 2026-12-15 ADR's App Service B1 and preserve-current-host choices are historical. The selected target is Cloudflare Workers + OpenNext and Azure Linux VM. Its Supabase identity/data constraints remain useful where compatible. Current release authority: `docs/production/07-deployment-authority-and-release-contract.md`.

**ADR:** BRINTELLIO-ADR-001  
**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
The architecture comparison and decision record are complete; implementation and production release remain gated.  
**Scope:** Application boundary, hosting split, identity and canonical data. Supporting choices are in `12-technology-selection.md`, `13-storage-provider-decision.md`, and `14-queue-and-worker-decision.md`.

## Context

At the time of this ADR the repository snapshot was described as a root Next.js frontend and a proposed `/backend`. Its recorded App Service B1/preserve-host choice is superseded. Current deployment authority selects Workers + OpenNext and Azure Linux VM; Supabase Auth/Postgres remain canonical.

The live frontend hosting provider, frontend request domains, Supabase project region/signing key mode, API environment, and provider credentials are not verified. The selected topology must not claim those facts or force a frontend migration.

## Decision

1. Keep the existing Next.js frontend and current active hosting configuration at the repository root. Do not deploy the frontend to Azure or change its host as part of this backend decision.
2. Create the API application under `/backend`, using a single Node.js TypeScript framework (Hono is selected in `12-technology-selection.md`) and target Linux Azure App Service Basic B1.
3. Browser product calls to new backend features use a same-origin Next.js route-handler BFF on the existing frontend host. It is a fixed-route transport/auth boundary only: validate request origin and allowed methods/headers, bound body/time, forward an access token over TLS, preserve safe request correlation/idempotency metadata, and return sanitized backend responses. It contains no feature rules, SQL, provider secrets or user authorization decisions.
4. Azure backend independently verifies the Supabase Auth access JWT and derives its own actor identity from verified claims. It never trusts a `userId`, role, plan, workspace owner or BFF header supplied by the browser. It checks resource ownership/membership and entitlement on every operation.
5. Supabase PostgreSQL is the only canonical business database. Normal request queries use the verified actor's Supabase JWT so database RLS remains effective. No browser-supplied ID substitutes for RLS/authorization.
6. Existing Next workspace/project endpoints remain operational and untouched until an explicitly approved route-by-route migration proves parity. New feature API contracts are versioned and generated from server schemas/OpenAPI; do not duplicate business logic in React or Next.
7. Supabase private Storage is the initial private-file option. Cloudinary is optional and limited to appropriate image/media delivery after terms/security/price review. Cache and background job decisions are detailed in reports 13 and 14.

## Architecture Diagram

```mermaid
flowchart LR
    U[Browser]
    FE[Existing Next.js frontend host<br/>current production host unverified]
    BFF[Same-origin Next.js BFF<br/>fixed proxy only]
    API[Azure App Service Basic B1<br/>/backend API + bounded worker]
    AUTH[Supabase Auth]
    DB[(Supabase PostgreSQL<br/>canonical data + RLS + jobs)]
    STORE[(Supabase Storage<br/>private user objects)]
    MEDIA[Cloudinary candidate<br/>eligible image/media only]
    EXT[Approved source / AI / Polar adapters<br/>disabled until verified]

    U -->|same-origin session cookie| FE
    U -->|same-origin /api/backend/v1| BFF
    FE -->|SSR Auth session| AUTH
    BFF -->|HTTPS bearer JWT, fixed target| API
    API -->|verify JWT / signing keys| AUTH
    API -->|user JWT, RLS-scoped data| DB
    API -->|short-lived scoped authorization| STORE
    U -->|direct upload/download only with authorized short-lived grant| STORE
    API -->|lease/ack via restricted job operations| DB
    API -.->|after explicit provider review| EXT
    API -.->|approved public/media delivery only| MEDIA
```

The dotted lines mean future gated integrations, not live connections. The queue/worker and storage grant details are constraints, not implemented endpoints.

## Architecture Option Comparison

| Option | Security / cookies / JWT | CORS / CSRF | Latency | Complexity / operational cost | Decision |
|---|---|---|---|---|---|
| 1. Next same-origin BFF → Azure backend | Browser keeps using existing frontend origin/session. BFF forwards only the Supabase access token/session credential; Azure verifies independently. No shared signing secret or trusted identity header. Adds proxy-specific allowlist/log redaction/body limits. | No browser-to-Azure CORS. Because browser sends same-origin cookies, BFF mutations must require exact expected `Origin` and use appropriate SameSite/session controls; CSRF/XSS risks still require testing. | Adds a frontend-host-to-Azure hop. The existing host, geographic distance, request streaming and deployment runtime are unverified; measure p95 and uploads/streaming before production. | More code and one extra hop, but no browser token plumbing, no new API gateway, and frontend settings/host need not move. BFF hosting costs/quotas depend on existing frontend provider and are unverified. | **Selected API boundary.** Thin transport only; no business layer in Next. |
| 2. Direct browser → Azure backend | Browser must obtain and send an access JWT. Supabase Auth remains primary, but JS token exposure, refresh/session lifecycle, CSP/XSS impact and token persistence must be controlled. Never put tokens in URLs/local storage as a shortcut. Azure verifies every JWT and authorizes each request. | Requires exact Azure CORS allowlist, preflight for Authorization, and safe credentials rules. Bearer tokens reduce classic cookie-CSRF, but XSS/token theft remains; if cookies are added, CSRF returns. | One browser-to-Azure request; potentially lowest hop count. Public network routing and Supabase verification latency remain. | Lower request-proxy work but higher browser/session/CORS integration and operational policy burden. More frontend change than BFF. | Rejected as default; retain only as a future alternative if BFF is proven incompatible and owner approves. |
| 3. Existing frontend hosting + Azure API (deployment split) | Preserves root/frontend deployment and keeps backend independent. Auth transport still needs option 1 or 2; using a separate host alone does not solve identity. | Depends on selected boundary. Direct API needs CORS; pairing with option 1 avoids browser CORS. | Same as boundary chosen. | Preserves existing hosting, independent release and no front-end move; Azure B1 is a separately charged fixed plan. Actual frontend-host cost and existing service status are unverified. | **Selected deployment topology**, composed with option 1 for API traffic. |

## Authentication and Session Contract

- Supabase Auth remains the sole user identity authority. Next may use its existing Supabase SSR flow to maintain user browser session; cookie attributes and refresh behavior must be verified in the real browser before asserting `HttpOnly`, `SameSite` or refresh guarantees.
- The BFF routes only to a configured fixed Azure origin/path. It forwards the access JWT in an authorization header over HTTPS, not in a URL/query, and strips unapproved hop-by-hop, host, forwarded-identity and client-supplied role/plan headers.
- Azure validates signature, issuer, audience, expiry and required subject/role claims. It either verifies via the project's asymmetric Supabase JWKS when confirmed/configured, or verifies with Supabase Auth `getUser(token)` when the project uses symmetric signing keys. Never distribute the Supabase HS256 signing secret to app code; never accept unsigned JWTs.
- Backend derives `user_id` from verified JWT only. Every query/mutation checks exact owner, workspace membership, resource scope and plan entitlement. User JWT is propagated to Supabase data access so Postgres RLS remains enforced. Privileged job execution is separate, narrow and audited.
- The live signing-key algorithm/rotation setup is unknown. Select/implement the verifier only after verifying current official Supabase project configuration and testing key rotation/expired/revoked token behavior. Do not log or persist access/refresh tokens.
- Backend endpoint may remain internet reachable; its safety must not depend on hiding the URL or trusting requests came through the BFF. Enforce bearer auth, authorization, rate limits and input budgets at Azure too.

## Preserved Historical Decisions

- Keep useful modular TypeScript API architecture and Hono as the former Worker proposal's framework candidate (`ARCHITECTURE.md:13-19`), but replace the hosting target with the owner-required Azure App Service B1 Node runtime.
- Keep Supabase Auth/Postgres, owner-scoped private data, provenance and the Source → Evidence → Understanding → Personal Knowledge flow.
- Do not retain Cloudflare Worker backend, R2, Vercel migration, static Pages export, D1, MongoDB, or an assumed API gateway from older proposals. Existing frontend deployment config is preserved, not retroactively treated as backend architecture.

## Consequences and Release Gates

- Extra BFF hop and identity verification can add latency; measure and set budgets. If Supabase HS256 requires online `getUser` validation per request, benchmark before launch; no latency claim is made.
- Current frontend host is not confirmed. A same-origin BFF requires the active frontend target to execute Next route handlers. If the active host is static-only, this selected topology is blocked; do not silently move hosting or expose tokens cross-origin. Bring the conflict to owner for a decision.
- Azure B1 resource limits and no Standard-tier deployment slots require bounded concurrency, memory/CPU/load tests, a controlled deployment/rollback plan and owner-approved downtime tolerance.
- A full OpenAPI contract, request IDs, error format, cursor/pagination semantics, idempotency store and API test environment must be agreed before moving UI calls.
- No data, auth, provider or deployment code changed in this phase.

## Official References

- [Azure App Service plans and billing](https://learn.microsoft.com/en-us/azure/app-service/overview-hosting-plans)
- [Azure Node.js App Service runtimes and port](https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs)
- [Supabase JWT verification](https://supabase.com/docs/guides/auth/jwts)
- [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
