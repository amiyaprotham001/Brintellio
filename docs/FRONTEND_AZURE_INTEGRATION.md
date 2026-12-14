# Frontend And Azure Integration

## Status And Contract Inventory

The intended deployment is a frontend on Cloudflare Pages with Microsoft Azure as the backend API boundary. This is a target, not a verified deployment. No authoritative Azure API contract, base URL, OpenAPI document, or linked separate Azure backend repository was found in this checkout. The checkout's Git remote identifies this repository, not a separate backend. External deployment settings and inaccessible repositories were not inspected. `ARCHITECTURE.md` and `docs/architecture/README.md` describe different earlier target architectures; neither establishes the Azure contract. `docs/MODULES_AND_API.md` is a proposal, not evidence of deployed Azure endpoints.

| Area | Verified in repository | Unverified / owner confirmation required |
|---|---|---|
| Azure API | No Azure endpoint, API base URL variable, or Azure service adapter was found. Existing product requests use relative `/api/v1/` URLs. | Backend repository or authoritative OpenAPI version; endpoint methods, URLs, DTOs, deployments, authentication and operational behavior. A matching Next route is not an Azure endpoint. |
| Supabase Auth | `src/lib/supabase/server.ts`, middleware, auth actions and callback implement a cookie-backed Next/Supabase SSR flow. The protected layout and workspace handlers call `auth.getUser()`. | Production/preview Auth settings, callback URLs, session lifecycle and the browser-to-Azure session transport and JWT verification contract. Local code is not proof of live behavior. |
| Supabase Database | The local workspace/project handlers query `personal_workspaces` and `projects` through a user-scoped Supabase server client; a migration exists. | Whether the migration is applied, live RLS and ownership behavior, Azure access, and which other features use this database. Proposed schemas are not deployed schema evidence. |
| Supabase Storage | Architecture documents propose private storage; the document UI expects capability and upload-grant responses. | Any configured bucket, provider assignment, signing, access policies, upload/download flows and actual feature responsibilities. No document handler or signer was found. |
| Cloudflare D1 | No D1 configuration or use was found in the inspected source and configuration. | Whether D1 is approved, deployed or assigned to any feature and its approved access path. |
| Cloudinary | No Cloudinary SDK configuration or upload/delivery contract was found in the inspected source and configuration. | Whether Cloudinary is approved, deployed or assigned to any feature; cloud name, upload, signing, delivery and asset-management contract. |
| Other database/storage | No other approved provider responsibility was established by the inspected source. | Provider inventory, feature ownership and access paths. No Cloudflare R2 integration is introduced by this work. |
| Cloudflare Pages | The project uses Next 15 and `next build`; `next.config.ts` does not configure static export or a Pages adapter. | Pages project, production and preview origins, build settings, environment values, runtime compatibility and deployment. Dashboard-only settings were not inspected. |

The overview explicitly identifies the direct Azure integration as unavailable; it reports the existing same-origin services separately. Existing feature components still issue relative requests, so this is **not** a complete fail-closed Azure transport or a Pages migration. The shared `src/lib/api/client.ts` is a same-origin client used by `src/lib/workspace/client.ts`, not a verified Azure client. No Azure adapters or endpoint paths have been invented. Current unavailable/error states are not evidence that every missing Azure configuration case is handled centrally.

## Hosting And Environment

Cloudflare's [Next.js Pages guidance](https://developers.cloudflare.com/pages/framework-guides/nextjs/) describes Pages for static Next.js exports and recommends a Workers-based option for full-stack Next.js. No Workers implementation or configuration is added here. This application currently depends on server actions (`src/app/(auth)/actions.ts`), middleware (`src/middleware.ts`), a dynamic authenticated layout, `GET /auth/callback`, and workspace route handlers. A static Pages export cannot preserve these unchanged; dynamic private routes also require a routing design. A successful local `next build` would not by itself prove Pages compatibility. The owner must approve a supported Pages-compatible architecture and migration for these server dependencies before deployment; do not remove the workspace routes until their replacement is approved.

