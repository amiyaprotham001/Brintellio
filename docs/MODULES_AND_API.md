# Brintellio Modules and Internal API Specification

Proposed application contracts. Routes are internal product APIs, not a public developer API. All request bodies/params/responses use Zod runtime schemas and generated/inferred TypeScript types. Stable DTOs hide SQL schema and provider-specific structures.

## 1. Module contract map

All modules receive authenticated `ActorContext` (user ID, authorized workspace, roles, request/correlation ID) except public/auth flows. No module may accept an arbitrary user ID from a client as authority. Input validation occurs at route/action boundary and domain invariants again in use cases. Errors are normalized by the application layer. `Document`, `ResearchTask`, `Conversation`, `Alert`, `Collection` are owner/workspace scoped.

| Module | Purpose, inputs → outputs | Dependencies/data ownership | Failure/security/testing |
|---|---|---|---|
| Authentication & users | Supabase registration, login, logout, verification, reset, profile/preferences, export/delete requests | Supabase Auth; `profiles`, preferences, workspaces | Invalid/expired session, duplicate account, mail delivery; verify callback state, secure cookies, account enumeration policy; auth/e2e and deletion tests. |
| Discover | Feed query, topic/keywords/preferences → ranked feed cards and provenance | Article/source catalog, user topics, alerts, ranking service | Stale/unavailable sources, duplicate clusters; preserve published vs fetched time, licensed content; ranking/dedup tests. |
| News ingestion | Feed/API items → normalized article candidates, source attribution and job outcomes | Shared ingestion engine; sources, feeds, articles | Provider failures, malformed dates, rights/robots denial; SSRF/allowlists, rate limits; adapter/normalization/idempotency tests. |
| Digest / article processing | Article ID + summary mode → sourced summary, key points/entities/classification | Article versions, AI task router, summary table | No usable body, timeout, model failure; cite only retrieved article/source and label limitations; schema/citation tests. |
| Research | Question/scope → async task, progress, partial/final report, citations | Search adapters, AI orchestration, job queue; research task/steps/sources/report | Search failures, cancellation, timeout, partial completion; citation integrity and user isolation; workflow/retry tests. |
| Academic research | Topic/query → scholarly metadata candidates with provider provenance | Academic provider adapters, source normalization | Provider limits/no result; metadata only unless content rights permit; adapter contract tests. |
| Documents | Upload request → private object, extraction/status/pages/chunks, summaries/chat | Storage, safe extraction adapters, async jobs; document tables | Malware/file bomb, unsupported/encrypted/oversize file, parser failure; MIME/size/ownership/SSRF controls; adversarial fixtures and lifecycle tests. |
| Listen | Source/text reference and voice/options → queued audio, playback URL/progress | TTS adapter, storage, jobs; audio assets/jobs | Unsupported voice/format, provider quota, playback expiry; user-owned output and cost cap; adapter/idempotency tests. |
| Verify | Claim or article → claims/evidence and status with limits | Search/research and evidence model; source records and verification results (could be research report type) | Insufficient/conflicting evidence; no truth guarantee, preserve uncertainty; citation and language review tests. |
| Library / knowledge | Save, collections, notes, highlights, history, search → owned resources | Authorized resource resolver, FTS; saves/collections/notes/highlights | Stale/deleted target; validate target scope and private data isolation; RLS and cross-user tests. |
| Assistant | Message + explicit context selector → response, source refs and conversation | AI router, search/retrieval, conversation stores | Prompt injection, empty retrieval, AI outage; separate model knowledge vs retrieved/user content; injection/citation tests. |
| Alerts | Topic/keyword/schedule → monitored task and notification | Jobs/scheduler, discovery index, email; alerts/notifications | Quiet hours/provider outage; user opt-in, timezone, unsubscribe; schedule and abuse tests. |
| Translate | Text/resource + target language/style → translated output/history | AI translation adapter (or approved translation provider); derived outputs | Unsupported language/size; preserve source and label translation; locale/quality tests. |
| Workspace/projects | Create/list project, assign resources; teams later | Membership/policy service; workspaces/projects/members | Unauthorized role change; owner-first authorization; role matrix/RLS tests. |
| Search | Query + filters → authorized, paginated heterogeneous result DTO | FTS repositories; indexed resource tables | Timeout/large query; owner filter before ranking, escaped query; leakage, relevance and pagination tests. |
| Usage/subscription readiness | Feature usage → quota decision and ledger entry | Configured quota policy, AI usage logs | Counter race, provider billing mismatch; atomic reservation/reconciliation, no hidden overrun; concurrency tests. |
| Developer platform (future) | API keys, usage, webhooks | Separate API-key lifecycle/rate limits later | Not available at launch; never expose private internal endpoints. |

## 2. Shared HTTP conventions

### Authentication and authorization
- Protected routes require a valid Supabase session. Public endpoints explicitly identify themselves and use abuse controls.
- Every resource read, mutation, download, retry, cancellation or status request checks owner/workspace membership in the use case and via RLS. An opaque UUID is not authorization.
- Admin operations are not client-accessible by default. Role checks are server-side and audited.
- Browser state-changing requests use same-site secure cookies and framework protections; validate `Origin`/CSRF token where cookie-auth patterns require it. Do not use permissive credentialed CORS.

### Account settings

The Settings page reads only the signed-in actor's Supabase Auth user. Profile display name updates and password changes use authenticated server actions backed by `auth.updateUser`; password changes require a second confirmation step and passwords are never returned to the client. Sign-in email is read-only because no email-change workflow is configured. Appearance uses `next-themes` local browser storage and is not account-synced. Language/region, account-wide notifications, privacy controls, MFA/session management, connected AI providers, usage/subscription, export, and account deletion are explicitly unavailable until their backing services exist. Provider secrets and other users' account data are never queried or rendered by Settings.

### Developer portal

The `/app/developer` portal currently provides only a documentation navigation foundation and release-status guidance. There is no supported public API base URL, auth scheme, endpoint reference, API-key lifecycle, developer usage ledger, or webhook delivery service. Internal `/api/v1/*` product routes and the contracts in this file are not public integrations and must not be presented as such. API key, usage, and webhook pages remain marked planned; no credentials, events, operations, or zero-valued usage metrics are fabricated. Any future one-time secret display must depend on an explicit secure create response and must never retrieve or display a stored secret later.

