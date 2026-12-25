# Backend Environment Configuration

Configuration is read once at process startup and validated with Zod before the HTTP listener is created. Invalid values terminate startup; configuration error messages identify the invalid key without echoing its supplied value. Unknown environment variables are ignored so platform-injected settings do not break startup. Production requires the Supabase URL/public anon key pair for authenticated routes; a service-role key is never accepted or used.

| Variable | Default | Validation and purpose |
|---|---|---|
| `NODE_ENV` | `development` | One of `development`, `test` or `production`; identifies the runtime environment in startup logs. |
| `PORT` | `3000` | Integer from 1 through 65535. App Service provides the listening port through this variable; do not hard-code a production port. |
| `HOST` | `0.0.0.0` | Non-empty bind host, maximum 255 characters. The default accepts platform/container traffic. |
| `LOG_LEVEL` | `info` | One of Pino's `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent` levels. Production should generally use `info` or a more restrictive level. |
| `SUPABASE_URL` | Unset outside production | Clean HTTPS Supabase project origin in production; loopback HTTP may be used in local development/test. Must be paired with `SUPABASE_ANON_KEY`. |
| `SUPABASE_ANON_KEY` | Unset outside production | Public project anon key used to call Auth/PostgREST. It is not a service-role credential and is kept out of browser bundles by using the server-only backend setting. |
| `SUPABASE_AUTH_TIMEOUT_MS` | `5000` | Integer from 1000 through 15000 milliseconds per Auth token-verification call. |
| `SUPABASE_REST_TIMEOUT_MS` | `5000` | Integer from 1000 through 15000 milliseconds per user-scoped PostgREST request. |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Integer from 1000 through 30000 milliseconds before active connections are force-closed after a shutdown signal. |

`backend/.env.example` is a key/reference list, not a dotenv file: no dotenv loader is installed. For local PowerShell development, set values in the current shell before running `npm run dev`, for example `$env:PORT = "3001"`. App Service configuration should use application settings managed by the platform. Do not add secrets to source control, frontend `NEXT_PUBLIC_*` variables, command-line arguments, logs or health responses.

JWT signing material is deliberately not configured: the backend asks the matching Supabase Auth service to validate tokens instead of guessing an algorithm, issuer, audience or key format. There is no service-role key, database password, storage key, queue setting or provider credential in this implementation. The frontend BFF origin selector and environment-specific values (`BRINTELLIO_DEPLOYMENT_ENV`, `BACKEND_API_ORIGIN_PRODUCTION`, `BACKEND_API_ORIGIN_PREVIEW`) are documented in `27-session-transport.md`; local `BACKEND_API_ORIGIN` is loopback-only. Never put an origin, token or service credential in `NEXT_PUBLIC_*` settings, source, logs or command-line arguments.

Structured logs are emitted to stdout for platform collection. Request logs include only request ID, method, route template, status and elapsed time. Authorization/cookie and common secret fields are redacted. Avoid logging full request/response objects, query strings, tokens, user content, document content or exception messages.
