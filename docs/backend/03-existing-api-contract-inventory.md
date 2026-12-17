# Existing API and Contract Inventory

**Audit date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED for local routes and code. Contract targets are explicitly not live services.

## Implemented HTTP Handlers

Three files implement five product operations plus one authentication callback. No separate `/backend`, Azure API, or Worker handler is present.

| Method / path | Implementation | Request / response and validation | Auth, authorization and behavior | Tests / caveat |
|---|---|---|---|---|
| `GET /api/v1/workspaces/personal` | `src/app/api/v1/workspaces/personal/route.ts:3-23` | No body. Returns `{data:{workspace:{id,name,description,type,actions},projects:[...]}}`. | `requireWorkspaceSession()` obtains Supabase user; `findOwnedWorkspace()` queries `personal_workspaces.owner_id = user.id`; projects query by owned workspace. `privateJson` sets `Cache-Control: private, no-store`. | Workspace route tests mock Supabase queries; database CRUD and RLS not run live. |
| `GET /api/v1/workspaces/{workspaceId}/projects` | `src/app/api/v1/workspaces/[workspaceId]/projects/route.ts:11-29` | No body. Returns ordered list and `{page:{nextCursor:null}}`. | Session, workspace ownership and workspace-scoped list. Private/no-store. | Currently unbounded, with placeholder null cursor; no pagination. |
| `POST /api/v1/workspaces/{workspaceId}/projects` | Same `route.ts:31-57` | Strict Zod body `{name,description?}`; trimmed name 1-80; description max 500; `201` with project DTO. | Rejects missing/non-same-origin `Origin`; verifies session and workspace owner; inserts only into owned workspace. | Route unit tests include origin, validation, ownership/DTO behavior; Supabase is mocked. |
| `GET /api/v1/workspaces/{workspaceId}/projects/{projectId}` | `src/app/api/v1/workspaces/[workspaceId]/projects/[projectId]/route.ts:12-34` | No body. Returns detail DTO with project summary and created timestamp. | Session; exact owned workspace and project/workspace pair query. Private/no-store. | No configured database check. |
| `PATCH /api/v1/workspaces/{workspaceId}/projects/{projectId}` | Same file `:36-65` | Strict partial Zod update with at least one field; name 1-80; nullable description max 500. | Same-origin gate, verified user, owned workspace, exact workspace/project match. Private/no-store. | Supabase mocked in route tests. |
| `DELETE /api/v1/workspaces/{workspaceId}/projects/{projectId}` | Same file `:67-88` | Empty response `204`. | Same-origin gate, verified user, owned workspace, exact workspace/project match; no foreign project deletion. | Supabase mocked in route tests. |
| `GET /auth/callback` | `src/app/(auth)/auth/callback/route.ts:17-65` | Supabase authorization `code` exchange or allowlisted OTP type (`signup`, `recovery`); validates return via `getSafeNextPath`. Redirects no-store/referrer-policy no-referrer. | Supabase SSR cookie session callback; safe same-origin path selection; sanitized unavailable/expired/failed outcomes. | Route tests mock Supabase. Provider configuration, email and actual callback never verified here. Not a product API. |

## Shared API Boundary

- `src/lib/workspace/server.ts:17-45`: server-side Supabase `auth.getUser()`, actor ID derived from verified session; safe 401/503; owned workspace query; `private, no-store`; mutations require an `Origin` equal to request origin.
- `src/lib/supabase/server.ts:9-29`: `@supabase/ssr` server client with cookie integration using public URL/anon key; no service-role key in this path.
- `src/lib/workspace/client.ts` calls same-origin routes through `src/lib/api/client.ts`. The shared client applies same-origin credentials and `no-store`, validates workspace responses and normalizes `ApiError` (`src/lib/api/client.ts:28-88`).
- Server errors do not expose raw SQL/provider details. However local workspace envelopes omit the shared target `meta.requestId` and field-safe error details; compare `docs/research/FRONTEND_API_INTEGRATION_MAP.md:38-40` and `docs/MODULES_AND_API.md:45-50`.
- Personal/project route schema and ownership do not implement team membership, role checks or admin authorization. Project routes are individual personal-workspace scope only.
- Client contract checks and handler tests are mocked. There is no independent API integration test command or live backend suite.

## Product UI API Calls Without Local Handlers

These paths appear in frontend code or target contracts but are not implemented under `src/app/api/v1/`. The expected methods shown are from `docs/MODULES_AND_API.md`; they are **proposed contracts**, not guaranteed stable API commitments.