### Request/response
- JSON response shape: `{ "data": ..., "meta": { "requestId": "..." } }` on success. Lists: `{ "data": [...], "page": { "nextCursor": "..." }, "meta": ... }`.
- Error: `{ "error": { "code": "VALIDATION_ERROR", "message": "Request could not be processed.", "details": [...optional field-safe details] }, "meta": { "requestId": "..." } }`. No stack traces, SQL messages, provider secrets, or private content in error details.
- Standard status: 200 read/update, 201 creation, 202 async accepted, 204 deletion, 400 malformed/validation, 401 no session, 403 forbidden (or 404 where existence hiding is appropriate), 404 missing, 409 conflict/idempotency mismatch, 413 payload too large, 422 domain-invalid, 429 rate/quota, 502/503 safe upstream failure.
- Pagination uses opaque cursor with stable sort/key tie-breaker; hard maximum page size (default 50). Validate filters and sort enum; never accept raw SQL/order expressions.
- Idempotency header `Idempotency-Key` on billable/async create actions. Scope to actor + endpoint. Same key/same normalized command returns original task; different body returns 409.
- Version routes under `/api/v1`; avoid breaking semantics in-place. Add v2 only for incompatible contracts. Internal server actions may share use cases but do not create parallel business logic.

## 3. Initial route catalog

All payloads are Zod validated; examples below show conceptual DTOs, not final generated contracts.

| Method/path | Request → response | Access / execution |
|---|---|---|
| `GET /api/v1/search?q=&types=&cursor=` | Query + filters → result cards/cursor | Authenticated; personal/workspace results only; per-user search rate limit. |
| `GET /api/v1/dashboard/overview` | — → authorized overview lists for feed, updates, topics, research, documents, reading/listening, saved resources, monitoring and activity | Authenticated; all sections scoped to the actor's authorized workspace; return empty lists rather than cross-user or fixture data. |
| `GET /api/v1/discover?topic=&cursor=` | Feed filters → cards with `publishedAt`, `retrievedAt`, source and freshness | Auth; feed ranking; cache only public metadata safely. |
| `GET /api/v1/digests?q=&topic=&source=&from=&to=&groupBy=&cursor=` | Authenticated digest entries, optional server-defined groups and cursor | Auth; only completed/authorized content; no synthetic schedule/status. |
| `GET /api/v1/topics/{topicId}` | Topic, followed/monitoring state, related topics, filtered stories and cursor | Auth; authorized personalized feed and subscription state. |
| `POST /api/v1/topics/{topicId}/follow` | `{}` → `{followed:true}` | Auth; idempotent actor-scoped subscription create. |
| `DELETE /api/v1/topics/{topicId}/follow` | — → 204 | Auth; remove only the actor's subscription. |
| `GET /api/v1/sources?q=&type=&cursor=` | Source catalog and recent authorized content | Auth; paginated source search; reliability metadata is optional and provenance-bearing. |
| `GET /api/v1/articles/{id}` | — → article metadata, rights-cleared content/excerpt, summaries, source links | Auth/read policy; never return unavailable licensed text. |
| `POST /api/v1/articles/{id}/summaries` | `{kind: quick\|standard\|detailed, language?}` → `202 {taskId}` or cached summary | Auth, quota, rate limit; idempotent. |
| `GET /api/v1/research?q=&status=&from=&to=&cursor=` | Actor-owned research tasks and cursor | Auth; owner/workspace checked before filters and counts. |
| `POST /api/v1/research` | `{question, projectId?, scope?, depth?}` → `202 {taskId,status}` | Auth; owner/workspace checked; quota; async. |
| `GET /api/v1/research/{taskId}` | — → state/progress/partial report/source DTOs | Owner/workspace only; safe errors. |
| `POST /api/v1/research/{taskId}/cancel` | optional `{reason}` → state | Owner only; cancellation is cooperative and may not stop an already-issued provider call. |
| `GET /api/v1/documents/capabilities` | Configured formats, extensions, max bytes, duplicate behavior | Authenticated; return only formats backed by enabled parser adapters and current limits. |
| `GET /api/v1/documents?q=&status=&mimeType=&cursor=` | Private document metadata and cursor | Auth; owner/workspace checked before search, filters or counts. Never return storage keys or public URLs. |
| `POST /api/v1/documents/upload` | metadata `{name,mime,size}` → `201` exact-object signed upload instructions + document ID | Auth, quota, limits; storage path generated server-side; never accept arbitrary object key. |
| `POST /api/v1/documents/{id}/complete-upload` | `{uploadToken}` → `202` processing state | Owner; verify object, size, checksum, MIME/signature and limits server-side. |
| `GET /api/v1/documents/{id}` | — → safe metadata/status | Owner; extracted content fetched via separate authorized route. |
| `GET /api/v1/documents/{id}/viewer?page=N` | Safe metadata + one authorized page or viewer mode | Owner/workspace checked; never return a storage key. |
| `GET /api/v1/documents/{id}/content` | PDF byte-range stream | Owner/workspace checked on every request; support `Range`/206 for large PDFs. |
| `GET /api/v1/documents/{id}/search?q=` | Page references and bounded snippets | Owner/workspace checked; only when search capability is supported. |
| `GET /api/v1/documents/{id}/chat` | Document-chat capabilities and optional conversation summaries | Owner/workspace checked; summaries/history only when supported. |
| `GET /api/v1/documents/{id}/chat/{conversationId}` | This document's authorized conversation messages | Verify the conversation belongs to this document and actor. |
| `POST /api/v1/documents/{id}/retry` | — → `202` retry state | Owner; expose only for retryable processing failures; idempotent job/version handling. |
| `DELETE /api/v1/documents/{id}` | — → `204` deleted or `202` delete-requested state | Owner; deletes object and derivatives asynchronously if necessary, reports completion. |
| `POST /api/v1/documents/{id}/chat` | `{message, conversationId?}` → answer + citation locators or async task | Owner; bounded context; user content marked untrusted. |
| `GET /api/v1/documents/{id}/chat/tasks/{taskId}` | Async chat task status/answer | Verify document and task ownership on every poll. |
| `POST /api/v1/documents/{id}/chat/tasks/{taskId}/retry` | — → `202` retry state | Only when the task advertises retry support; idempotent request key. |
| `POST /api/v1/audio` | `{resourceType,resourceId,voice?,format?}` → `202 {jobId}` | Auth, resource authorization, quota, idempotent. |
| `GET /api/v1/audio/{jobId}` | — → state and authorized playback URL when ready | Owner; signed URL short-lived. |
| `GET /api/v1/audio/library?q=&cursor=` | Ready audio assets, recent play history, resume points and playback capabilities | Auth; return only currently authorized playable assets and short-lived HTTPS URLs. |
| `PUT /api/v1/audio/history/{audioId}` | `{positionSeconds,durationSeconds,completed}` → saved listening position | Auth; derive owner from session and verify asset belongs to the actor. |
| `POST /api/v1/library/saved-items` | `{resourceType,resourceId,collectionId?}` → saved item | Auth; verify accessible target. |
| `GET /api/v1/library?q=&type=&sort=&cursor=` | Actor-owned saved item summaries, collection summaries and mutation capabilities | Derive actor from authenticated session; authorize each resource before returning metadata; stable cursor. |
| `GET /api/v1/library/collections/{collectionId}?q=&type=&sort=&cursor=` | Authorized collection detail and its saved items | Verify collection and every resource belong to actor/workspace; return non-enumerating 404 for missing/forbidden IDs. |
| `POST /api/v1/library/collections` | `{name}` → collection DTO | Auth; validate and create for current actor/workspace. |
| `PATCH /api/v1/library/collections/{collectionId}` | `{name}` → renamed collection DTO | Owner/editor authorization; expose rename only when currently permitted. |
| `PATCH /api/v1/library/saved-items/{savedItemId}` | `{collectionId|null}` → moved saved-item DTO | Verify save, target collection and resource ownership; null removes collection assignment, never the resource. |
| `DELETE /api/v1/library/saved-items/{savedItemId}` | — → 204 | Auth; verify saved-item ownership before removal. |
| `GET /api/v1/annotations?q=&kind=&resourceType=&collectionId=&sort=&cursor=` | Actor-owned notes/highlights, source references, collections and capabilities | Auth; authorize annotation, underlying resource, and collection before returning data. |
| `GET /api/v1/annotations/resources?q=&type=&id=&cursor=` | Search/select articles or documents the actor may annotate | Auth; resolve and authorize every source before returning title/metadata. |
| `POST /api/v1/annotations` | `{kind,title?,body,highlightedText?,resource,sourceReference?,collectionId?}` → persisted annotation | Auth; validate lengths and resource scope, preserve canonical source/page references. |
| `PATCH /api/v1/annotations/{annotationId}` | Editable `{title?,body?,collectionId?}` → persisted annotation | Owner only; reject changed resource/source reference; validate destination collection. |
| `DELETE /api/v1/annotations/{annotationId}` | — → 204 | Auth; verify owner before deletion; source resource is not deleted. |
| `GET/POST /api/v1/topics` | Topic search/follow request → topic/subscription | Auth for personalized subscriptions; catalog reads safe. |
| `GET/POST/PATCH/DELETE /api/v1/alerts` | Alert DTO / changes → alert state | Owner; schedule and frequency validation. |
| `PATCH /api/v1/alerts/preferences` | Editable notification channel preferences → persisted preference DTOs | Authenticated owner; allow only backend-advertised editable channels. |
| `GET /api/v1/translate/capabilities`, `POST /api/v1/translate`, `GET /api/v1/translate/{taskId}` | Supported languages/options; text + language/mode/style → translation or task/result | Auth, configured provider, authorized resource and size/quota limits. |
| `GET /api/v1/workspaces` | General membership catalogue target; not used by personal workspace | Auth; omit other users' private data. |
| `GET /api/v1/workspaces/personal` | Current actor's personal workspace, projects, optional activity | Implemented; authenticated owner only; team and organization workspaces excluded. |
| `GET/POST /api/v1/workspaces/{workspaceId}/projects` | List or `{name,description?}` → project DTO | Implemented for an actor-owned personal workspace; owner RLS and server session required. |
| `GET/PATCH/DELETE /api/v1/workspaces/{workspaceId}/projects/{projectId}` | — / editable fields → project DTO or 204 | Implemented for actor-owned personal projects; verify workspace and project relationship. |
| `GET /api/v1/usage` | time range → safe per-feature usage summary | Auth; never expose provider account secrets or another user's usage. |
| `GET /api/v1/assistant/capabilities` | Enabled state, allowed contexts and streaming support | Auth; never return provider credentials, private config or unrestricted model IDs. |
| `GET /api/v1/assistant/conversations?q=&cursor=` | Actor-owned conversation summaries and cursor | Auth; authorize owner/workspace before search or pagination. |
| `POST /api/v1/assistant/conversations` | `{contextType,contextRefs?,title?}` → conversation DTO | Auth; resolve every context reference and workspace scope server-side. |
| `GET /api/v1/assistant/conversations/{id}` | Authorized conversation context and message history | Owner/workspace only; authorize every context and citation. |
| `POST /api/v1/assistant/conversations/{id}/messages` | `{content,contextType,contextRefs,clientRequestId}` → answer + source refs, SSE, or `202 {taskId}` | Auth + owner; bounded input/context, quota and rate limit; untrusted context. |
| `GET /api/v1/assistant/tasks/{taskId}?conversationId=` | Authorized assistant task status, answer or safe failure | Verify actor, conversation and task ownership on every poll. |
| `POST /api/v1/assistant/tasks/{taskId}/retry` | `{clientRequestId}` → `202` task | Only when the task advertises retry; preserve idempotency and quota policy. |
| `DELETE /api/v1/assistant/conversations/{id}` | — → 204 or deletion task | Owner; purge messages, source links and derived indexes per policy. |
| `POST /api/v1/verify` | `{claim,contextRefs?,locale?}` → `202 {taskId}` | Auth, quota, rate-limited async evidence workflow; never guarantee truth. |
| `GET /api/v1/verify/{taskId}` | — → evidence status, source refs, limitations | Owner/workspace; evidence status enum and only resolved citations. |
| `POST /api/v1/articles/compare` | `{articleIds:[...],question?}` → comparison task/result | Auth; verify access/rights for each item, bounded count and size. |
| `GET /api/v1/notifications?cursor=` | — → notification DTOs/cursor | Auth; owner-only, safe payload fields. |
| `PATCH /api/v1/notifications/{id}` | `{readAt?}` → notification DTO | Auth + owner; restrict mutable fields. |

