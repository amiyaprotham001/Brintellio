# Session Transport Contract

## Browser to Next.js BFF

The browser keeps using the existing same-origin Supabase SSR cookie session. Workspace/project browser calls default to `/api/backend/v1/...`; set `NEXT_PUBLIC_WORKSPACE_API_MODE=legacy` only for a deliberate compatibility rollback to same-origin legacy routes. In BFF mode, the Next route handler verifies the cookie session using `auth.getUser()`, then retrieves the session access token and confirms its user ID matches. It does not parse the cookie itself, copy it to Azure, accept an identity header, or trust an ID in the request body. Existing `@supabase/ssr` cookie refresh/set behavior and cookie flags remain authoritative.

The BFF has an explicit per-path/method allowlist; an allowed route is not proof that the corresponding product feature is implemented. It rejects unsupported query strings and cross-origin mutations, requires JSON for writes, bounds generic requests to 16 KiB, AI requests to 512 KiB, feature requests to 256 KiB, private uploads/content to 25 MiB, normal backend responses to 1 MiB, disables cache, does not follow redirects, and applies a 10-second request deadline. It forwards only the bearer token and (for writes) approved content headers. It sends no browser Cookie, Origin, user ID, role, or arbitrary header to the backend. Responses are always `private, no-store`; only approved response headers are copied back. SSE streaming is not supported by this buffered BFF.

The upstream is a fixed server-only `BACKEND_API_ORIGIN`, never a request parameter. Production requires HTTPS. Non-production may use loopback HTTP. When this value is absent or invalid, the BFF fails closed with 503. The example configures only a loopback development origin; no actual production backend host is available, so hosted traffic remains unconfigured and must not be inferred from the code default.

## Next.js BFF to Backend

The BFF forwards the verified, short-lived Supabase access token as `Authorization: Bearer ...` over HTTPS. The Azure service independently verifies the token with the configured Supabase Auth project before creating an actor. It does not trust the BFF as an identity issuer. Direct calls to Azure, if network policy later allows them, receive the same verification and authorization checks.

Keep `BACKEND_API_ORIGIN`, `SUPABASE_URL` and `SUPABASE_ANON_KEY` in server-side settings; never prefix them with `NEXT_PUBLIC_` or include service-role credentials. The origin must match the environment's approved backend. The SSR cookies remain browser-to-Next only and are never forwarded to the Azure host.

## Verification Boundary

Tests verify that `getUser` occurs before `getSession`, mismatched session/user IDs are rejected, missing sessions do not call the backend, unsafe origins/paths/body sizes are rejected, and the outbound request contains only the bearer token/content type. Tests use mock project credentials and a mock backend. No real Supabase cookie, refresh rotation, production origin, TLS certificate, live Azure host or cross-region network path was available for verification; test those against an approved non-production deployment before release.
