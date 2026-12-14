# Frontend API Integration Map

`docs/MODULES_AND_API.md` is the source of truth for proposed internal API contracts. A documented route is not evidence of an implemented handler. The repository currently has three API route files, all for personal workspace/project CRUD.

## Implemented

| Route | Frontend caller | Boundary and behavior |
|---|---|---|
| `GET /api/v1/workspaces/personal` | `PersonalWorkspace` | Authenticated server session; reads the actor's personal workspace and projects. |
| `GET /api/v1/workspaces/{workspaceId}/projects` | No current UI caller | Owner-scoped list; currently unbounded and returns a placeholder `nextCursor: null`. |
| `POST /api/v1/workspaces/{workspaceId}/projects` | `PersonalWorkspace` | Owner-scoped create; validates name/description with Zod and requires same-origin `Origin`. |
| `GET/PATCH/DELETE /api/v1/workspaces/{workspaceId}/projects/{projectId}` | `ProjectDetailView` | Owner/workspace relationship checked server-side; PATCH validates input with Zod; mutations require same-origin `Origin`. |

Route implementations: `src/app/api/v1/workspaces/**/route.ts`. Database access and Supabase session authorization stay server-side in these routes and `src/lib/workspace/server.ts`; client components do not access Supabase tables. The browser boundary is `src/lib/workspace/client.ts`, using `src/lib/api/client.ts` for same-origin credentials, `no-store`, JSON handling, and normalized `ApiError`s. `src/lib/workspace/contracts.ts` defines shared client request validation and Zod response DTOs.

## Contract-Only / Not Implemented

These are referenced by frontend request sites and described in `MODULES_AND_API.md`, but have no corresponding route handler under `src/app/api/v1`:

| Feature | Frontend request sites |
|---|---|
| Global search | `src/components/shell/global-search.tsx` |
| Dashboard overview | `src/components/dashboard/overview-interactions.tsx`, `src/app/(product)/app/page.tsx` |
| Discover, digest, topics, sources, articles | `src/components/discover/`, `src/components/digest/`, `src/components/sources/`, `src/components/articles/` |
| Research and verification | `src/components/research/`, `src/components/verify/` |
| Documents, viewer, document chat | `src/components/documents/` |
| Assistant and translation | `src/components/assistant/`, `src/components/translate/` |
| Audio and listening history | `src/components/audio/` |
| Library, annotations, alerts | `src/components/library/`, `src/components/annotations/`, `src/components/alerts/` |
| Notifications, usage, account jobs | Header notification UI and target contracts in `MODULES_AND_API.md`; notification routes are explicitly documented as absent. |

The UI currently contains feature-specific response parsing, cursor handling, and direct `fetch` calls for these target routes. Keep those features unavailable/error-safe until handlers are delivered; move transport and Zod response DTOs into feature service modules as each backend contract is finalized. Do not substitute fixtures, inferred relations, private-table access, or guessed payloads.

## Cross-Cutting Readiness

| Concern | Current state / handoff |
|---|---|
| DTOs and response validation | Workspace CRUD now has Zod response schemas. Other feature DTOs/parsers are feature-local and mostly hand-written; confirm their final shapes against backend schemas before connecting. |
| Request validation | Workspace create/update inputs use Zod on the client and server. Existing feature forms have local validation, but planned endpoints remain responsible for authoritative server validation. |
| Errors and request IDs | Workspace requests normalize failures to `ApiError`; its `requestId` reads `meta.requestId` when supplied. Implemented workspace handlers currently omit response `meta.requestId` and field-safe error details from the shared envelope, so backend alignment remains. |
| Authentication | Workspace client explicitly uses same-origin credentials; server derives the actor from the Supabase SSR session and checks ownership. Other browser requests rely on same-origin fetch defaults and require server-side session/authorization checks when handlers are added. |
| Worker authentication TODO | The Worker origin, session transport, JWT verification and authorization contract are not confirmed in this repository. Do not copy tokens into localStorage or attach a guessed bearer token. Document and implement the approved browser-to-Worker session mechanism only after backend approval; current Supabase SSR sign-in does not prove Worker authentication. |
| Password reset session | The current password-update action requires a verified Supabase user session, but does not distinguish a recovery session from an ordinary signed-in session. Do not claim recovery-only enforcement until the Auth contract and an appropriate verification mechanism are confirmed. |
| Pagination and cursors | Feature clients generally parse and send opaque cursors where the UI exposes load-more. Global search now consumes `page.nextCursor`. Workspace personal GET returns all projects, while the separate project-list handler currently returns `nextCursor: null`; cursor pagination is not implemented there. |
| Request IDs and idempotency | Assistant messages and document-chat sends/retries include a `clientRequestId` and matching `Idempotency-Key`. Research/Verify/Translate submissions and research retry now send a stable `Idempotency-Key` across same-payload retries. Their handlers are absent, so backend key storage/replay semantics still need implementation; apply the same convention to any other billable/async create flow. Workspace CRUD is not billable/async. |
| Cache and revalidation | Workspace browser reads default to `cache: "no-store"`; server workspace responses are `private, no-store`. UI applies confirmed project mutations to local state or transitions after confirmed deletion. No shared client cache/invalidation layer exists; other screens use local refresh/state patterns. |
| Server/UI separation | The implemented workspace path separates server-only table access, client API service, and presentation. Other feature components still own request orchestration until their API service modules are introduced. No UI component should query private tables or privileged provider APIs. |

## Backend Handoff

1. Preserve the documented envelopes, stable opaque cursors, actor/workspace authorization, `private, no-store` for private data, and safe error details with `meta.requestId`.
2. Implement handlers only as product flows become available; validate request and response DTOs at the server boundary. Do not treat the target route catalog as a requirement to expose every route immediately.
3. Before enabling async/billable flows, agree on idempotency-key scope/replay behavior and ensure retries reuse the original operation key.
4. For project-list growth, replace the current unbounded list and placeholder null cursor with the documented stable cursor contract before relying on pagination.
