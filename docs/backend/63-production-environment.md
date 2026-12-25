# Production Environment And Secrets Inventory

**Prepared:** 2026-12-17
**Status:** INVENTORY ONLY - NO PRODUCTION VALUES OR SECRETS ADDED

This inventory reflects runtime reads in `/backend/src/config.ts`, the root Next.js server/BFF, and the checked-in `.env.example` files. It records names and intended custody only; it contains no real secret values. Configure the backend and frontend independently. Never copy backend credentials into frontend `NEXT_PUBLIC_*` settings, CI logs, build arguments, source control, or command-line arguments.

## Backend Runtime Variables

| Name | Purpose | Required? | Scope / secret class | Source of truth | Rotation / change policy |
|---|---|---|---|---|---|
| `NODE_ENV` | Select runtime behavior and enforce production validation | Required as `production` for production operation | Backend / non-secret | systemd service configuration | Change only as a release operation; do not use development/test in production. |
| `PORT` | HTTP listener port; defaults to 3000 | Required platform setting in deployment design; code default exists | Backend / non-secret | service/proxy configuration | Change coordinated with reverse proxy and health probes. |
| `HOST` | Listener address; defaults to `0.0.0.0` | Required deployment decision; code default exists | Backend / non-secret | systemd service configuration | Bind to loopback behind same-VM proxy; change with ingress design. |
| `LOG_LEVEL` | Pino verbosity; defaults to `info` | Optional | Backend / non-secret | reviewed service configuration | Adjust by operational policy; never use verbose logging to capture private payloads. |
| `SUPABASE_URL` | Supabase project origin for Auth, REST, Storage and data access | Required in production | Backend / endpoint metadata, not secret | owner-designated Supabase project and deployment config | Not a credential; change only with an approved project/region migration and cutover plan. |
| `SUPABASE_PUBLISHABLE_KEY` | Public project API key used by backend Supabase clients; maps internally to `SUPABASE_ANON_KEY` | Required with URL in production | Backend / publishable, not secret | Supabase project settings | Public exposure is expected, but rotate/reissue with coordinated app rollout if compromised or superseded. Legacy alias: `SUPABASE_ANON_KEY`. |
| `SUPABASE_SECRET_KEY` | Server-only elevated Supabase API key; required for private uploads and privileged storage operations | Required by current production config | Backend / secret, high privilege | Supabase project settings via approved secret custody | Rotate immediately on exposure and under owner security policy; test all dependent server operations. Legacy alias: `SUPABASE_SERVICE_ROLE_KEY`. Review whether a narrower key/RPC model can replace broad privilege before release. |
| `SUPABASE_AUTH_TIMEOUT_MS` | Auth verification timeout; defaults to 5000 ms, range 1000-15000 | Optional | Backend / non-secret | reviewed service config | No rotation; change only after staging latency/load evidence. |
| `SUPABASE_REST_TIMEOUT_MS` | Supabase REST timeout; defaults to 5000 ms, range 1000-15000 | Optional | Backend / non-secret | reviewed service config | No rotation; coordinate with API and proxy deadlines. |
| `STORAGE_UPLOAD_SIGNING_SECRET` | Signs short-lived private upload grants; minimum 32 characters in production | Required in production | Backend / secret | Azure Key Vault (proposed) | Rotate on compromise and approved cadence. There is no configured dual-key rotation; allow existing 60-second grants to expire and coordinate cutover. |
| `SHUTDOWN_TIMEOUT_MS` | Grace period before forced HTTP connection close; defaults to 10000 ms, range 1000-30000 | Optional | Backend / non-secret | reviewed service config | No rotation; keep compatible with service-manager stop timeout. |
| `BACKGROUND_JOBS_ENABLED` | Enables worker startup | Optional; keep `false` | Backend / non-secret feature gate | reviewed deployment configuration | No rotation. Do not set true until handlers, privileges, cancellation, data policy and resource envelope are approved; none are registered currently. |
| `AI_PROXY_BASE_URL` | Fixed approved private AI proxy endpoint | Optional; required only if platform AI proxy is enabled | Backend / endpoint metadata | approved provider/deployment record | Change only with provider/privacy/terms review and endpoint validation. Current config pins an approved HTTPS origin/path. |
| `AI_PROXY_API_KEY` | Authenticates to the private AI proxy | Optional with the proxy URL | Backend / secret | provider secret manager / Azure Key Vault (proposed) | Rotate with upstream key policy or immediately on exposure; verify spend limits and revoke the old key. |
| `AI_BYOK_KEYRING_JSON` | Encryption key ring for encrypted user-supplied provider keys | Optional | Backend / secret, highly sensitive | Azure Key Vault (proposed), with versioned key custody | Rotation must preserve decryption of existing stored ciphertext; maintain owner-approved old-key retirement and recovery procedures. Never regenerate blindly. |
| `POLAR_BILLING_ENABLED` | Enables Polar billing integration | Optional; keep `false` until product/account/webhook approval | Backend / non-secret feature gate | deployment approval config | No rotation; change only after end-to-end sandbox/production gate and spend/plan approval. |
| `POLAR_ENVIRONMENT` | Selects `sandbox` or `production` Polar API | Optional; production value required if production billing is enabled | Backend / non-secret | owner-approved billing environment | Change only through a tested billing cutover. |
| `POLAR_ACCESS_TOKEN` | Server-side Polar organization API access | Optional unless billing is enabled | Backend / secret | Polar organization secret custody / Key Vault (proposed) | Rotate/revoke using Polar controls and verify least privilege; immediate rotation on exposure. |
| `POLAR_WEBHOOK_SECRET` | Verifies Polar webhook authenticity | Optional unless billing is enabled | Backend / secret | Polar webhook configuration / Key Vault (proposed) | Rotate in coordinated provider-endpoint and app configuration change; account for webhook retry window. |
| `POLAR_REFUNDS_ENABLED` | Enables refund operations | Optional; keep `false` | Backend / non-secret feature gate | owner-approved operational config | No rotation; requires a separate trusted-operator approval. |
| `BILLING_ADMIN_API_KEY` | Authorizes restricted refund/admin operations | Optional unless refunds are enabled | Backend / secret | Key Vault (proposed), separate from Polar token | Rotate on exposure and under owner policy; revoke old key after validating replacement. |
| `PUBLIC_APP_URL` | Canonical public origin used by billing integration | Optional unless Polar is enabled | Backend / public URL, non-secret | approved public frontend origin | Change with approved domain migration and provider redirect/webhook verification. |
| `MONETAG_ENABLED` | Enables Monetag placement behavior | Optional; keep `false` | Backend / non-secret feature gate | product/legal approval config | No rotation; enabling requires consent, placement and monetization policy approvals and current provider terms. |