Notifications are a target contract only; no notification route handlers are implemented. The shared header therefore shows no fabricated notifications, unread count, or read state until these routes are available.
| `POST /api/v1/account/export` | `{format?}` → `202 {taskId}` | Auth + recent session confirmation where appropriate; rate-limited. |
| `POST /api/v1/account/deletion` | `{confirmation}` → `202 {taskId}` | Auth + step-up confirmation; idempotent; immediately restrict account and start async deletion workflow. |

Avoid creating every endpoint before corresponding product flows exist; route grouping is a target contract. For long model calls, prefer async 202, even if a fast path may return a cached result.

### Workspace search response contract

`GET /api/v1/search?q=<query>&types=<optional-csv>&cursor=<optional-opaque-cursor>` is the contract used by the global application header. Query text is trimmed, normalized, and limited to 200 characters; results are limited and paginated by the server. The endpoint authenticates the Supabase session and filters by the actor's authorized resources before ranking. The response uses the shared list envelope:

```json
{
  "data": [
    { "id": "resource-id", "type": "document", "title": "Resource title", "snippet": "A short authorized excerpt." }
  ],
  "page": { "nextCursor": null },
  "meta": { "requestId": "req_..." }
}
```

An empty `data` array means a successful search with no matches. The API handler is not implemented yet: the header reports an unavailable/error state for a missing service and never substitutes fixture or fabricated results. This response is a target contract, not an assertion that the endpoint is live.