`.env.example` documents `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as public Supabase configuration, `APP_BASE_URL` as the server-side frontend auth callback origin, and `NEXT_PUBLIC_UPLOAD_ORIGINS` as the existing document client origin allowlist. None is an Azure API base URL. `NEXT_PUBLIC_UPLOAD_ORIGINS` does not prove any provider is configured. Existing Next public variables are embedded into the client build; a genuinely runtime-configured public value would need a separately approved mechanism. Deployment-time availability and preview values are **unverified**. Do not expose service-role keys, provider credentials, tokens or backend secrets through public variables.

The Azure base URL, its environment variable name (including `NEXT_PUBLIC_API_BASE_URL`), allowed URL forms, per-environment values, and build-time versus runtime delivery are **unverified**. Do not add a guessed variable or silently fall back to same-origin for Azure requests. Once agreed, validate configuration before requests and show a clear configuration/unavailable error without substituting sample data.

## Authentication And CORS

The current Supabase SSR cookies and server actions are a Next-side implementation. They do not establish that Azure accepts a Supabase token or cookie. Azure JWT verification, issuer, audience, signing keys/algorithms, session refresh, token transport, authorization, expiry and revocation behavior are **unverified**. Obtain the approved Supabase Auth and Azure contract before adding token handling. Never copy tokens to ad hoc storage, log them, include them in URLs, or expose service-role keys to the browser.

Actual Cloudflare Pages production, custom-domain and preview origins, Azure allowed origins, credential mode, allowed headers/methods, preflight and exposed request-ID headers are **unverified**. Backend owners must specify and configure the exact allowed origins and the preview strategy, including Auth redirect allowlists. Do not disable CORS or use wildcard credentialed CORS. Existing workspace mutations check a same-origin `Origin` against the Next request URL; that is not a cross-origin Azure CORS/CSRF policy.

## Response And Workflow Contracts

- **Errors and request IDs:** Azure status codes, error envelope, request-ID header/body and safe-display rules are **unverified**. The local workspace client expects an optional `error.code` and `meta.requestId` and maps the message to generic text; the workspace handlers do not currently provide request IDs. Do not assume this is the Azure envelope. Confirm telemetry approval and redaction before adding hooks.
- **Caching, timeout and abort:** Private workspace responses use `private, no-store`, and the current client requests `no-store`. Azure cache headers, timeout budgets, abort semantics, redirects and telemetry are **unverified**. The current helper has no centralized timeout, content-type validation or network-error normalization; it must not be represented as the finished Azure transport.
- **Async:** Azure task creation, identifiers, statuses, polling/subscription, retry and cancellation are **unverified**. Research, Verify, Translate, assistant and document UI contain proposed flows; existing parsers and mocks do not establish server support. After approval, display only returned server states and distinguish submission from completion.
- **Idempotency:** Azure key header, scope, payload matching, retention and replay semantics are **unverified**. Existing Research, Verify, Translate, assistant and document-chat UI already retains keys for relevant retries; preserve those logical-submission keys during migration, without claiming the backend honors them.
- **Pagination:** Azure cursor fields, encoding, ordering and expiry are **unverified**. Some feature UIs expect `page.nextCursor`; local project listing is unbounded and returns a placeholder null cursor. Neither establishes Azure behavior.
- **Upload/download:** Provider assignment, capability discovery, size limits, upload authorization, headers, redirects, finalization, download and expiry are **unverified**. The existing document UI expects a grant, transfer and finalization, and checks an upload-origin allowlist; that is a proposed frontend flow, not an approved storage contract. The allowlist permits the app's own origin as well as configured exact HTTPS origins; browser redirect and credential behavior require review. Do not assume a grant is safe merely because the initial URL is allowed. Do not send large files through an unbounded Next route or implement provider signing in the frontend.

## Next Route And Frontend Migration Inventory

Keep these implemented local routes unchanged until an equivalent Azure contract and migration are approved:

| Existing Next route | Migration dependency |
|---|---|
| `GET /api/v1/workspaces/personal` | Authenticated personal workspace and project summary; `src/lib/workspace/client.ts` and overview. |
| `GET /api/v1/workspaces/{workspaceId}/projects` | Owner-scoped list, currently unbounded with a null cursor placeholder. |
| `POST /api/v1/workspaces/{workspaceId}/projects` | Validated owner-scoped creation and same-origin mutation protection. |
| `GET`, `PATCH`, `DELETE /api/v1/workspaces/{workspaceId}/projects/{projectId}` | Owner/workspace-scoped read, update and deletion; same-origin mutation protection. |
| `GET /auth/callback` | Supabase callback exchange and redirect; auth flow, not an Azure product API. |

`docs/FRONTEND_API_INTEGRATION_MAP.md` inventories additional frontend dependencies: overview/search; Discover, digest, sources, topics and articles; Research/Verify; documents/viewer/chat; assistant/translation; audio/history; library/annotations/alerts; notifications and account jobs. These proposed `/api/v1/` dependencies lack local product handlers except workspace routes and are **unverified** for Azure. Many feature components call `fetch` directly: changing the workspace client alone will not migrate them. For each approved Azure operation, first establish authentication and request/response schemas, then move orchestration into a feature adapter using one validated shared Azure transport, preserve retry keys and safe legacy behavior, and test the actual deployment boundary. Do not infer routes or provider roles from names.

## Owner Handoff And Verification Gates

1. Provide the accessible authoritative backend repository or versioned OpenAPI/contract and confirm production/preview API base URLs, approved public variable name and configuration delivery.
2. Confirm Supabase session transport, Azure JWT verification/authorization and expiry/revocation; supply exact Pages origins, Auth callbacks and CORS/CSRF rules for each environment.
3. Identify the approved database and storage provider, access path and credentials boundary for every feature; supply provider-specific upload/download, grant, redirect, expiry, size and finalization contracts.
4. Define safe error/request-ID and telemetry formats, timeout/abort behavior, cache policy, pagination, task states and idempotency scope/replay semantics.
5. Decide how Pages will support or replace the current Next server actions, middleware, callback, dynamic authenticated routes and legacy workspace API without removing working behavior prematurely.
6. After contracts are approved, test missing/malformed API and provider configuration; unauthorized/expired sessions and JWT rejection; CORS/network/timeout/abort; non-JSON and invalid DTOs; safe normalized errors and request IDs; cursor round trips and stable retry keys; upload/download validation; and absence of tokens or secrets in logs. Test private-table/provider access boundaries and the absence of an R2 dependency. Run an actual Pages-compatible production build and deployed preview checks, including auth callbacks and private caching.

Existing unit and browser tests use mocks; they do not prove live Azure, Supabase authorization/RLS, storage or Cloudflare Pages compatibility. Live checks remain **unverified** until the necessary configuration and owner-approved test environment are available.