Current `backend/.env.example` uses the modern names `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`. The parser also accepts legacy `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`; standardize one naming convention per production environment and never set conflicting aliases.

## Frontend And BFF Variables

These values belong to the Next.js/Cloudflare frontend environment, not the VM backend. Source now defines a production Worker and a named preview Worker environment; no live Worker settings were changed or inspected.

| Name | Purpose | Required? | Scope / secret class | Source of truth | Rotation / change policy |
|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public Supabase project URL for browser/server auth clients | Required for configured Supabase auth | Frontend build/runtime and browser / non-secret | approved Supabase project configuration | Change only as a coordinated project migration. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Supabase key for frontend auth | Required with URL when auth is enabled | Frontend / publishable, not secret | Supabase project settings | Public key; coordinate replacement with frontend build/deploy if rotated. Legacy runtime fallback: `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| `BRINTELLIO_DEPLOYMENT_ENV` | Selects `production` or `preview` Worker backend configuration; Wrangler base is production and named `preview` is preview | Required in production Worker runtime | Frontend server / non-secret deployment label | reviewed Wrangler environment | Missing/unknown production selector fails closed; never infer preview from the request host. |
| `BACKEND_API_ORIGIN_PRODUCTION` | Fixed HTTPS origin used only by the production BFF | Required in production Worker runtime | Frontend server / topology, not a credential | approved production backend DNS/TLS configuration | Production origin is not available or verified. Never prefix `NEXT_PUBLIC_`; validate TLS and authenticated journey before use. |
| `BACKEND_API_ORIGIN_PREVIEW` | Fixed HTTPS origin used only by the preview BFF | Required in preview Worker runtime | Frontend server / topology, not a credential | approved isolated preview backend DNS/TLS configuration | Preview origin is not available or verified and must differ from production. Never fall back to the production or local origin. |
| `BACKEND_API_ORIGIN` | Local-only fixed loopback origin for the Next.js development server | Optional locally; not used in a production Worker | Frontend server / local development only | local backend | HTTP is accepted only for loopback in development/test; ignored by production/preview selection. |
| `NEXT_PUBLIC_WORKSPACE_API_MODE` | Chooses existing legacy or BFF workspace/project API route prefix | Defaults to BFF; production build rejects the legacy override | Frontend build / public non-secret feature gate | reviewed frontend release config | Keep unset or set to `bff` for production and preview; legacy mode is local/explicit rollback only. |
| `APP_BASE_URL_PRODUCTION` | Production frontend origin used to construct Auth callback URLs | Required in production Worker runtime | Frontend server / public URL, non-secret | approved production frontend host/DNS | Current Wrangler config retains `https://brintellio.me`; validate live custom domain and Supabase redirect allowlist before release. |
| `APP_BASE_URL_PREVIEW` | Preview frontend origin used to construct Auth callback URLs | Required in preview Worker runtime | Frontend server / public URL, non-secret | approved preview Worker URL/domain | Not configured or verified. Preview Auth callbacks must fail closed until this and the Supabase redirect allowlist are set. |
| `APP_BASE_URL` | Local frontend origin used to construct Auth callback URLs | Required for local auth callbacks; loopback HTTP allowed outside production | Frontend server / local development | local frontend URL | Not used as a production/preview fallback. |
| `DOCUMENT_SEARCH_ENABLED` | Enables a search route that currently fails closed until extraction/indexing is verified | Optional; keep `false` | Frontend server / non-secret feature gate | reviewed release configuration | No rotation; enable only after the worker/index and data/quality checks exist. |
| `NEXT_PUBLIC_UPLOAD_ORIGINS` | Public allowlist for supported external document-upload origins | Optional; example is empty | Frontend/browser / public non-secret | approved upload provider/domain list | Update only with upload threat-model review and provider validation. |

