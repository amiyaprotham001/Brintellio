# Authentication

## Current Identity Source

Supabase Auth remains the sole identity authority. The existing Next.js SSR client uses `@supabase/ssr`, server-managed cookies and `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`. The auth middleware and product layout call `supabase.auth.getUser()` to validate the session. Server actions use Supabase Auth for sign-in/out, verification, recovery, password changes and profile metadata. Registration remains closed by the existing readiness gate. Existing cookie options and refresh handling were preserved.

The profile form writes `full_name` in Supabase Auth `user_metadata`; there is no profile table. User metadata is client-editable and must not be used for authorization. Actor identity is the UUID returned by the verified Supabase Auth user, never `user_id`, role, owner or workspace identity from JSON, query parameters, cookies copied as identity headers, or unverified user metadata.

## Backend Verification

The workspace/project transport defaults to BFF; setting `NEXT_PUBLIC_WORKSPACE_API_MODE=legacy` explicitly retains compatibility routes for non-production only, and a production frontend build rejects that override. The BFF first calls the existing SSR client's `auth.getUser()`. Only after successful user verification does it call `auth.getSession()` to obtain the matching session access token. It checks the session user ID matches the verified user ID, forwards only the short-lived access token in an `Authorization: Bearer` header to the fixed backend origin, and forwards no browser cookies or identity assertions. Production and preview select separate server-only origins; a missing/invalid selector or selected origin fails closed and never falls back to a local or other-environment target.

The Azure backend independently calls Supabase Auth `getUser(accessToken)` through the official Supabase client, then derives its actor ID from the returned verified user. This delegates signature, expiry, issuer/project acceptance and active key handling to the configured Supabase Auth service. The application does not decode JWT claims, pin an algorithm, assume issuer/audience values, or embed a signing secret/JWKS; this avoids guessing the actual project's signing-key mode and follows the project's active verifier/key rotation. Invalid/expired credentials map to 401; Auth network/rate/server failures map to a sanitized 503. Token values and Auth error details are never logged or returned.

The backend requires server-only `SUPABASE_URL` and `SUPABASE_ANON_KEY` together for production startup. Only the public anon key is used; no service-role key is accepted or included in client code. User-scoped PostgREST calls carry the same validated access token plus the anon API key so the database evaluates the existing `authenticated` role and RLS. No privileged bypass client exists in request code.

## Project Configuration Boundary

The checkout has no `supabase/config.toml`, Supabase CLI, local PostgreSQL binary, live project settings export or approved non-production connection. Existing ignored frontend environment files are intentionally not copied into backend settings. Thus the actual hosted project URL, active JWT signing mode/keys, issuer/audience configuration, Auth policies and migration state were not verified and no live token test was run. Add the approved project's URL and anon key to backend server settings only after matching its environment; never paste secrets into source, Git, `NEXT_PUBLIC_*`, logs or test fixtures.

Automated tests exercise the real Supabase client `getUser` HTTP integration with mocked Auth responses for valid, invalid, expired, and unavailable outcomes. They do not cryptographically validate a real project token. A live non-production token test remains a release gate.
