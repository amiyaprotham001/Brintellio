# Cache Policy

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
Implementation status is NOT STARTED; no application or provider cache is active.

## Cache Layers Are Distinct

- **Provider prompt cache:** provider-side reuse of a stable prompt prefix, billed/observed as provider usage. It is not an answer cache. None of the candidate providers in `docs/research/AI_AND_PROCESSING.md:22-25` is configured, so no provider support/TTL or active provider cache has been verified.
- **Exact response cache:** application stores a response for the exact same normalized request and versions/scope. This is disabled by default until feature-specific safety/freshness is established.
- **Semantic response cache:** similarity search reuses a different but judged-equivalent request. It is disabled initially and excluded for high-risk tasks.
- **Provider metadata cache:** permitted public source/provider/model metadata; obey terms, validators and freshness.
- **Search result cache:** authorized result IDs/snippets/cursors; private results are per-user/workspace only and never shared or publicly/CDN cached.
- **Document extraction cache:** derived extraction/chunks for the same owner/workspace, file hash and exact pipeline version; retention/deletion-bound.
- **Embedding cache:** vector output for an exact text/chunk/model/version under same private scope; absent until semantic retrieval passes evaluation.
- **Research result cache:** versioned task result; fresh/live research defaults to bypass. A stored report the same actor previously completed is a persisted history resource, not a fresh research answer.

## Canonical Cache-Key Contract

Before key creation, canonicalize and validate the request. Build a structured key including every field relevant to equivalence and access:

`cache_layer`, `feature`, `task_type`, `task_version`, `provider_id`, `model_id`, `model_version`, `provider_api_version`, `prompt_template_version`, `prompt_prefix_version`, `tool_schema_version`, `input_hash`, `retrieval_policy_version`, `data/source/document version(s)`, `freshness cutoff/as-of`, `language/locale`, `style/options`, `output_schema_version`, canonical parameters, `tenant/workspace scope`, `actor scope` where private, `resource IDs`, `permission/policy version`, and `entitlement-sensitive options`.

Hash canonical key material with a server-side keyed digest; never place raw user text, document excerpts, access token, key or prompt in the key/log. Include the cache schema/version and key-derivation version so changes invalidate old entries. A hash does not anonymize data from a privileged operator; protect/cache rows under the same access and retention controls as their source.

Every hit is still authorized at read time. Check current owner/workspace membership, resource state, source permission and user entitlement before returning data. Cache keys supplement authorization; they never grant it.

## Per-Cache Policy

| Cache | Initial policy | Required key scope/version | Freshness, invalidation and failure |
|---|---|---|---|
| Exact AI response | Off until task-level deterministic/replay semantics, privacy, citations, supported cache window and quality are verified. May be piloted only for stable low-risk task output. | Full canonical contract above, including exact actor/workspace/resource permissions for private input. | TTL cannot exceed source freshness, provider/task freshness policy or owner retention. Invalidate on any input/source/evidence, prompt/tool/model, output schema, language, permission, plan or resource change; deletion purges. Never cache a denial as permission. |
| Safe semantic response | Off initially. Candidate only for low-risk classification/tagging or short non-cited summaries after labeled false-match evaluation and owner-approved threshold. | Exact tenant/workspace + actor/resource scope; task/model/prompt/schema/language/data version and authorized input set. Never global/shared. | Similarity score is not authorization or correctness. Only reuse if task-specific validation, source/freshness and output-schema revalidation pass. Invalidate with exact-cache dependencies. Unknown version/permission means miss. |
| Provider metadata | Cache only allowed public metadata. Prefer source-specified HTTP TTL/ETag/Last-Modified; fallback TTL is a bounded per-provider config based on terms/freshness, not a fabricated universal value. | Provider + endpoint/query params + API/adapter version + locale + page/cursor + permitted `Vary` headers. Public only. | `304` retains prior body and refreshes validator time. Use stale-while-revalidate only for noncritical public catalog metadata and visibly safe UI. Do not serve stale pricing, provider terms, auth, quota, or a time-critical fact as fresh. |
| Public source search results | Conditional provider fetch where permitted; cache only public authorized metadata/excerpts and retain provenance. | Provider/query/filter/language/rights class, stable source IDs/versions, cursor, adapter/index version and freshness. Never mix personalization unless user scope is in key. | Respect provider TOS/cadence and `no-store/private`. Revalidate before freshness-critical research/verification. License/withdrawal invalidates and purges disallowed content. |
| Private search results | Browser/CDN: `private, no-store`. Optional server-side short-lived same-actor cache only if DB load measurement justifies it. | Actor, workspace, normalized filter/query, sort, cursor, role/permission version, resource-index version and schema. | Recheck ACL every access; invalidate after create/update/delete/share/member/plan/consent changes and index version change. No stale page may reveal an object the user can no longer access. |
| Document extraction | Cache derived text/chunks only if storage/retention/license permits; no cross-user dedupe. Reuse within the same owner/workspace/object. | Owner/workspace, opaque document ID, finalized SHA-256, file version, extractor/OCR/parser version, normalization config, page range, language and access-policy version. | Reprocess only changed bytes or pipeline/model version. Keep artifacts private; purge with document/account deletion and rights change. Parser failure is not a successful cache entry. Retention is owner-approved. |
| Embeddings | Disabled until vector search is separately justified. If enabled, cache only exact chunk/model output in same scope. | Actor/workspace + document/chunk ID + content hash/version + embedding provider/model/revision, tokenizer/preprocessing, dimension and normalization version. | Model or chunk/pipeline change = miss/recompute. Permission/deletion propagates. Never infer cross-user safe reuse because bytes hash matches. Validate dimension/finite values and access before indexing/search. |
| Research results | No result reuse for a new request by default. Return the actor's persisted completed task via history only after current authorization. Exact replay may be enabled only with identical query/filters/source versions/as-of/date range/prompt/model/schema, current citation access and approved freshness. | User/workspace + exact task inputs, source evidence IDs/versions, source index snapshot, retrieval/ranking/prompt/model/schema versions, as-of and permissions. | Any source/evidence, freshness, permission, terms, provider or task-plan change invalidates. Semantic cache prohibited. Mark a stale saved report as historical, not a current answer; verify every citation before rendering. |

