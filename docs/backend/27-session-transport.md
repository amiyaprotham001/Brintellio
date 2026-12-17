# Session Transport Contract

## Browser to Next.js BFF

The browser keeps using the existing same-origin Supabase SSR cookie session. Set the public build-time `NEXT_PUBLIC_WORKSPACE_API_MODE=bff` to route workspace/project browser calls through `/api/backend/v1/...`; the safe checked-in default is `legacy`, which retains the current same-origin CRUD routes until the backend origin and matching server settings are deployed. In BFF mode, the Next route handler verifies the cookie session using `auth.getUser()`, then retrieves the session access token and confirms its user ID matches. It does not parse the cookie itself, copy it to Azure, accept an identity header, or trust an ID in the request body. Existing `@supabase/ssr` cookie refresh/set behavior and cookie flags remain authoritative.

The BFF permits only the existing personal-workspace/project path-and-method combinations, rejects query strings and cross-origin mutations, requires JSON for writes, bounds request bodies to 16 KiB and backend responses to 1 MiB, disables cache, does not follow redirects, and applies a 10-second request deadline. It forwards only the bearer token and (for writes) JSON content type. It sends no browser Cookie, Origin, user ID, role, or arbitrary header to the backend. Responses are always `private, no-store`; only JSON content type and a bounded backend request ID are copied back.

The upstream is a fixed server-only `BACKEND_API_ORIGIN`, never a request parameter. Production requires HTTPS. Non-production may use loopback HTTP. When this value is absent or invalid, the BFF fails closed with 503. No actual Azure backend host was available, so the transport flag remains `legacy` and the hosted session path is not yet activated.

## Next.js BFF to Backend

The BFF forwards the verified, short-lived Supabase access token as `Authorization: Bearer ...` over HTTPS. The Azure service independently verifies the token with the configured Supabase Auth project before creating an actor. It does not trust the BFF as an identity issuer. Direct calls to Azure, if network policy later allows them, receive the same verification and authorization checks.

Keep `BACKEND_API_ORIGIN`, `SUPABASE_URL` and `SUPABASE_ANON_KEY` in server-side settings; never prefix them with `NEXT_PUBLIC_` or include service-role credentials. The origin must match the environment's approved backend. The SSR cookies remain browser-to-Next only and are never forwarded to the Azure host.

## Verification Boundary

Tests verify that `getUser` occurs before `getSession`, mismatched session/user IDs are rejected, missing sessions do not call the backend, unsafe origins/paths/body sizes are rejected, and the outbound request contains only the bearer token/content type. Tests use mock project credentials and a mock backend. No real Supabase cookie, refresh rotation, production origin, TLS certificate, live Azure host or cross-region network path was available for verification; test those against an approved non-production deployment before release.
