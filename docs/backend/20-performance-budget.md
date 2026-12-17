# Performance Budget and Efficiency Benchmark Plan

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
The proposed budget and test plan are documented. No Brintellio AI/B1 performance baseline has been measured.

## Baseline State and Budget Interpretation

- Phase 01 passed frontend typecheck/lint/unit/build but Playwright E2E was blocked under Node 26. Phase 02 selected B1, Hono and a bounded Postgres-backed worker design; none is implemented.
- No app AI provider/model, prompt cache, extraction cache, RAG query, provider rate or AI token/cost measurement exists. Provider candidates in research are not configured.
- B1's current Microsoft Linux pricing page lists 1 vCPU, 1.75 GB RAM and 10 GB storage. No B1 app exists, and region-specific capacity/cost/latency is not measured.
- Targets below are **provisional engineering guardrails for a benchmark**, not observed performance, a provider contract, a guarantee, or a production SLO. Owner/platform must accept the SLO/traffic/budget values before launch. Missing AI pricing/usage caps block billable execution rather than imply unlimited budget.

## Metric Collection

| Resource | Measurements | Dimensions / alert rule |
|---|---|---|
| Model usage/cost | Actual vs estimated input, cached input, cache write, output and modality tokens; per-attempt/aggregate cost and charge status. | Provider/model/API/registry/prompt/task/feature/plan/payer mode/outcome. Alert on any billable event missing registry/rate/budget identity. |
| API work | Requests/task, BFF/backend calls, provider requests, retries, duplicates, coalesces, idempotency replay and body bytes. | Route/feature/user/workspace plan, provider endpoint, cache path, response code. Never include full body/token. |
| Prompt/retrieval | Stable prefix, tools, user/query, history summary, source/chunk count, retrieved/context tokens, duplicate token fraction, dropped/truncated context. | Task/template/retrieval/chunker/schema version; record counts/hashes only. |
| Latency | End-to-end/BFF/backend, Auth verification, DB, search, cache, queue wait, provider, extraction and serialization. | p50/p95/p99, cold/warm, plan/provider/task, success/failure/cancel/retry. Use monotonic duration. |
| Cache | Hit/miss by exact/semantic/provider metadata/search/extraction/embedding/research; invalidation and stale/false-match. | Cache/key version, age, actor-scope hash, source/model/prompt/schema version. Alert on cross-scope hit (must be zero) or stale permission hit. |
| B1 compute | Instance working-set/RSS, heap/external memory, CPU, event-loop lag/utilization, GC pause, active requests/worker jobs, queue backlog/age. | Instance/release/runtime/job class; aggregate, not user payload. Alert before safety headroom is lost. |
| Connections/dependencies | Active/idle/waiting DB/Data API operations, outbound HTTP in-flight, retries, pool wait, socket errors, provider 429/5xx/circuit status. | Supabase/provider endpoint, request/operation class and latency. Set caps before scale. |
| Quality | Human-rated correctness/completeness/source coverage/citation precision, retrieval recall, false cache matches and privacy-isolation failures. | Task/model/prompt/chunker/cache configuration and corpus version; exclude unreviewed output from quality claims. |

Usage ledger records every billable provider attempt; performance traces may be sampled but never substitute for billing/cost accounting. If provider usage does not report a value, store null + unsupported/estimated basis instead of zero.

## Provisional B1 Guardrails

