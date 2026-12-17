# Data Ingestion Architecture

## Status and Boundaries

The code under `backend/src/providers/` is an adapter/runtime foundation only. There are no provider adapters, ingestion routes, schedulers, workers, persistence tables, or production registrations. `providerRegistry` is intentionally empty. Do not fetch a source until its verification and rights review is approved in `docs/backend/29-provider-verification.md`.

The boundary is:

```text
approved scheduler/task
  -> provider adapter (query validation and provider pagination)
  -> HTTPS allowlisted transport (timeout, rate gate, retry, circuit, response bound)
  -> raw provider response validation
  -> canonical normalization and license gate
  -> DOI/URL/provider-id/hash duplicate candidate lookup
  -> persist source record and provenance (not currently implemented)
  -> optional licensed-content processing / later AI task
```

Search or discovery metadata is not full text. GDELT article results, RSS descriptions, Crossref metadata, OpenAlex OA locations, and article links must not be treated as article reproduction rights. If full text cannot be positively verified as usable, store only permitted metadata and return the publisher's original URL.

## Adapter Contract

`ProviderAdapter` in `backend/src/providers/provider-types.ts` requires:

- `healthCheck(context)` returns a validated health result.
- `search(query, context)` returns provider records and an adapter-defined `nextCursor`.
- `fetchById(recordId, context)` returns a validated single record or `null`.
- `normalize(record, context)` maps the provider-specific shape into the canonical schema.
- Optional `getUsage(context)` returns a validated usage/quota snapshot or is unsupported (`null`).
- Zod schemas validate query, provider record ID, raw records, page shape, health/usage, and canonical output. Do not weaken schema validation to silently drop malformed source records.

Provider adapters own request/response-specific schemas, exact provider pagination, endpoint URL construction, and date semantics. A generic cursor does not imply all providers share one paging mechanism. Keep provider credentials server-side; never embed them in public URLs when a header is supported, and never log them.

## Request Policy

`ProviderHttpClient` currently enforces HTTPS, exact hostname allowlists, no URL userinfo, manual redirects, request deadlines, maximum response bytes, a per-client minimum request interval, retries capped at five (runtime defaults to two), exponential backoff with jitter, bounded `Retry-After`, 429/5xx handling, a circuit breaker, structured safe logs, and identical-GET coalescing. It keys cache/coalescing by method, URL and a hash of relevant auth/accept headers. Redirects are not followed to avoid allowing a provider response to escape the host allowlist.

Conditional requests use cached `ETag` and `Last-Modified` values through `If-None-Match` and `If-Modified-Since`; a valid 304 reuses the previous representation. TTL is registration/provider-specific. Responses with `private`, `no-cache`, `no-store`, or `Set-Cookie` are not cached. The process-local HTTP response cache now defaults to at most 64 least-recently-used entries (configurable), in addition to each response's byte cap and TTL. It is neither durable nor shared between instances; no cache hit claim should be made without observed logs/metrics.

This is not a stale-while-revalidate implementation. Expired content is revalidated synchronously; do not serve stale licensed or time-sensitive records without a separate source- and task-specific policy. Provider rate limits should be set conservatively below the documented limit; unpublished limits remain a manual approval gate. A local per-process rate gate is not a distributed quota coordinator, so multi-instance deployments need a shared coordinator or conservative per-instance budget before scaling out.

## Pagination and Incremental Ingestion

- Validate caller query/cursor before any network request.
- Fetch one bounded page at a time; emit the provider cursor unchanged only after validation and normalization succeeds.
- Apply provider-specific maximum page size. Reject cursors over the framework limit; never allow a caller to inject arbitrary URLs into pagination.
- Stop on null/repeated cursor, configured task page limit, deadline, quota threshold, or cancellation. Persist a checkpoint only after records in that page are safely committed.
- For feeds, use conditional GET and provider/item publication identifiers; an RSS `ttl` is guidance, not necessarily a contractual quota. Avoid scraping article pages for additional text.
- For a source with update/version markers, fetch only unseen or changed records. Preserve old versions and their provenance; do not overwrite an original source record in place without a version history.
- For one-time source discoveries, persist retrieval time and source cursor so retries resume rather than replay all pages.

No general ingestion database schema or checkpoint store exists yet. Do not represent this sequence as durable or exactly-once. On a later persistence implementation, use idempotent writes keyed by provider ID + provider record ID and a transaction/outbox/checkpoint pattern appropriate to the database.

## Duplicate Handling and AI Spend

`deduplication.ts` computes identity candidates from normalized DOI, canonical URL, provider external record ID, and normalized content hash. Title similarity alone is not an identity. A changed hash for the same source identity is a new version. Hashes are deterministic comparison aids, not proof that separate publishers own the same record.

Every provider publisher record remains independently addressable. Duplicate detection may link records or suppress redundant downstream AI work, but it must not delete/merge the original source records or erase publisher attribution. Event clustering is a separate future relation and never substitutes for record deduplication. Deduplicate and check `sourceVersion` before invoking any AI summarization; no AI processing is implemented here.

## Observability and Failure Behavior

Transport logs provider ID, allowlisted operation, HTTP status, attempt count, elapsed milliseconds, cache hit/coalesced flags, normalized error kind, retry delay, and circuit state via Pino. It excludes request URLs, query values, response bodies, credentials, and article content. `healthCheck` reports only healthy/unhealthy plus provider ID and check time. Do not expose provider secrets, raw errors, upstream bodies, or infrastructure detail to clients.

Current logs are not a metrics backend: request totals, quota usage, pagination progress, records accepted/rejected, duplicate count, bytes, cache size/hit rate, cost, and last-success gauges still need measurement if ingestion is deployed. Alert on sustained 429/5xx/timeouts, schema drift, circuit-open duration, excessive cache evictions, and stalled checkpoints. Retries are bounded; after exhaustion return a normalized provider error and keep prior committed records intact.

## License Gate and Content Behavior

Before retrieving full text, require record-level rights for the exact operation (store, display, summarize) and a valid attribution rule. The runtime's `mayUseFullText` requires `fullTextStatus=available`, approved review, a licence identifier/URL, and an explicit per-use permission. Unknown/absent terms deny use. Do not follow paywalls, CAPTCHAs or access controls. Do not infer retention from endpoint availability or an OA flag.

If the license disallows a use or is unknown, mark `fullTextStatus=unavailable` or `link_only`, leave `fullTextUrl` null unless an authorized source URL exists, preserve permitted source metadata, and link to the publisher's original URL. Do not silently summarize only metadata as if it were a full-text summary; label the result as metadata-only.

## Resource and Deployment Limits

Provider calls are network I/O but may return large or numerous records. Keep page size, response bytes, timeouts, retries, task duration, per-source interval, and concurrent tasks bounded. Do not run unbounded ingestion or CPU-heavy parsing inside the API request path or on the B1 API worker. The current cache bound does not bound all process memory, in-flight task count, response-normalization allocations, or database connections; measure these before enabling adapters. A separate worker/queue remains subject to the approved architecture in `docs/backend/14-queue-and-worker-decision.md` and explicit owner approval.
