# Token, API and Resource Efficiency Architecture

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
The proposed policy is documented; implementation status is NOT STARTED.  
**Authority:** Owner PROMPT 03, the Permanent Master Engineering Charter, `docs/research/AI_AND_PROCESSING.md`, and architecture decisions 09-15.

## Current Verified State

- No AI inference provider/model is configured in the app, and no AI SDK/provider adapter or AI usage ledger is present. `docs/research/AI_AND_PROCESSING.md:3,14-25,72-84` names OpenAI, Google Gemini, Anthropic Claude, Mistral, Groq and OpenRouter as candidates only. `docs/architecture/README.md:21,44` also treats Vercel AI SDK/providers as proposals.
- The provider JSON under `docs/research/Brintellio_Provider_Registry.json` is a **source/research provider** registry (GDELT, OpenAlex, Crossref and others), not a configured LLM/model registry. Do not mix source API quotas with model tokens/cost.
- Therefore, **configured model providers: none; provider prompt-cache support verified for active providers: not applicable; provider-side prompt caching active: no**. The vendor candidates' cache support, limits, TTLs, rates, privacy and APIs remain unverified. This report does not claim token/cost savings.
- Existing Azure B1 design has limited CPU/memory and an unimplemented PostgreSQL job ledger (`14-queue-and-worker-decision.md`). There is no current retrieval, response cache, model router or model usage measurement to optimize.

## Design Goals and Non-Negotiable Invariants

1. Measure actual use before choosing a cheaper model, cache, prompt or retrieval change.
2. Optimize duplicate work, irrelevant context, unchanged source/API fetches and safe repeated deterministic work first; do not trade away citation quality, source diversity, private-data isolation, user-visible completeness or accessibility.
3. A cached model output is a versioned derived artifact, never the canonical source, evidence, permission or truth record.
4. Keep authorized retrieval and provider selection server-side. Model/browser input cannot select arbitrary provider/model, widen context, exceed plan budgets or supply tenant scope.
5. No provider/model executes until its endpoint/auth/capabilities, context/output limits, pricing source/version, privacy/retention terms, commercial use and rate/usage reporting are verified and an owner-approved finite budget is configured.
6. All retries, provider fallbacks, cache misses and jobs are bounded and idempotent where the upstream billing contract permits. An ambiguous timeout is not automatically free or safe to retry.

## Measurement Contract

Create one immutable usage event per actual provider attempt and a task-level aggregate linked to the feature task. The event contains metadata/measurements only, never a raw prompt, full document, provider credential, access token or source body.

| Metric | Definition and source | Required dimensions / data-quality rule |
|---|---|---|
| Input tokens | Provider-reported input/prompt tokens; capture preflight estimate separately. | `input_tokens_actual`, `input_tokens_estimated`, `usage_basis`; actual is null if provider does not report it, not zero. |
| Cached input tokens | Provider-reported cached/read and cache-write tokens, stored separately from total input. | `cached_input_tokens`, `cache_write_tokens`, `cache_usage_supported`; null/unsupported distinct from a cache miss. |
| Output tokens | Provider-reported generated output tokens (and reasoning/audio token classes when exposed). | `output_tokens_actual`, token class names/provider usage version. |
| Provider/model | Exact registry provider ID, model ID, model version/revision/API version. | No browser-provided names. Registry version is part of the event. |
| Task type / feature | Versioned task class such as classify, extract, short summary, research step, verify, document Q&A, translate, embed, TTS or STT. | Feature route and task/schema version; distinguish user task from internal step. |
| Cache hit/miss | Result-cache class (`exact`, `semantic`, `metadata`, `search`, `extraction`, `embedding`, `research`) and outcome; provider prompt cache is a separate measure. | `cache_layer`, `cache_outcome`, entry version; never count a provider's cached input token as an application response-cache hit. |
| API calls / requests | Browser→BFF and BFF→backend requests per task plus distinct source/AI/storage provider request count. | Correlation/task ID; retries count as separate outbound attempts. No request-body logging. |
| Duplicate requests | Idempotency replay, request coalescing and duplicate-work count. | Actor-scoped idempotency key digest and payload fingerprint; count rejected key/payload mismatch. No cross-user coalescing for private work. |
| Prompt / retrieval size | Tokenizer-counted stable prefix, variable user/context input, retrieved chunks, summaries, conversation and tool-schema tokens. | Versioned prompt template ID/hash, retrieval policy/version, context-token total and class breakdown; no prompt text. |
| Latency | End-to-end, BFF, backend, queue wait, DB, retrieval, provider, cache lookup and serialization duration. | Monotonic duration, endpoint/task/model/provider and outcome; p50/p95/p99, cold/warm separate. |
| Cost per completed task | Sum variable source/model/storage/egress charges plus any separately labeled allocation of shared fixed platform cost, divided by unique completed tasks; separately retain unknown/estimated/failed/retried amounts. | Pricing source/version/effective date/currency and allocation method; do not label estimates/allocations as actual marginal charges. Include failure/retry charges even when no result completes. |
| Cost per feature / plan | Report variable billed cost and allocated fixed cost separately, grouped by feature and Free/Pro in a defined period; divide by unique completed tasks and, separately, eligible/active users. | Feature, plan, payer mode (platform/BYOK), time window, billing currency, fixed-cost allocation basis and denominator. Report incomplete/unknown spend; do not hide platform hosting in token price. |
| Failure and retry cost | Cost/usage per attempt, including provider charge status `known`, `estimated`, `unknown_pending_reconcile`, or `confirmed_not_billed`. | Error class, attempt number, retry reason, retry-after, idempotency outcome and final task state. Never assume a timeout is unbilled. |