## Non-Production Tooling Variables

`CI`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`, `PLAYWRIGHT_PRODUCTION`, `P1_VISUAL_BEFORE`, and `BRINTELLIO_PLAYWRIGHT_TASK_FIXTURES` are test/build controls found in test configuration. They are not production application settings and must not be enabled in production. Test credentials/fixtures must remain synthetic and isolated.

## Secret Storage Recommendation For A VM

- Preferred source of truth: Azure Key Vault, accessed through the VM's managed identity with narrowly scoped read permission to only the approved secret names. No Key Vault resource or identity is created by this task.
- The application currently reads `process.env`; it does not include an Azure Key Vault client or secret bootstrap. A production-ready secret-delivery mechanism must therefore be designed and tested before deployment. One option is a root-controlled startup wrapper that retrieves approved secret versions via managed identity, places them only in the service process environment, then `exec`s Node; do not persist retrieved plaintext or log command output. Alternative secret agents/systemd credentials must be reviewed against the code's env-only config contract.
- Non-secret app settings may live in reviewed systemd unit/drop-in configuration. Do not use shell command-line arguments for secret values. Limit host administrators, service account permissions, VM identity permissions, artifact access, and support access.
- If using a root-owned environment file as a temporary fallback, document that it is persisted secret material, protect it with strict permissions and encrypted OS disk, define backup/exclusion/rotation procedures, and get explicit security-owner approval. It is not equivalent to managed Key Vault retrieval.
- Configure Azure VM managed identity only after explicit provisioning approval. Do not use a long-lived service principal secret in GitHub or VM files; use GitHub OIDC for CI and VM managed identity for runtime independently.
- Set rotation intervals from provider contracts and organizational policy; this inventory intentionally does not invent universal intervals. Record owner, creation date, expiry, last rotation, dependent services and a tested revocation path in the approved secret register.

## Sources And Release Gates

- Code/config inventory: `backend/src/config.ts`, `backend/.env.example`, root `.env.example`, `src/app/api/backend/v1/[...path]/proxy.ts`, `src/lib/supabase/server.ts`, and `src/lib/supabase/middleware.ts`.
- Key custody, encryption at rest, VM identity, Key Vault SKU/access policy, and rotation owners are not yet configured or verified.
- The backend requires production Supabase Auth configuration, a server-only Supabase secret key and upload signing secret. Their existence in this inventory does not imply the secrets have been supplied or are authorized for production.