| Budget | Initial test guardrail (not measured) | Response when exceeded |
|---|---|---|
| Memory headroom | Keep steady-state and peak process working set below 70% of the plan's listed 1.75 GB during approved representative load (approximately 1.225 GB process share); reserve remaining headroom for runtime, buffers, GC, diagnostics and rolling task variance. Validate what platform memory counters include. | Stop admitting noncritical jobs, shed/cancel safe queued work and return explicit degraded/unavailable; never OOM-retry in a loop. Re-measure; seek owner-approved compute if a required task cannot fit. |
| CPU headroom | Target p95 CPU below 70% over the approved steady/load-test window, with bounded spikes; record per-worker CPU. | Reduce worker/provider concurrency, defer or isolate CPU-heavy work; protect health and interactive requests. Do not silently increase B1 or create a service. |
| Event loop | Provisional p99 event-loop delay ≤100 ms in representative mixed request/worker test; no long CPU parse/inference transformation on the main event loop. | Reject/defer CPU-heavy job or move only after measured issue and owner approval; worker thread is not an isolation boundary and still shares B1 resources. |
| HTTP/control work | Provisional backend non-AI API p95 ≤1.0 s and p99 ≤2.5 s for agreed same-region baseline fixtures/load; task submission should return durable accepted state promptly rather than await model completion. | Separate Auth/BFF/network/DB/provider timings; if threshold fails, optimize proven span or revisit regions/SLO with owner rather than hide delay. These targets require owner acceptance and may change after measurement. |
| Model task latency | No global model latency target until provider/task selected. Define per task request/queue/provider deadline from verified upstream limits, user UX and benchmark. | Cancel at deadline where supported; record timeout and uncertain bill status; never retry outside remaining budget/deadline. |
| Worker concurrency | Start one consumer loop, concurrency 1 per B1 instance per ADR 14; request/provider concurrency has finite measured config. | Claims stop under CPU/memory/queue/provider limit. Scale only after measured resource/load results and owner approval. |
| DB/API pressure | Finite request page size, Data API query timeout, connection/outbound pool cap, queue batch, input/output bytes and provider semaphores are mandatory before enabling each endpoint. Numeric values derive from verified Supabase/project/provider quotas and load tests. | Admission control and bounded retry; no unbounded connections, page scans, polling or detached work. |
| Billable work | Finite token, request, currency, plan/user/workspace/feature/task/model/global caps must all be populated and reservation must succeed before provider execution. No active provider/rate/budget today. | Fail closed as quota/provider unavailable, offer safe exact cache/metadata-only/partial path where appropriate. Never interpret missing cap as infinity. |

These guards do not establish an SLO or predict supported users. The approved traffic profile, Supabase region/plan quotas, host-to-Azure hop, provider latencies, task-size distribution, platform probes and monitor overhead must be measured.

## Token and Cost Budgets

Maintain a versioned server-only config at every scope below; effective allowance is the minimum remaining token/currency/request/time budget. Missing any required finite limit disables the billable task.

| Scope | Required configuration |
|---|---|
| Feature | Permitted model capability, maximum provider/source request attempts, max context/input/output tokens, max task wall time, max task charge and fallback class. |
| Plan | Feature entitlements (Free/Pro), rolling/day/month token and platform-cost limits, concurrency/rate and provider allowance. Exact Free/Pro numerical limits require owner/provider pricing approval. |
| Task | Input estimate/token class, reserved output maximum, retrieved context cap, provider attempts, deadline, idempotency, quality threshold and source freshness. |
| Request | Payload/body bytes, per-route timeout, max tool calls/pages/chunks, max provider requests, output size and request charge. |
| Model/provider | Context and modality limits, output cap, token estimator, actual unit rates/cache read/write/batch/audio rates, rate quota, timeout and current registry/policy version. |
| User | Active concurrent tasks, rolling/day/month tokens/cost, failed/retry allowance and abuse/rate controls; BYOK and platform spend are separate. |
| Workspace | Shared project/task token/currency cap, concurrency, storage and team/member resource boundary; no cross-user cache/retrieval by quota scope. |
| Platform/global | Hard daily/monthly provider/cost caps, emergency kill switch, global rate/concurrency, all-provider safety reserve and owner alert/approval threshold. |

No numeric token/currency/provider budgets are populated because models, rates, plan prices, source pricing and user quotas are not selected. Setting those values is an owner/provider-verified config task, not an inference from B1 throughput or free-tier marketing.

### Quality-Preserving Fallback

1. Valid exact same-scope cached output, only if all source/model/prompt/schema/permission/freshness checks pass.
2. Reduce redundant/low-relevance retrieval context, retaining security policy, claim-critical/contrary evidence and citations; label coverage reductions. Never truncate silently.
3. Use a smaller model only if that model is registry-verified for all task capabilities, the same task quality threshold, data-class terms and remaining budget.
4. Use deterministic extraction/metadata-only output if its tests satisfy the requested capability; label its type and limitations.
5. Return honest partial/insufficient-evidence/quota/provider unavailable status and preserve user inputs/task state. Never present a lower-quality result as equivalent to full research/verification.

## Baseline Test Corpus and Procedure

Run only after a real provider/model and safe database/provider sandbox have been approved. Until then, store the test plan but do not fabricate a provider score/cost.