Also measure cache lookup latency, cache hit rate by layer/feature/scope, invalidation reason, RAG retrieval recall/citation precision, source count/diversity, queue age, provider rate-limit responses and user cancellations. Do not store raw prompt/response content in telemetry to obtain any metric above.

### Normalized Event Fields

Proposed logical `ai_usage_events` record: `event_id`, `task_id`, `attempt_id`, `correlation_id`, `actor_id`, nullable `workspace_id`, `feature`, `task_type`, `task_version`, `plan_id`, `payer_mode`, `provider_id`, `model_id`, `model_version`, `registry_version`, `prompt_version`, `output_schema_version`, token fields above, retrieval/context count fields, `cache_layer/outcome`, `provider_request_id` (redacted/hash if sensitive), `request_count`, `duplicate_of`, `started_at`, `duration_ms`, `queue_wait_ms`, `outcome`, safe `error_category`, `pricing_version`, nullable `actual_cost`, nullable `estimated_cost`, `cost_currency`, `cost_status`, `created_at`.

Use privacy-controlled database retention. Enforce row-level access for user-visible usage summaries; administrative totals require an explicit admin role. Provider traces/logs use allowlisted fields and redact Authorization, API keys, signed URLs, prompts, extracted text and source bodies.

For App Service/Supabase fixed-plan cost attribution, publish actual invoice-period fixed charges separately and document any allocation basis (e.g. measured workload share). Do not imply a feature caused a proportional decrease in a fixed monthly plan bill simply because its token/request count fell. Report BYOK provider spend separately from platform-paid expense.

## Measurement and Optimization Sequence

1. **No-provider baseline:** benchmark API, DB, extraction and source adapters with fixtures, record that AI token/cost baselines are unavailable. Do not simulate or infer real provider rates.
2. **Provider selection gate:** verify official API/model IDs, token usage schema, pricing per input/cached/output unit, quota/rate limits, model cache behavior/expiry, commercial use, retention and region. Record source URL, accessed/verified date, effective date, evidence and reviewer in the registry.
3. **AI baseline:** disable application response caching and prompt caching. Run versioned, fixed golden tasks at each feature/task scope; retain provider-reported token/cost/latency and quality results. If usage fields are unsupported, mark them unavailable and compare only measurements actually available.
4. **Single-variable experiments:** change one item at a time (deduplication, retrieval filter/top-k, hierarchy, cache, prompt layout or model tier). Use the same input, source versions, output schema and quality rubric. Keep a control set and record provider/model/prompt/registry versions.
5. **Quality gate:** accept an efficiency change only if task-specific accuracy, evidence/citation correctness, source coverage, completeness, privacy isolation and UX pass the agreed non-inferiority threshold. For high-risk research/verification, no semantically reused answer is acceptable.
6. **Canary and rollback:** enable behind a server-side task policy/feature flag, monitor token/cost/quality/cache mismatch/error and B1 load; kill switch returns safe unavailable/partial behavior, not an invented successful answer.
7. **Report:** publish before/after sample sizes, denominators, actual-vs-estimated token/cost, cache rates, quality deltas and confidence intervals. No savings claim without comparable measured periods/tests.

## Budget and Reservation Flow

Each billable task is checked against the minimum of all configured scopes: global platform, feature, plan, user, workspace, request/task and selected model/provider. A limit is two-dimensional where needed: token units and currency. Provider quotas/rates are also checked. Missing, stale or unverified budget/rate configuration fails closed for billable work.