### Personalized overview contract

`GET /api/v1/dashboard/overview` is the planned aggregated read for the protected Overview. It returns the shared success envelope with `data` containing `updates`, `feed`, `trendingTopics`, `recentResearch`, `documents`, `continueReading`, `continueListening`, `savedResources`, `monitoring`, and `activity` arrays. Each list uses the corresponding module DTOs and only includes resources the authenticated actor may read. Empty lists are valid; the API does not substitute development examples. This handler is not implemented. Development builds may render the explicitly labeled fictional dashboard fixtures; production builds render empty states until authorized live data is connected.

### Discover feed contract

`GET /api/v1/discover?q=&topic=&source=&from=&to=&sort=&relevance=&cursor=` is the authenticated Discover feed contract. `q` is trimmed and bounded to 200 characters; topic/source are bounded filters; dates are ISO calendar dates with `from <= to`; sort is `recent` or `relevance`; cursor is opaque and stable. The handler must scope personalized feed entries and save-state to the authenticated actor before filtering/ranking. It returns `{ data: Story[], page: { nextCursor }, meta: { requestId, relevanceControl? } }`. A story includes opaque `id`, `title`, optional `excerpt`, `sourceId`, `sourceName`, safe HTTPS `sourceUrl` and `articleUrl`, optional `topicId`/`topicName`, nullable publisher-provided `publishedAt`, `retrievedAt` kept distinct from publication time, and an optional service-provided `freshnessLabel`. The UI never derives freshness from dates. Missing publication dates remain null; absent freshness labels remain unavailable. Optional `savedItemId` identifies an existing user-owned save. Optional `relatedStories` may only be included when the backend has an explicit relationship/grouping result; entries may include source identity, canonical URLs, publication/retrieval dates and freshness label. The client displays them as related coverage and does not deduplicate or infer relationships or independent confirmation. Optional `meta.relevanceControl` has validated `min`, `max`, and `value` numbers; without it, no relevance slider is shown. This handler is not implemented, so the Discover UI presents its unavailable/error state and never substitutes example stories.

Saving a story uses the authenticated `POST /api/v1/library/saved-items` contract with `{ "resourceType": "article", "resourceId": "<story-id>" }` and returns the created saved-item DTO including its `id`. Removing a save uses `DELETE /api/v1/library/saved-items/{savedItemId}` and verifies owner/workspace access. Neither handler is implemented; the UI only updates after a successful server response and reports unavailable/error responses without optimistic persistence.

### Personal library and collections contract

The authenticated Personal Library reads `GET /api/v1/library?q=&type=&sort=&cursor=` with `type` in `article|research|document|topic` and `sort` in `recent|oldest|title`. It returns `{ data: { items, collections, capabilities: { createCollection } }, page: { nextCursor } }`. Saved-item summaries include opaque save and resource IDs, a backend-resolved title/optional description, `savedAt`, optional `collectionId`/`collectionName`, and advertised `actions: { move, remove }`. Collection summaries include `id`, `name`, `itemCount`, optional `updatedAt`, and advertised `actions: { rename }`. All resource summaries must be resolved only after the server authenticates the actor and authorizes the underlying target; the client sends no account identifier and derives internal routes only from the validated resource type and ID.

Collection details use `GET /api/v1/library/collections/{collectionId}?q=&type=&sort=&cursor=` and return `{ data: { collection, items, collections, capabilities }, page }`. Every item must belong to the requested collection and be visible to the authenticated actor. `POST /api/v1/library/collections` creates `{name}` and returns `201 {data: Collection}`; `PATCH /api/v1/library/collections/{collectionId}` renames with `{name}` and returns `{data: Collection}`. Moving a save uses `PATCH /api/v1/library/saved-items/{savedItemId}` with `{collectionId}` or `{collectionId:null}` and returns `{data: SavedItem}`; removing uses the saved-item `DELETE` and returns `204`. The backend must authorize each save and destination collection independently, enforce tenant isolation/RLS, and return a non-enumerating not-found response for foreign or inaccessible IDs. Mutation controls only render when advertised by the service and the UI updates only after a successful response. These are target contracts; the repository does not implement library handlers or persistence, so empty/loading/error states never fabricate saved resources.

### Digest contract

`GET /api/v1/digests?q=&topic=&source=&from=&to=&groupBy=&cursor=` is the authenticated personalized digest read. Filters are validated server-side and results are scoped to the current actor/workspace. `groupBy` is optional (`day` or `week`); when requested and supported, the server returns `{ data: { groups: [{ id, label, entries }] }, page: { nextCursor }, meta }` using server-provided group labels. Without groups, it returns `{ data: { entries: [...] }, page: { nextCursor }, meta }`; the client never creates date-based group labels or clusters itself. Entries contain a Discover Story DTO and optional `{ summary: { text, origin: "ai_generated"|"source_provided", generatedAt? }, keyPoints: { items, origin }, audioUrl? }`. AI-generated text and key points are explicitly marked and kept separate from original source links. Audio URLs must be short-lived, HTTPS, and authorized for the actor. Optional `savedItemId` is the actor's existing save. Optional related-story clusters must come from an explicit backend relationship result. No schedule, generation status, summary, cluster, or source date is inferred by the client. The handler is not implemented; Digest shows an unavailable state until real data is connected.

### Article reader contract

`GET /api/v1/articles/{id}` returns an actor-authorized article DTO with title, optional author/publisher, source and canonical URLs, nullable publisher-provided `publishedAt`, and separate `retrievedAt`. `content` is optional and can only be `{ kind: "authorized_full_text"|"permitted_excerpt", text }` after the server enforces rights and access policy. The client never fetches or reconstructs publisher content from an external URL. Optional summaries and key points carry explicit `origin`; optional AI explanation is explicitly generated; related stories must be returned by the service; `savedItemId` is scoped to the actor; optional `audioUrl` is an actor-authorized HTTPS playback URL. Missing content, summaries, dates and related stories remain clearly unavailable. Article and document readers link to the API-backed Notes & Highlights manager; no local-only annotation persistence is implied. Saving calls the documented saved-item API and only updates after success. Playback uses an available signed audio URL and does not initiate an audio-generation job. The article endpoint is not implemented; this reader shows an unavailable state until connected.

### Notes and highlights contract