| Baseline case | Fixed test set | Quality gate / efficiency measurements |
|---|---|---|
| Classification/language/tags | Balanced multilingual and ambiguous examples, labels reviewed by a domain-aware human. | Per-label precision/recall, abstention, schema validity and blinded 0-4 task score; input/output tokens, latency/cost/task. |
| Short summary/extraction | Short/long source segments, numbers/names/date/negation/quote cases, licensed vs prohibited full-text classes. | Blinded 0-4 fact/omission/source-attribution score; only authorized text; tokens/output length and provider/API calls. |
| RAG/document Q&A | Versioned synthetic/private sample docs with gold page/section passages, changed versions, access matrix and injection examples. | Recall@3/5/8, citation locator precision, answer correctness/abstention, blinded 0-4 score, context tokens, duplicate-context share, latency and cost. |
| Multi-source research/verify | Human-curated questions with supporting, conflicting, stale and insufficient evidence; distinct-source independence labels. | Claim/citation correctness, source coverage, uncertainty, independence, no fabricated evidence; blinded 0-4 score, retries/API calls/cost per complete task. |
| Conversation history | Fixed multi-turn relevant/irrelevant and old-context tasks; ACL changes/deleted docs. | Correct reference selection, no stale/unauthorized facts, token growth vs full-history baseline and answer quality. |
| Translation/simplification | Bilingual reviewed segment pairs with names, numbers, legal nuance and all supported language pairs under test. | Human semantic-preservation rubric, structure/citation locator fidelity, cost/token/time per segment. |
| Embedding/vector (only if proposed) | Same gold retrieval set and FTS control across exact DOI/name, multilingual, paraphrase, negation and ACL cases. | Recall/precision/nDCG vs FTS, cost per indexed/query operation, dimensions/storage, delete and isolation. |
| TTS/STT (only if configured) | Approved licensed clips/doc text and language/format/noisy-audio cases. | Provider-specific transcription/voice intelligibility and supported-language correctness; duration, bytes, rates/cost, cancellation. |
| Cache replay/invalidation | Same request, near-miss, changed source/version/prompt/model/language, permissions/plan/deletion, cross-user variants. | Exact hit correctness, semantic false match, hit latency, saved provider requests/tokens, invalidation and zero cross-scope hit. |
| Provider/resource faults | 429 + Retry-After, timeout before/after submit, 5xx, malformed output, Auth unavailable, DB unavailable, worker restart, repeated IDs. | Bounded attempts/cost, charge uncertainty, circuit breaker, idempotency/recovery, event-loop/memory/CPU/pool/queue measurements. |

### Before/After Protocol

- Capture a baseline with response/prompt cache disabled, same model/provider/registry/prompt/source versions, data fixtures, regions, task options, load and user scope. Provider prompt caching, if unavoidable and enabled by default, must be measured/reported separately or explicitly disabled with an official supported setting.
- Run enough repeated/independent test samples for confidence intervals; keep deterministic samples fixed and random samples versioned. Report measurement variance, retries and all billable attempts.
- Use blinded human ratings with the same task-specific 0-4 rubric: 0 = wrong/unsupported or unsafe; 1 = major factual/evidence defects; 2 = materially incomplete; 3 = correct and adequately sourced with minor omissions; 4 = correct, complete for scope, well sourced and limitations/uncertainty handled. Report per-dimension scores and a 95% confidence interval. Expected optimized score is at least the measured baseline; any non-zero non-inferiority margin `delta` must be set and approved by the owner before the experiment. Citation validity, authorization, source permission and cross-user isolation have zero-tolerance critical failures regardless of average score.
- Change one optimization at a time, then retest combined interactions. Hold out a regression set to prevent prompt/cache overfitting.
- Compare actual tokens (input/cached/output separately), provider requests, API duplicates, cost/task, p50/p95 latency, task quality/citation/source score, cache false-match, stale invalidation, cross-user leakage and B1 resource peaks.
- **Acceptance:** no cross-user hit/leak; no unresolved stale evidence/citation; no critical security/quality regression; quality non-inferiority margin per task is documented/owner-approved; false-semantic-match upper confidence bound meets its approved cap (otherwise keep off); cost/latency benefit is statistically/reportably measured, not assumed.
- Retain a kill switch and baseline prompt/model/cache versions. Re-evaluate whenever provider, model, tokenizer, terms, source freshness, parser or schema changes.

## Approval and External Evidence Still Required

1. Select/authorize inference, embedding, translation, TTS and STT vendors/models from candidates; verify official API, capabilities, limits, data terms and rates.
2. Approve Free/Pro per-feature token/cost budgets, global spend cap and BYOK key custody/cost display rules.
3. Approve task-specific golden data, quality rubrics/non-inferiority margins and false semantic-cache cap, avoiding private customer data without consent.
4. Verify actual Supabase quotas/region/retention, B1 region/runtime/monitoring and approved load profile.
5. Approve source-provider cache/freshness/retention rules and user-visible stale/partial labels.

Until these conditions and implementation/test authorization are present, AI/model/cache features remain disabled/unconfigured and no efficiency savings claim may be made.
