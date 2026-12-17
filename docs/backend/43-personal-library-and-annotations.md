# Personal Library, Search, And Annotations

## Enabled Records

The current frontend contract is connected only for data that exists in the private storage schema: processed, owner-authorized documents. Collections are personal to the authenticated account. Saved items and notes/highlights refer to a document asset in `ready` state. Article, research, and topic resource types return `RESOURCE_TYPE_UNAVAILABLE`; they are not synthesized or accepted as orphan IDs.

## Routes

- `GET /api/v1/search?q=&cursor=` performs owner-scoped full-text search through ready document sections only when `DOCUMENT_SEARCH_ENABLED=true`. It returns `503 SEARCH_UNAVAILABLE` by default until extraction workers and indexing are verified. Enabled responses include `meta.completeness: "partial"`, available types, and unavailable types. The UI repeats the partial-coverage notice.
- `GET /api/v1/library` and `GET /api/v1/library/collections/{id}` list real saved documents and collections using the frontend's opaque cursor and DTO shapes.
- `POST /api/v1/library/collections` and `PATCH /api/v1/library/collections/{id}` create and rename owner-scoped collections.
- `POST /api/v1/library/saved-items` accepts only a ready document. `PATCH/DELETE /api/v1/library/saved-items/{id}` move/remove a saved document within the caller's account.
- `GET /api/v1/annotations` and `GET /api/v1/annotations/resources` list persisted annotations and searchable ready documents. Article filters return an unavailable response until a source/article service exists.
- `POST /api/v1/annotations` creates user-authored notes/highlights on ready documents. `PATCH/DELETE /api/v1/annotations/{id}` edit, move, or remove owner records.

Private reads use `Cache-Control: private, no-store`; writes require the same-origin `Origin` header and a verified Supabase server session. Database RLS checks `auth.uid()` and document readiness on the resource row. Collection foreign keys include the owner ID. Errors do not become successful empty lists.

## Search Safety

Search is full-text over document sections and returns one document result with a bounded snippet. The SQL search function runs under the caller's authorization context and joins only ready document assets owned by that caller. Cursor ordering uses the latest matched section and asset ID. No article text, research report, topic, external feed, or cross-user extraction is returned.

## Data And Tests

Migration `20261216110000_personal_library_and_annotations.sql` adds owner-scoped collections, saved document references, and annotation records. The private storage migration supplies searchable extracted sections. `backend/tests/integration/storage-migration.test.ts` exercises owner isolation and persistence in PGlite; `src/app/api/v1/personal-knowledge.routes.test.ts` checks route DTOs, mutations, resource restrictions, and partial search coverage. Frontend component tests cover loading, empty, unavailable, and error paths.

## Limitations

The Supabase project configuration and migration application are not verified against a live environment. The existing frontend document upload/view workflow is not connected to the new backend storage worker. Until ready document assets exist through a verified deployment, these endpoints return real empty or unavailable outcomes. External news/research providers, project associations, and a separate activity/login history are not included.