`GET /api/v1/annotations?q=&kind=&resourceType=&collectionId=&sort=&cursor=` returns `{ data: { annotations, collections, capabilities }, page: { nextCursor } }`. Each annotation has an actor-owned `id`, `kind: note|highlight`, optional title, personal body, optional exact `highlightedText`, authorized resource `{ type: article|document, id, title }`, optional canonical `sourceReference: { pageNumber?, pageReference?, locator? }`, optional collection identity, timestamps, and advertised `{ edit, delete, move }` actions. The service must preserve provided source/page references as returned; clients display but never synthesize them. Resource-picker search uses `GET /api/v1/annotations/resources?q=&type=&id=&cursor=` and returns only source records the actor is currently allowed to read.

Creation uses `POST /api/v1/annotations` with a note/highlight kind, bounded content, a selected resource, optional explicit source locator/page, and optional collection. The server authorizes the resource and destination collection, returns a persisted annotation only after commit, and supplies canonical references. `PATCH /api/v1/annotations/{annotationId}` supports permitted title/body edits or collection association; it must not silently change the underlying resource, highlighted excerpt, or source/page reference. `DELETE` removes only the owner-scoped annotation and returns `204`. Search and filters are applied after actor authorization. Existing Supabase integration in this repository provides session authentication only; no annotation table, database migration, or handler exists, so the manager shows an unavailable state until the authenticated API/persistence layer is implemented. Drafts remain in component memory only and are never described as synchronized.

### Research dashboard and task contract

`GET /api/v1/research?q=&status=&from=&to=&cursor=` returns `{ data: ResearchTask[], page: { nextCursor }, meta }`. Each task includes `id`, `question`, `status`, `createdAt`, and optional `projectName`; results are filtered and counted only after owner/workspace authorization. Lifecycle statuses are `submitted`, `queued`, `running`, `retrieving_sources`, `analyzing_evidence`, `preparing_report`, `completed`, `failed`, and `cancelled`. Existing deployments may also return `searching`, `analyzing`, `synthesizing`, or `completed_with_limitations`; the client maps these to their corresponding lifecycle labels. Empty `data` is a successful empty history.

`POST /api/v1/research` accepts exactly `{ question, projectId?, scope?, depth? }`. `question` is trimmed and 20–2,000 characters. `projectId` is an optional opaque ID checked for actor/workspace access. Optional `scope` supports `topic` (trimmed, at most 120 characters), `resourceTypes` (unique values from `web` and `academic`), ISO calendar dates `since` and `until` (`since <= until`); empty scope properties are omitted. `depth` is `quick`, `standard`, or `detailed` (default `standard`). A successful submission returns HTTP `202` with `taskId` and `status: "queued"`, either directly or in the shared `{ data, meta }` envelope. `GET /api/v1/research/{taskId}` returns `{ data: { id, status, progress?, failure?, report?, actions? } }`. `progress` is optional and may include `stage` and/or a numeric `percent` from 0 through 100; omit values the service cannot report. `failure` may include a safe, user-facing `message`. `report` is present only when the service completes and may include summary, source citations, and limitations. Optional `actions: { retry?: boolean, cancel?: boolean }` advertises actions currently allowed for this task; the client must not infer action availability from status. `POST /api/v1/research/{taskId}/retry` is available only when `actions.retry` is true and returns HTTP `202` or `200` with `{ data: { id, status, ... } }`. `POST /api/v1/research/{taskId}/cancel` is available only when `actions.cancel` is true, accepts an optional `{ reason }`, and returns HTTP `202` or `200` with `{ data: { id, status, ... } }`; cancellation is cooperative. The client polls task detail every five seconds only while the returned state is nonterminal, renders progress only when returned by the service, and retains task IDs in tab-scoped browser storage so polling can resume after navigation. Failed validation returns field errors without creating a task. Authorization, quotas, idempotency and async execution are enforced server-side. None of the research handlers are implemented in this repository; the page shows explicit unavailable/error states until they are connected and never invents task progress or completed research.

### Research report DTO

Completed task detail may include `data.question` and `data.report`. The report supports `question`, `executiveSummary` (or legacy `summary`), `mainFindings` (or legacy `claims` with `text`, optional `evidenceStatus`, and `sourceIds`), `sections`, `evidence`, `sources`, `limitations`, and `exports`. A finding has `title`, `finding`, optional `evidence`, `interpretation`, `confidence: { level, explanation? }`, `uncertainty: string[]`, `conflictingEvidence: [{ statement, sourceIds }]`, and `sourceIds`. A section has `title`, `content`, and `sourceIds`. Evidence records have `statement`, `kind: supporting|conflicting|context`, optional `interpretation`, and `sourceIds`. Source records have unique `id`, `title`, HTTPS `url`, optional `publisher`, publisher-provided `publishedAt`, and a separate `retrievedAt`; older task responses may return `sources` beside `report` in `data`. Every displayed source reference must resolve to one of these returned source records; unresolved IDs are omitted and reported, never converted into fabricated links. Confidence, uncertainty and dates are shown only when supplied; missing publication/retrieval dates are labeled unavailable, never substituted for one another. Missing limitations or uncertainty are explicitly described as unreported, not absent. Exports are optional `{ format: pdf|markdown|docx, label?, url }` records; expose an option only for a supported format and a valid HTTPS URL or same-origin research export route. The follow-up control opens the user's question field for a separate submission through the normal research create contract; the client does not imply backend linkage to the completed report. These are target DTO contracts; none of the research handlers are implemented here.

### Verify workspace contract

`POST /api/v1/verify` accepts `{ claim }` and returns `202 { data: { taskId, status: "queued" } }` only after the authenticated service accepts an actor-scoped task. `GET /api/v1/verify/{taskId}` returns the owner-authorized task `{ data: { id, claim, status, result?, failure? } }`. Status is `queued|running|completed|completed_with_limitations|failed|cancelled`; active tasks may be polled, but acceptance is never presented as a result. A completed `result` may contain `assessment: supported|disputed|mixed|insufficient_information`, optional `summary`, evidence records `{ kind: supporting|conflicting|insufficient|context, statement, quality?, sourceIds? }`, source records `{ id, title, url, publisher?, publishedAt?, retrievedAt?, quality?, qualityMethod? }`, `uncertainty: string[]`, and `limitations: string[]`. Source links require valid HTTPS URLs; every evidence reference must resolve to a returned source ID or be omitted and reported. Publication and retrieval dates are separate and are shown as unavailable when not supplied. Evidence/source quality, assessment and limitations are shown only when supplied. Assessments describe the returned evidence and are not guarantees of truth; the client does not invent sources, confidence scores, or a verdict when no assessment is returned.

Optional verification history uses `GET /api/v1/verify?cursor=` → `{ data: { items: [{ id, claim, status, createdAt }] }, page: { nextCursor } }`. History is displayed only from this authenticated response. This repository implements the Verify workspace client contract only; no verification submission, task, source-search, or history handlers/provider are present. Missing endpoints are reported as unavailable, and no local/fabricated verification is substituted.