## TTL and Stale-While-Revalidate Rules

- A TTL is policy data for each provider/task, not a hard-coded universal lifetime. Compute the maximum permitted expiry as the minimum of source contract max-age, evidence freshness need, product's approved freshness SLO, privacy/retention limit and provider cache expiry where applicable.
- If source terms do not permit storage or no freshness contract is known, do not persist provider response beyond immediate processing; retain only allowed metadata/reference.
- Use `ETag` / `If-None-Match`, `Last-Modified` / `If-Modified-Since` and `304` only if source endpoint supports them and caching is permitted. Preserve separate `retrieved_at`, `validated_at`, `published_at` and content version.
- Stale-while-revalidate is limited to noncritical public metadata (e.g. catalog presentation), with stale status and bounded refresh. It is not used for private permissions, entitlements, source-based answers requiring current evidence, billing, authentication, verification, alerts or deletion state.
- On provider outage, return an approved stale public metadata view only when its label, age and license are valid. Otherwise show unavailable/partial with evidence time; do not represent stale evidence as current.

## Semantic Cache Controls

Semantic caching is **disabled** by default. If a future low-risk use case is proposed:

1. Build a human-labeled dataset with true equivalent, near-miss, changed-source, changed-language, negation, named-entity/date/number and cross-tenant pairs.
2. Calibrate a per-task minimum similarity threshold `τ` and any secondary exact-feature conditions against that set. A score alone is insufficient. Owner accepts the maximum false-match bound before enablement; report sample size and confidence interval.
3. Require exact tenant/workspace and actor/private-resource scope, identical permissions and compatible source/data/model/prompt/schema versions. Candidate lookup runs only after authorization; hit is re-authorized before return.
4. Exclude research synthesis, live/current-events answers, Verify, citations/evidence verdicts, personal document Q&A, account/security/billing, entitlement, alerts, policy/rights decisions and any request marked sensitive. For these tasks semantic hit rate is structurally zero.
5. Record candidate score, accepted/rejected outcome, cache age and later human/correctness evaluation without logging full sensitive content. Monitor false matches, not just hits.

## Invalidation Matrix

Invalidate or render unusable when any relevant event happens:

- User/workspace membership, ownership, ACL, role, entitlement, consent or BYOK/provider selection changes.
- Source content/metadata/validator, license/retention permission, retrieval/index/ranking version or source time cutoff changes.
- Document bytes, page extraction, OCR/normalization, chunking, embedding model, language or processing version changes.
- Model/provider/API/prompt/tool schema/output schema/canonicalization/cache-key version changes.
- A task is deleted/cancelled, account deletion requested, source withdrawn, private object removed, or retention expiry occurs.
- Provider says data/cached prompt expired, invalidated or is no longer available; do not rely on an opaque provider cache beyond documented TTL.

Invalidation is versioned and fail-closed. A delayed asynchronous purge must immediately block read access via current permission/version checks, then remove data in a durable bounded cleanup job. Do not treat eventual physical deletion as permission to keep serving an entry.

## Prompt Cache Policy

- There are no configured model providers, so no provider prompt caching is active or claimed. Candidate vendors remain `NOT STARTED`/not verified in `19-model-routing-policy.md`.
- After selection, verify the exact model/API request documentation for eligible stable-prefix caching, minimum prefix size, cache-read/write token accounting, price, expiry, invalidation, data retention and regional behavior.
- Keep stable system instructions first, then stable ordered tool/response schemas and versioned task instructions. Place per-user question, retrieved chunks, current time, random/task IDs, permissions and other changing values after the stable prefix. Do not put tenant/private data into a cross-request provider cache unless provider documents isolation and terms and owner/privacy review approves it.
- Confirm cache use only from actual provider usage fields showing cached input tokens/cache read; compare to total input and cache write cost. Latency or identical prompts alone is not proof.

## Metrics and Acceptance

For each layer measure hits, misses, stale rejects, invalidations by reason, hit latency, token/cost impact, false matches, permission rechecks and age. Run cross-user/workspace tests for every private layer; race permission changes against cache hits. Compare full output quality/citations and cost per completed task before/after. No cache is enabled unless the invalidation/cross-user tests pass. See `20-performance-budget.md` benchmark matrix.
