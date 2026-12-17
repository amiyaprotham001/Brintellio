# Token and Cost Benchmark

**Measured:** 2026-12-17 UTC  
**Status:** PROVIDER TOKEN/COST BASELINE BLOCKED; SYNTHETIC GATEWAY FIXTURE ONLY

## Configuration Evidence

- `backend/src/model-registry.ts` exports an empty model registry (`models: []`). The AI gateway rejects execution when no verified runnable model exists.
- `backend/src/server.ts` does not construct or pass an AI gateway/executor to `createApp`; AI routes remain unavailable in this server configuration.
- `backend/src/providers/registry.ts` exports an empty source-provider registry. There is no active source provider to count by feature.
- Provider prompt caching is not enabled or verified. Application exact response caching is distinct from provider cached-input tokens.
- Therefore, no production provider request, real token usage, cached-input usage, billed amount, or cost per completed task was measured. No vendor rate or savings estimate is asserted here.

## Local Mocked Workload

The in-process gateway experiment ran 500 unique synthetic `classify` inputs once as a miss and once as an exact response-cache hit. Executor and accounting stores were in-memory mocks. The hit ratio is deliberately 500/1,000 = 50% and must not be interpreted as observed product usage.

| Path | Samples | Provider executor calls | Fixture input tokens | Fixture cached input tokens | Fixture output tokens | Actual provider cost |
|---|---:|---:|---:|---:|---:|---|
| Exact-cache miss | 500 | 500 | 5,000 | 0 | 2,500 | Null / unavailable |
| Exact-cache hit | 500 | 0 | Null (no provider usage) | Null (not a provider cache event) | Null (no provider usage) | No provider invocation; not a measured monetary saving |

The mocked miss output uses a fixed 10-input / 5-output usage fixture per call. It does not exercise a tokenizer, real prompt, real provider cache, provider price, task-quality rubric, or provider invoice. Exact hits avoid the mock executor; the experiment gives no real token or dollar savings figure.

## Accounting and Cost Controls Observed in Code

- Provider token counts are nullable and populated from normalized usage; missing usage is not represented as zero.
- Actual provider cost is separate from rate-derived estimated cost. The test executor returns no actual billed cost.
- An exact response-cache hit is accounted separately from provider-side cached input and has no inference usage event from a provider.
- Task contracts cap input/context and output; the gateway applies task output-token ceilings and the proxy bounds response bodies. These limits are controls, not measured average output sizes.
- The gateway makes at most one AI executor attempt per new task execution; it does not automatically retry an ambiguous timeout. Concurrent duplicate idempotency is covered by the cache regression test but is not provider billing evidence.

## Required Data Before a Real Cost Benchmark

1. Select and owner-approve an enabled provider/model, verify official rates and cached-input pricing, usage fields, context/output limits, billing semantics and data terms.
2. Connect a safe provider sandbox and real token counting/usage parser; keep any billable task behind finite owner-approved spend and request caps.
3. Run fixed, versioned task fixtures by feature with retries and cache disabled for baseline, then change one variable at a time. Record provider/model/prompt versions, input/cached/output token classes, every request attempt, task completion, actual versus estimated charge and failures.
4. Evaluate factual correctness, citations, source coverage, permissions and privacy isolation before accepting token/context changes.

Until those inputs exist, actual tokens per feature, cached-token ratio, provider requests per feature, cost per task, cost per plan and before/after financial savings remain **unavailable**, not zero.