### Translate workspace contract

`GET /api/v1/translate/capabilities` returns `{ data: { enabled, languages: [{ code, label }], autoDetect, simplificationStyles: [{ code, label }], maxInputCharacters } }`. Language and simplification options are shown only when returned by the authenticated service. Automatic source detection is offered only when `autoDetect` is true; otherwise the user selects a supported source language. The endpoint and its values are authoritative, and the client does not maintain a guessed provider-language catalog.

`POST /api/v1/translate` accepts `{ text, sourceLanguage, targetLanguage, mode, style? }`, where source language is a returned language code or `auto` when detection is enabled, target language is a returned code, mode is `translate|simplify`, and style is a returned simplification style for simplify mode. Text is bounded by the advertised `maxInputCharacters`. A synchronous success returns `200 { data: { mode, output, sourceLanguage?, targetLanguage, style? } }`; an asynchronous service may return `202 { data: { taskId, status: queued|running } }`, polled via `GET /api/v1/translate/{taskId}` until a real result or safe failure is returned. The UI keeps the submitted original text separate and labels translation vs simplification output; it never substitutes a local translation. These are target contracts only: this repository has no translation capability, task, handler, or provider implementation, so the workspace disables processing and reports unavailable until connected.

### Personal workspace and projects contract

`GET /api/v1/workspaces/personal` returns only the current actor's personal workspace as `{ data: { workspace: { id, name, type: "personal", description?, actions: { createProject } }, projects: ProjectSummary[], activity?: Activity[] } }`. A project summary contains `{ id, name, description?, updatedAt?, actions: { edit, delete } }`. Team and organization workspaces are not included or implied by this route. The client exposes create/edit/delete controls only when the corresponding server-returned action permits them.

`POST /api/v1/workspaces/{workspaceId}/projects` accepts `{ name, description? }` and returns `201 { data: { project: ProjectSummary } }`. Project details use `GET /api/v1/workspaces/{workspaceId}/projects/{projectId}` → `{ data: { project: ProjectSummary & { createdAt?, relatedResearch?: Resource[], relatedDocuments?: Resource[], savedResources?: SavedResource[], activity? } } }`. Related resource DTOs may be returned only when they belong to or are authorized for the project owner; saved-resource references include a known resource type and ID, not a client-supplied URL. `PATCH` uses `{ name, description|null }` and returns `{ data: { project: ProjectSummary } }`; deletion returns `204` only after commit. Related documents/resources are not deleted when a project is removed.

The personal workspace and project CRUD handlers derive the actor from the authenticated server session and query through the user's Supabase client. `supabase/migrations/20261211170000_personal_workspaces_and_projects.sql` creates owner-scoped tables, provisions one personal workspace for new and existing accounts, and enables RLS for all project CRUD. Apply this migration to the configured Supabase database before using the feature. Opaque IDs are never authorization; each route checks the authenticated owner and workspace/project relationship. Mutations also require a same-origin `Origin` header.

Research/document/saved-resource relation tables and activity persistence do not exist in this repository. The project detail response omits those collections until real authorized source tables are connected; the UI labels them unavailable rather than showing fabricated empty relationships or activity. Project deletion cascades only to project records, not to independent resources. Team and organization collaboration is not implemented or exposed by this personal workspace experience.

### Documents dashboard and upload contract

`GET /api/v1/documents/capabilities` returns `{ data: { maxFileSizeBytes, duplicateBehavior, formats: [{ mimeType, extensions, label? }] } }`. Capabilities must reflect currently enabled parsers and configured limits; architecture plans or file extensions alone are not evidence of support. `duplicateBehavior` is `reject` or `reuse`. `GET /api/v1/documents?q=&status=&mimeType=&cursor=` returns only actor-authorized metadata `{ id, name, mimeType, sizeBytes, status, createdAt, progress?, failure?, actions? }`, with cursor pagination. Status is one of `awaiting_upload`, `uploaded`, `queued`, `processing`, `ready`, `failed`, `delete_requested`, or `deleted`. Progress is optional and only present when the processor reports it. Per-document `actions: { retry, remove }` advertises available operations; the client does not infer them from status. Responses never contain storage keys or public object URLs.

Upload initialization accepts `{ name, mime, size }` and returns HTTP `201` `{ data: { id, uploadToken, upload: { method: "PUT", url, headers, expiresAt } } }`. The URL must be a short-lived grant for one server-generated object key in private/quarantine storage, and headers are only those required by that storage grant. The browser uses the grant without application credentials, then calls `POST /api/v1/documents/{id}/complete-upload` with `{ uploadToken }`. The server verifies actor/object ownership, actual byte count, checksum, signature, MIME, limits and duplicate policy before returning `202 { data: { id, status } }`. When duplicate content is discovered, the service may return `409 { error: { code: "DUPLICATE_DOCUMENT", existingDocumentId? } }` for `reject`, or `200 { data: { id, status, duplicate: true } }` for `reuse`; any quarantined duplicate must be removed. A confirmed duplicate is not reported as a new upload. Retry uses `POST /api/v1/documents/{id}/retry` only when advertised and returns `200/202 { data: { id, status } }`. Removal returns `204` only when complete, or `202 { data: { id, status: "delete_requested" } }`; retain the list entry until completion is confirmed. Upload byte progress may be shown from actual browser transfer events; processing progress/status must come from the service. All originals and derived data remain private with owner/workspace authorization and storage RLS. These are target contracts: this repository has no document endpoints, parser capabilities, upload signer, or configured Storage bucket, so the dashboard does not assume formats or claim uploads work until those services are connected.

The viewer response is `GET /api/v1/documents/{id}/viewer?page=N` → `{ data: { document: { id, name, mimeType, sizeBytes, status, createdAt, failure? }, viewer: { type: "pdf"|"text"|"unsupported", pageNumber, pageCount, pageReference?, text?, contentUrl?, unsupportedReason? }, capabilities: { zoom, fitToWidth, search, textSelection, download }, downloadUrl?, download? } }`. Return one extracted-text page per request; never send all pages of a large document in one response. `type: "pdf"` requires the authenticated same-origin `contentUrl` `/api/v1/documents/{id}/content`, which must enforce owner/workspace authorization and byte-range access on every request. The client uses PDF.js with its worker bundled locally, renders one page at a time, and disables annotation actions. Text-layer selection, zoom and fit-to-width are exposed only when their corresponding capabilities are true. `type: "unsupported"` includes a safe user-facing reason and does not enable preview controls. Search returns `{ data: { matches: [{ pageNumber, pageReference?, snippet }] } }`; only bounded service-provided snippets and page locators are rendered, and selecting a result fetches that page through the authorized viewer route. `downloadUrl` and `download.filename` are returned only when `capabilities.download` is true; the URL is a short-lived owner-scoped signed download or an authorized same-origin route. The client never infers download permission from document status or preview permission. A missing/empty page text is valid and shown as empty content; denied or missing document access uses a non-enumerating unavailable response. These viewer endpoints are contracts only; no document retrieval handlers or private bucket are configured in this repository.