1. Authenticate and authorize resource/context. Determine Free/Pro and platform/BYOK payer mode from trusted server state.
2. Select only verified, enabled, capability-compatible model(s); count/estimate input with the selected model's supported tokenizer when available. Mark any fallback estimator as an estimate.
3. Atomically reserve conservative input plus configured maximum output/provider charges against task/user/workspace/plan/global limits. Deduplicate reservation by actor + task idempotency key. Do not start a billable call if reservation fails.
4. Send one bounded provider request with deadline and output cap. Capture provider's usage and cost evidence.
5. Settle actual known charges, release unused reservation and record each retry/failure attempt. For ambiguous timeout/billing, retain an `unknown_pending_reconcile` reservation and do not repeat the call unless provider idempotency/status semantics are verified.
6. If budget is exhausted, try an exact valid same-scope cache only if its freshness and authorization pass; otherwise use a tested compatible lower-cost model only if it can meet the same task quality threshold. If neither applies, return an honest partial/metadata-only result or explicit unavailable/quota state with preserved user input and retry guidance.

Free uses platform credentials under a strict Free budget and cannot submit BYOK. Pro may opt into an approved personal key; it still cannot bypass feature/model capability, abuse/rate/input limits, privacy, citation checks or task budgets. Track vendor-billed BYOK usage separately from platform expenditure; do not imply that a customer's provider bill is a platform cost.

## API and Source-Request Efficiency

- Put a stable task/idempotency ID on mutating task creation. Same actor + key + same normalized payload returns the original task; key reuse with different payload is a conflict. Never deduplicate private requests across actors/workspaces.
- Coalesce concurrent public metadata GETs by normalized source key and authorized scope. Coalesce billable AI only for a verified identical idempotent task, same actor/resource versions, same policy/prompt/model and provider billing semantics.
- Use conditional source/provider GETs only when official endpoint semantics and terms support validators. Respect `ETag`, `If-None-Match`, `Last-Modified`, `If-Modified-Since`, `304`, `Cache-Control` and provider-specific freshness. See `17-cache-policy.md`.
- Persist a per-source adapter cursor/watermark and last successful validation time. Request only new/changed pages using provider-supported pagination/modified-since/IDs, with a bounded overlap window where late updates require it; exact-source identity and idempotency prevent duplicate rows. Run a full backfill only as a separately bounded, observable operation. Do not poll unchanged feeds at a fixed aggressive interval or assume every source exposes delta APIs.
- Paginate source and private-resource reads in bounded server pages; do not download entire feeds/document corpora into a client or model context. API calls, provider requests, polls, retries and duplicates are measured independently.
- Batch independent metadata/extraction/provider operations only where the official provider contract supports batching and the task deadline/partial-error semantics permit it. Bound batch size and latency, preserve per-item authorization/idempotency and account for per-item usage/cost; do not batch interactive work merely to claim efficiency.
- Bound provider concurrency/rate per provider/account and user/workspace; honor 429/`Retry-After`, use capped exponential backoff with jitter only for transient/retry-safe operations, and circuit-break unhealthy providers. No unbounded polling, retries or open-ended ingestion.

## B1 Resource Guardrails

The selected topology places the API on an Azure Linux VM. Any initial worker remains disabled until a registered handler and measured VM capacity are accepted. Apply finite request sizes, deadlines, model/context/output caps, provider concurrency, worker concurrency, DB response page sizes and cancellation boundaries. A worker is not a CPU/memory sandbox. The performance-specific budget and test thresholds are in `20-performance-budget.md`.

## Acceptance Benchmark Summary

Benchmark plan and gates are specified in `20-performance-budget.md`: fixed task corpus, expert quality/citation checks, token/cached-token accounting, provider/API count, latency/cost per completed task, cache hit/false-match rate, version/freshness/permission invalidation and two-user tenant isolation. Since no AI provider is selected, baseline AI cost/token values and target quality scores are **BLOCKED** pending provider and owner acceptance; none are fabricated here.

## Related Decisions

- `17-cache-policy.md`: key, scope, TTL, invalidation and semantic-cache exclusion.
- `18-rag-and-context-policy.md`: chunking/retrieval/token context and evaluation.
- `19-model-routing-policy.md`: registry fields, task capability routing and provider-cache verification.
- `20-performance-budget.md`: B1 controls and benchmark/acceptance matrix.
- `docs/research/AI_AND_PROCESSING.md:74-84,151-155,187,246-254` is an earlier proposed design; its policies are not implemented provider capabilities.
