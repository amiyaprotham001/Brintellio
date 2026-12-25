# Backend Foundation

> **Host target updated (2026-12-23):** This service now targets the selected Azure Linux VM rather than App Service B1. Runtime and data invariants below remain applicable; VM deployment gates are in `docs/production/10-azure-linux-vm-backend-deployment.md`.

## Scope

The backend is a standalone Node.js TypeScript application in `/backend`, using Hono, `@hono/node-server`, `@hono/zod-openapi`, Zod and Pino. The Next.js frontend and its root npm manifest, root lockfile, hosting configuration and scripts remain at the repository root. Backend dependencies and the backend npm lockfile are isolated under `/backend`; this repository does not use an npm workspace.

The service is stateless and uses Supabase Auth plus user-scoped Supabase PostgREST for the repository's existing personal-workspace/project workflows. It introduces no schema or migration and starts no worker or recurring task. Database migrations are never run during startup. No queue, AI provider, storage, team-membership or admin integration exists. Keep the API process bounded for the selected Azure Linux VM; actual SKU and capacity are pending approval and measurement.

## HTTP Contract

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness. Returns `{"status":"ok"}` while the HTTP application is running. |
| GET | `/health/ready` | Process readiness. Returns `{"status":"ok"}` because this foundation has no external dependency that can be checked. |
| GET | `/api/v1/health` | Versioned API health. Returns `{"status":"ok","apiVersion":"v1"}`. |
| GET | `/api/v1/openapi.json` | Generated OpenAPI 3.1 document for the versioned and health routes. |
| GET | `/api/v1/workspaces/personal` | Verified user's personal workspace and projects. |
| GET, POST | `/api/v1/workspaces/{workspaceId}/projects` | List/create projects after workspace ownership verification. |
| GET, PATCH, DELETE | `/api/v1/workspaces/{workspaceId}/projects/{projectId}` | Read/update/delete a project scoped to the verified owner's workspace. |

Health responses do not expose environment values, dependency status, resource names, addresses, credentials or exception details. Readiness describes the running/configuration-validated process, not remote Supabase availability. Each request gets a server-generated UUID in the `x-request-id` response header. Client-provided identifiers are not trusted or copied into logs.

Routes declare strict Zod request schemas and generate OpenAPI, including bearer security for user routes. Validation failures return a stable `VALIDATION_ERROR` response without Zod issues or submitted values. Workspace writes are limited to 16 KiB; project fields are bounded in the route and database. OpenAPI response schemas document the contract; they do not runtime-validate handler output.

Errors use the bounded shape `{ "error": { "code", "message", "requestId" } }`. Unexpected exceptions map to a generic 500 response and are logged without request bodies, headers, exception messages or stacks. Structured request logs include request ID, method, registered route path, status and duration only. Pino redacts common credential fields as defense in depth.

## Runtime and Operations

- The target runtime is Node.js 24 LTS. The backend package declares `>=24.0.0 <26.0.0`, aligned with the frontend's supported engine range and the approved Azure target. Verify the current Linux App Service runtime list for the target region before deployment.
- Production starts compiled JavaScript with `npm start`; `npm run build` emits `backend/dist/`. The listener binds `HOST` (default `0.0.0.0`) and `PORT` (local default `3000`; App Service supplies its port).
- SIGINT/SIGTERM stop new connections, allow active HTTP requests to finish, and force-close remaining connections after `SHUTDOWN_TIMEOUT_MS`. The timeout is bounded to 1-30 seconds.
- B1 is a constrained single-instance target. Do not add in-process CPU-intensive work, an unbounded queue, polling loop, or unbounded concurrency. Long-running/CPU-heavy work requires a separately approved architecture and resource budget; it is not implemented here.
- Production startup requires `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Auth is independently checked using Supabase Auth `getUser(accessToken)`; database calls use the same verified user token so existing PostgreSQL RLS applies. No service-role key is used.
- The root Next.js same-origin BFF is the default workspace/project transport. It validates the existing SSR cookie session and forwards only its matching access token to a fixed server-side origin: production and preview use separate `BACKEND_API_ORIGIN_PRODUCTION` and `BACKEND_API_ORIGIN_PREVIEW` values selected by `BRINTELLIO_DEPLOYMENT_ENV`; local development alone uses loopback `BACKEND_API_ORIGIN`. Missing/invalid deployment configuration fails closed with 503. No production or preview backend origin was available or configured, so the code does not prove hosted connectivity.
- No Azure resource, app setting, domain, identity, deployment pipeline or billing-generating operation was created as part of this foundation.

## Validation and Tests

Backend checks are independent of the frontend:

```powershell
cd backend
npm ci
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
```

Unit tests cover environment/auth validation, health and CRUD contracts, owner checks, request IDs and OpenAPI. Integration tests bind the Node adapter on an ephemeral loopback port and execute the checked-in SQL migration with PostgreSQL/RLS in PGlite. Auth/REST calls use deterministic mock responses; no hosted Supabase/Auth project, Azure behavior or production capacity was verified.