### Document chat contract

Document chat is scoped by the route document ID for every capability, history, message, stream, task, and retry request. `GET /api/v1/documents/{id}/chat` returns `{ data: { documentId, capabilities: { enabled, history, streaming, disabledReason? }, conversations? } }`; if `history` is true, `conversations` is required and contains only authorized `{ id, title, updatedAt }` summaries. `GET .../chat/{conversationId}` returns `{ data: { documentId, conversationId, messages: [...] } }`. Each message is `{ id, role: user|assistant, content, citations? }`; citations are `{ documentId, page|pageNumber, pageReference?, excerpt?, chunkId? }` and must resolve to a page locator/chunk of this exact document. Clients omit mismatched or malformed references rather than inventing page citations. `POST .../chat` accepts `{ message, conversationId?, clientRequestId }` with a matching `Idempotency-Key`; message length is bounded to 4,000 characters. Synchronous answers return `{ data: { documentId, conversationId, assistantMessage } }`. When streaming is advertised, `Accept: text/event-stream` may return SSE events `start { conversationId }`, `delta { text }`, `citations { citations }`, `done { conversationId, messageId }`, or `error { code }`. Async implementations may return `202 { data: { documentId, conversationId, taskId, status: queued|running } }`, polled through the task route until completed/failed/cancelled; retry is shown only when task state advertises it. Retrieved content is bounded, delimited as untrusted document text, and restricted to the selected document; if retrieval finds no support, the assistant must say so. These are target contracts only: the document chat GET/POST, history, streaming, task, and retry handlers are not implemented in this repository.

### Global assistant contract

`GET /api/v1/assistant/capabilities` returns `{ data: { capabilities: { enabled, streaming }, contexts: [{ type, label }] } }`. Only contexts and streaming modes advertised by this authenticated endpoint are selectable. `GET /api/v1/assistant/conversations?q=&cursor=` returns actor-owned `{ data: ConversationSummary[], page: { nextCursor } }`; details are fetched from `GET /api/v1/assistant/conversations/{id}` as `{ data: { id, title, updatedAt, contextType, contextRefs, messages } }`. Conversation and message DTOs never include provider credentials or client-selectable secret/model configuration.

`POST /api/v1/assistant/conversations` accepts an advertised `contextType` and optional authorized context refs and returns `201` with an empty conversation. Each message uses `POST /api/v1/assistant/conversations/{id}/messages` with `{ content, contextType, contextRefs, clientRequestId }`, bounded content, and the matching `Idempotency-Key`. A synchronous response is `200 { data: { conversationId, assistantMessage } }`; citations are server-resolved `{ resourceType, resourceId, title, excerpt?, pageNumber?, pageReference?, locator? }`, and follow-up prompts are optional service output. Invalid or unauthorized context/citations must be rejected by the service. If streaming is advertised, SSE uses `delta { text }`, optional `citations { citations }`, optional `followups { prompts }`, `done { conversationId, messageId, citations?, followUpPrompts? }`, or safe `error { code }`. Async implementations may return `202 { data: { taskId, conversationId, status } }`, polled at `/api/v1/assistant/tasks/{taskId}?conversationId=...`; retry is offered only when `actions.retry` is true and uses the same client request ID/idempotency key.

Authorized document attachment candidates come only from `GET /api/v1/documents?q=&status=ready&cursor=` and are sent as context refs; the assistant service must reauthorize every ref on create and message requests. Ownership for conversations, tasks, citations, and attachments is derived from the authenticated server session, never a client-supplied user ID. Provider keys stay in server-side configuration/secret storage and provider calls happen only in the server adapter; provider errors are normalized and secrets/content are redacted. This repository has no assistant/provider handlers, conversation persistence, or provider credentials configured, so its UI displays no AI answer until a real endpoint returns one.

### Listen and audio contract

`GET /api/v1/audio/library?q=&cursor=` returns `{ data: { items, recentlyPlayed, continueListening, capabilities: { queue, playbackRates } }, page }`. Every listed item is playable/authorized and includes an opaque audio `id`, ready `status`, short-lived HTTPS `audioUrl`, title, resource `{type,id,title}`, optional duration/resume position, optional actual transcript, optional last-played timestamp, and item playback capabilities. Unsupported, generating, expired, missing, or unauthorized audio is omitted and has no play control. `continueListening` contains only valid, incomplete server-persisted positions. Queue support and playback rates (including normal `1x`) are advertised by the service; the client may keep an in-session queue only when queue is supported. Transcript UI appears only for a returned transcript. Playback uses native browser media and handles autoplay denial, expired URLs, codec/network errors, and missing seek metadata without claiming playback success.

The app-level `AudioProvider` keeps the active player across product routes, exposes actual `HTMLAudioElement` play/pause/seek/progress state, and uses optional server-provided resume positions. It periodically and on pause/end writes progress with `PUT /api/v1/audio/history/{audioId}`; the server derives the actor from the authenticated session and persists only after verifying audio ownership. If progress persistence fails, the player reports that resume may not be saved. Existing article/Digest audio links may use signed URLs but do not claim resumable history unless they include an audio asset ID. Audio library, recent-history, progress, and generated-audio handlers are not implemented in this repository; Listen displays an unavailable state rather than example assets or fabricated playback.

### Topic details and source directory contracts

`GET /api/v1/topics/{topicId}?q=&source=&from=&to=&sort=&cursor=` returns `{ data: { topic, stories, relatedTopics }, page: { nextCursor }, meta }`. Topic includes opaque `id`, `name`, nullable `description`, current actor's `followed` state, and optional monitoring status/frequency/next-check metadata. Related topics have IDs and names used for internal navigation. Story DTOs use the Discover provenance/date contract; date, source, query and sort filters are applied server-side. `POST /api/v1/topics/{topicId}/follow` returns `{ data: { followed: true } }`; `DELETE` on that path removes only the current actor's follow. These handlers are not implemented; the UI reports unavailable state and does not fake follow persistence.