| Capability | Requested paths / method families | Contract/source references |
|---|---|---|
| Global search / overview | `GET /api/v1/search`; `GET /api/v1/dashboard/overview` | `docs/MODULES_AND_API.md:59-60,133-151`; `src/components/shell/global-search.tsx`, `src/components/dashboard/overview-interactions.tsx`. |
| Discover, source, topic, article, digest | `GET /discover`, `/digests`, `/sources`, `/topics/{id}`, `/articles/{id}`; follow `POST/DELETE /topics/{id}/follow`; summary jobs proposed; saved-item create/delete | `docs/MODULES_AND_API.md:61-68,153-168`; components under `src/components/discover`, `sources`, `articles`, `digest`. |
| Research | `GET/POST /research`; `GET /research/{taskId}`; retry/cancel task actions | `docs/MODULES_AND_API.md:69-72` and frontend research components. Current submit handler is not in app; source `src/lib/api/submission-readiness.ts:4-10` gates submission to local Playwright fixtures. |
| Document storage and intelligence | Capabilities/list/upload, external signed `PUT`, finalize, retry/delete, detail/viewer/content/search, chat/history/messages/tasks/retry | `docs/MODULES_AND_API.md:73-87,215-217`; `src/components/documents/*`. No document API, storage signer, bucket, parser or retrieval service. |
| Audio | `POST /audio`, `GET /audio/{jobId}`, `GET /audio/library`, `PUT /audio/history/{audioId}` | `docs/MODULES_AND_API.md:88-91`; `src/components/audio/*`. No TTS/media/history handler. |
| Library, collections, annotations | Library and collection `GET/POST/PATCH`; saved-item `POST/PATCH/DELETE`; annotations/resources `GET/POST/PATCH/DELETE` | `docs/MODULES_AND_API.md:92-103,159-163`; `src/components/library`, `annotations`. No matching handler or migration. |
| Alerts and notifications | Alerts `GET/POST/PATCH/DELETE`, preferences `PATCH`; notification list/read `GET/PATCH` | `docs/MODULES_AND_API.md:104-106,124-127`; alert/notification components. No scheduler, delivery, preferences or notification persistence. |
| Translate | `GET /translate/capabilities`, `POST /translate`, `GET /translate/{taskId}` | `docs/MODULES_AND_API.md:107`; `src/components/translate/translate-workspace.tsx`. No handler/provider/job. |
| Assistant | Capabilities, conversations, message, task polling/retry, document search; `DELETE` conversation proposed | `docs/MODULES_AND_API.md:112-120`; `src/components/assistant/assistant-workspace.tsx`. No API/provider/persistence. |
| Verify | `POST /verify`, `GET /verify/{taskId}`, history `GET /verify` | `docs/MODULES_AND_API.md:121-122`; `src/components/verify/verify-workspace.tsx`. No evidence/search/task service. |
| Account lifecycle | Export and deletion task `POST` | `docs/MODULES_AND_API.md:128-129`. No durable workflow or deletion audit. |
| Usage / subscriptions / developer | `GET /usage` proposed; no public developer API, key lifecycle or webhooks implemented | `docs/MODULES_AND_API.md:26-27,41-43,112`; developer UI expressly planned/unavailable. Polar webhook and Monetag integration absent. |

## Contract Status and Known Mismatches

- `docs/MODULES_AND_API.md` labels the catalog proposed/internal, all body examples conceptual and not final generated contracts (`:1-7,53-55`). Do not build backend as if every route/schema were owner-approved.
- Workspace project-list cursor is a placeholder; no pagination/query cap (`src/app/api/v1/workspaces/[workspaceId]/projects/route.ts:18-25`).
- Shared API convention requires request IDs and list cursors (`docs/MODULES_AND_API.md:45-50`), while implemented handlers do not emit `meta.requestId`, and the project list uses `null` regardless of data (`docs/research/FRONTEND_API_INTEGRATION_MAP.md:38-45`).
- Some async clients send idempotency keys, but there is no handler/store enforcing them. Client headers do not establish dedupe, quota reservation or safe provider retry behavior (`docs/research/FRONTEND_API_INTEGRATION_MAP.md:45`).
- Many components use direct `fetch`, rather than the workspace shared API client. No Azure base URL, Azure transport adapter, OpenAPI file or backend contract exists. No guessed token/header/CORS behavior should be carried forward.
- The server-side mutation `Origin` check protects same-origin Next handlers; it is not an Azure CORS configuration or complete CSRF policy for another deployment topology.

## API Tests and Actual Service Evidence

`src/app/api/v1/workspaces/projects.routes.test.ts` is the existing actual route test suite, but it stubs Supabase. Other `*.test.tsx` suites exercise client interactions with mocked `fetch` response DTOs. `npm test` passes those tests; it proves neither live API availability nor database persistence. No deployed API URL, OpenAPI schema, migration application evidence, integration credentials or API smoke-test command was found.
