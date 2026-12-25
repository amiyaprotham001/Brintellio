# Storage, Data, Search and Cache Decision

> **Host selection superseded (2026-12-23):** Azure Linux VM is the selected backend host instead of App Service B1. Supabase PostgreSQL/Storage decisions below remain current subject to their validation gates.

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
Provider roles are decided for the design; integrations and current terms remain gated. Implementation status: NOT STARTED. No storage service or cache was configured.

## Canonical Ownership

- **Identity:** Supabase Auth.
- **Business data and schema:** Supabase PostgreSQL.
- **Object metadata:** PostgreSQL row records owner/workspace, resource relation, provider, bucket/container, opaque object key, checksum, validated media type, byte count, lifecycle, and permissions. Do not store documents/audio binary in Postgres rows.
- **Migrations:** only reviewed SQL in existing `supabase/migrations/`. Neither frontend nor `/backend` owns a competing Prisma/Drizzle migration directory. Application startup never applies migrations.
- **Workload:** Azure Linux VM is stateless API and bounded worker compute, not another database/object store. VM size and workload fit are not yet approved or measured.

## Storage Provider Roles

| Provider | Role | Security and privacy boundary | Decision / cost evidence |
|---|---|---|---|
| Supabase Storage | Initial option for private user documents, private derived outputs/audio and other owner-controlled objects where suitable. | Private buckets; RLS on `storage.objects` checks exact user/workspace ownership and operation. Backend authorizes exact object before issuing short-lived upload/download grant. Client uploads to a random scoped path; server finalizes metadata/checksum and validates real content. Signed URLs are bearer capabilities and remain usable until expiry; keep short-lived, never log/share broadly, and do not put sensitive document text in keys. Public bucket is prohibited for user-private content. | Fits canonical Supabase Auth/Postgres/RLS model and adds no separate storage vendor. Actual Supabase plan quotas, egress/transform charges, region, bucket configuration and current availability not inspected; verify before upload launch. |
| Cloudinary | Optional for suitable explicitly approved images/media delivery, transformations or public/licensed assets/derivatives. | Not the default private-document store. Default upload delivery is publicly accessible; private originals can still have public transformed derivatives unless strict transformations are used. Any public media must be non-sensitive and have distribution rights. Keep provider secrets server-side; restrict upload/signature and transformations; do not treat obscure public IDs as access control. | Owner-designated candidate. Current account/plan, commercial rights, terms, transformation/bandwidth quota and post-quota price are unverified. Cloudinary documents token/cookie delivery controls and signed-delivery limits; confirm required plan and pricing before use and do not assume a free private-delivery feature. |
| Azure Blob | No default role. | No private object migration or duplicate of Supabase asset ledger. | Only reconsider if measured Supabase limits/egress/availability fail and owner approves a distinct workload, cost and migration/exit plan. |
| R2 | Not selected. | Do not add due to historical Worker proposal. | Conflicts with current owner/storage decision; no workload/terms review authorizes it. |
| MongoDB | No role. | Postgres remains canonical for structured business data and JSON where appropriate. | Optional only after a specific data/workload requirement that Postgres cannot meet is measured and owner approves. |

Supabase Storage official policy docs: access is denied until `storage.objects` RLS policy permits it; a public bucket bypasses object-level access for downloads, and signed URLs bypass the policy after the URL is issued until expiry. These are critical constraints, not a security guarantee by themselves.

## File Privacy Model

1. Every user source document, generated/private transcript, annotation, assistant context and derived artifact is private by default. Public exposure requires an explicit product permission/license and an owner-approved route.
2. Opaque object identifiers are generated server-side. User-supplied UUID, bucket path or URL never proves access. Check the resource's verified owner and workspace membership before upload grant, finalize, list, view, signed URL or delete.
3. Upload grants are short-lived, object-specific and write-once where possible. Separate upload/download operations. Reject stale, mismatched or replayed finalize operations. Compare object size/type/checksum from storage with the expected record.
4. Validate both declared MIME and file signature; enforce per-plan/request byte/page/duration limits; quarantine and parse in a bounded executor; treat extracted text and media metadata as private. Do not write full documents, credentials or AI prompts into queue payloads/logs.
5. RLS on `storage.objects` must align with ownership table and path; listing permission is no broader than required. Test two-user and anonymous access. Service/secret keys bypass RLS, so they cannot be used in general request handlers.
6. Deletion removes object, derived outputs, DB metadata, search terms, cache and pending jobs under an audited retryable lifecycle. Retention and backup erasure windows require owner/legal decision; no policy is currently verified.

## Search Strategy

- Start with Supabase Postgres indexes, PostgreSQL full-text search (`tsvector`, `tsquery`, GIN or a generated/searchable expression) and existing ownership/RLS filters. Add cursor pagination and limits before an external search engine.
- Search only canonical permitted metadata and user-owned/authorized text; filter authorization before returning results/counts/snippets. Preserve source provenance, canonical URL/IDs, retrieval/publication timestamps and license/content class.
- For AI, retrieve compact authorized chunks and hierarchical summaries rather than submit whole documents. Citations must resolve to stored evidence passages. A cache cannot cross user/workspace boundaries for private context.
- Use an external search index, vector DB, Meilisearch, Typesense or service only after workload/quality benchmarks identify a specific Postgres shortfall, legal/retention terms are verified, cost after quota is known, and reindex/export/exit and degraded behavior are approved. No vector/semantic service is part of the initial architecture.

## Cache Ownership and Policy

- No Redis or shared cache service initially. Default for all authenticated/private APIs is HTTP `Cache-Control: private, no-store` until a specific response is proven cache-safe.
- Browser/CDN HTTP caching is allowed only for public immutable assets or provider material whose license permits caching. Use ETag/conditional requests for provider data only when their API terms and freshness semantics permit it.
- Any deterministic server cache initially lives in Postgres or bounded in-process memory. Key it by schema/data version, provider/model/prompt version and complete authorization scope. Private outputs include user/workspace/resource IDs in scope and are never returned across users. Deletion/entitlement changes invalidate affected keys.
- AI exact-response caching is allowed only for safe deterministic requests with private context isolation and citation/version invalidation. Semantic cache is not selected until accuracy, privacy leakage and stale citation tests demonstrate safety.
- Cache hit rates, invalidation correctness and latency/cost savings must be measured. Do not report savings or claim prompt-cache support without provider documentation/usage evidence.

## Provider Exit and Failure

- Storage metadata does not leak the raw content. Keep a provider/object key and checksum index sufficient for export/migration without turning provider-independent abstraction into a speculative framework.
- A Supabase Storage outage pauses private file-dependent workflows with honest retryable status; it must not fall back to a public bucket or unapproved provider.
- Cloudinary outage may fall back to a previously approved original/static derivative in Supabase only when licensing and privacy permit; otherwise show an explicit unavailable state.
- Provider migration is owner-approved, versioned and checked by checksum/access tests before old object deletion. Do not dual-write private content to several vendors by default.

## External References (checked 2026-12-15)

- [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- [Supabase private/public bucket delivery and signed URLs](https://supabase.com/docs/guides/storage/serving/downloads)
- [Cloudinary media delivery access methods and plan restrictions](https://cloudinary.com/documentation/control_access_to_media)
- [PostgreSQL full-text search](https://www.postgresql.org/docs/current/textsearch.html)
- See [Azure pricing](https://azure.microsoft.com/en-us/pricing/calculator/) for region/offer-specific cost; no estimate was made in this phase.