`GET /api/v1/sources?q=&type=&cursor=` returns paginated sources with opaque `id`, `name`, optional `type`, `domain`, identifying information and HTTPS homepage URL, optional reliability metadata `{ label, value, methodology, assessedAt }`, and recent authorized Story DTOs. Reliability values and methodology are shown verbatim only when the catalog supplies them; absence remains explicit, and the UI makes no independent credibility claim. Directory search/type filters and cursor pagination are applied by the server. This handler is not implemented; the source directory displays an unavailable state rather than fictional sources. Topic, source, follow, and content queries must scope actor-specific follow/monitoring/feed data to the authenticated user while returning only public catalog fields for shared sources.

### Notification center contract

`GET /api/v1/notifications?cursor=<optional-opaque-cursor>` returns an authenticated user's own notification list using the shared list envelope. Each item contains an opaque `id`, stable `type`, `title`, safe `body`, `createdAt`, and nullable `readAt`; it must not include data the user cannot access. `PATCH /api/v1/notifications/{id}` accepts only `{ "readAt": "<ISO-8601 timestamp>" }` or `null` and verifies ownership before updating. Neither handler is implemented. The application header therefore presents an unavailable status and does not invent notification counts, entries, or read states.

### Alerts and monitoring contract

`GET /api/v1/alerts` returns the authenticated actor's monitoring configuration as `{ data: { alerts, capabilities, preferences } }`. Capabilities are authoritative: `{ create, topic, keywords, sourceFilters: [{ id, label }], schedules: [{ id, label }], history, notificationPreferences }`. A create/edit form exposes topic or keyword fields, source filters and schedules only when returned by this response. `alerts` contains only actor-authorized records `{ id, name, status: active|paused|pending|failed|disabled, topic?, keywords?, sourceIds?, scheduleId?, nextRunAt?, actions: { edit, pause, resume, delete }, history? }`. `history` entries are service-reported `{ id, occurredAt, message }`; schedule labels, next-run timestamps and statuses are never inferred. `preferences` contains returned notification settings `{ id, label, enabled, editable }`; unsupported or non-editable delivery channels are not offered as controls.

Creation uses `POST /api/v1/alerts` with `{ name, topic?, keywords?, sourceIds?, scheduleId? }` and returns `201 { data: { alert } }`. Editing and pause/resume use `PATCH /api/v1/alerts/{alertId}` with only changed supported fields; the server returns `{ data: { alert } }` after commit. Each alert's returned `actions` control whether edit, pause, resume or delete is shown. Delete uses `DELETE /api/v1/alerts/{alertId}` and removes the item from the client only after `204`. Notification preferences use `PATCH /api/v1/alerts/preferences` with `{ preferences: [{ id, enabled }] }`; the backend revalidates actor ownership and editability and returns `{ data: { preferences } }`. All routes derive actor/workspace authority from the authenticated session, validate topic/keyword/source/schedule IDs and recurrence limits server-side, and report scheduler or delivery failures without claiming a check or notification occurred.

This repository has no alert, monitoring scheduler, history, or preference handlers. The Alerts client therefore requires `GET /api/v1/alerts` to return actual configuration before showing alerts or mutation controls. A missing service is explicitly reported as unavailable, with no fictional monitoring status, source list, schedule, history, or notification preferences.

### Representative contracts

Task creation request:

```json
{
  "question": "How have grid-scale battery costs changed, and what evidence explains the change?",
  "projectId": "8d8b0d13-3d53-4f45-97a7-5f2fa77d1ea2",
  "scope": { "resourceTypes": ["web", "academic"], "since": "2022-01-01" },
  "depth": "standard"
}
```

Accepted response:

```json
{
  "data": {
    "taskId": "b7a61b5e-29b4-4fe6-b865-cd815d4dc81f",
    "status": "queued",
    "statusUrl": "/api/v1/research/b7a61b5e-29b4-4fe6-b865-cd815d4dc81f"
  },
  "meta": { "requestId": "req_..." }
}
```

Task result response (partial fields shown):

```json
{
  "data": {
    "taskId": "b7a61b5e-29b4-4fe6-b865-cd815d4dc81f",
    "status": "completed_with_limitations",
    "progress": { "stage": "completed", "percent": 100 },
    "report": {
      "summary": "...",
      "limitations": ["Some source data was unavailable."],
      "claims": [{ "text": "...", "evidenceStatus": "mixed", "sourceIds": ["51f126db-fadb-4ac8-9274-5b80a886789a"] }]
    },
    "sources": [{ "id": "51f126db-fadb-4ac8-9274-5b80a886789a", "title": "...", "publisher": "...", "url": "https://example.org/...", "publishedAt": null, "retrievedAt": "2026-12-10T18:00:00Z" }]
  },
  "meta": { "requestId": "req_..." }
}
```

Document upload initiation returns only an opaque document ID, exact object-scoped short-lived upload instructions, allowed size and expiry; the client then calls `complete-upload`. Never return a service-role key or permit arbitrary object paths. Document chat responses include citations such as `{documentId,page:12,chunkId:"..."}` that are resolved and authorized server-side before rendering. Assistant/verification source records expose only the minimum metadata and excerpts allowed by content rights.

All IDs in examples are illustrative. Real endpoints must apply configured maximums, actor/workspace authorization, idempotency, and current provider/source policies. Internal job executor and webhook endpoints are not product APIs and must not be included in public developer documentation.

## 4. Server Actions

Use Server Actions for tightly coupled form mutations such as preferences or simple saves, not as a security bypass. Each action calls the same validated application command as the corresponding route where both exist. Revalidate only affected paths/tags after successful mutation. Do not pass trusted user IDs, workspace roles, quotas or provider choices from the browser. Do not put unbounded uploads, long research or provider streams inside actions.

## 5. DTO and validation guidance

- IDs are opaque UUID strings validated as UUID; timestamps ISO-8601 UTC; language codes validated against supported set; text sizes bounded by feature.
- Use discriminated unions for resource type, job type, provider capabilities and evidence state. Reject unknown state transitions; never accept arbitrary provider/model IDs as unrestricted input.
- Upload: validate extension allowlist, claimed MIME, sniffed signature, size, checksum, page count/decompression limits and ownership. Client MIME is advisory only.
- Search query is length-bounded and normalized; escape FTS syntax or use safe query builder. Reject deep offsets; cap date ranges and page size.
- Error normalization maps internal domain/provider errors to stable safe codes. Include correlation ID in logs and response; redact user content.

## 6. Rate limits and quotas

Central policy, configuration-driven by actor, route class, feature and plan. Protect login/reset, URL fetch, AI calls, upload, search, alerts and expensive job submissions separately. Apply per-account and global provider limits. A DB-backed lightweight fixed/sliding window can be initial if concurrency is safe; never claim distributed atomicity without testing. Supabase/edge limits may be used as an additional layer. Reserve quota before expensive work, settle actual usage after provider response, release reservations on failures where no billable work occurred, and reconcile provider-reported cost. 429 includes retry guidance but no quota internals that enable abuse.
