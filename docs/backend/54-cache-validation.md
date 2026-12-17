# Cache Validation

**Validated:** 2026-12-17 UTC  
**Status:** LOCAL UNIT TEST MATRIX PASSED; NO LIVE/DISTRIBUTED CACHE TEST

## Cache Under Test

`ExactResponseCache` is a process-local bounded LRU with defaults of 256 entries and a 60,000 ms TTL. `AiGateway` uses it only for task contracts whose cache policy is `exact`; research synthesis, verification, explanation and assistant reply bypass it. Before a hit is returned, the gateway re-authorizes the actor/workspace and validates the cached output against the task schema. Keys include actor, workspace, permission version, prompt version, source versions, task, provider/model/version, key mode, registry version and validated input. The cache is neither durable nor shared across instances.

## Test Matrix

All cases below are covered by `backend/tests/unit/ai-gateway.test.ts` and pass in the local Vitest run. The targeted cache file run passed 22 tests; the full backend suite passed 129 tests across 15 files.

| Scenario | Result | Evidence / boundary |
|---|---|---|
| Exact cache miss | PASS | First eligible classify request executes the mocked provider path and reports `miss`. |
| Exact cache hit | PASS | Same exact normalized input/scope with a different request ID returns `hit`; no second provider executor call. |
| Expired cache | PASS | Fake clock advanced to the exact `expiresAt` boundary; `get()` returns a miss. |
| Changed source version | PASS | Changing the canonical authorized source version returns a miss. |
| Changed prompt version | PASS | Independent gateway with a different prompt version returns a miss. |
| Changed permission version | PASS | Independent gateway with a different permission version returns a miss. |
| Permissions revoked / stale private result | PASS | Authorization denial occurs before cache return; the request fails `FORBIDDEN` and does not invoke the executor. |
| User A versus User B | PASS | Shared cache instance: actor B misses after actor A populated the same input. |
| Workspace isolation | PASS | Shared cache instance: a different workspace misses; original actor/workspace can still hit its own entry. |
| Stale source response | PASS | A source version change misses; authorization is repeated before use. This tests key/authorization behavior, not live source refresh or deletion propagation. |
| Concurrent identical request | PASS for duplicate-billing prevention | Same idempotency key during an in-flight mocked provider request executes the provider once and records one usage event. The concurrent duplicate receives `DUPLICATE_REQUEST` rather than joining/waiting for the first result. |

Existing gateway tests also check output validation on cache lookup, citation/source authorization, and request accounting on cache hits. Provider transport tests cover conditional ETag/304 caching, LRU bounds, and coalescing concurrent identical GET requests with a single mocked fetch; those tests do not establish any production provider cache hit rate.

## Interpretation and Gaps

- The unit tests prove local key-scope and invalidation behavior for the tested cases; they do not prove RLS, race-free ACL changes across processes, durable-cache deletion, or distributed cache consistency.
- The application cache currently has no measured production hit, miss, expiry, stale rejection, false-match, or invalidation rates. Semantic response caching is not implemented.
- The 500/500 hit/miss experiment in `52-performance-baseline.md` intentionally forces a 50% hit ratio; it is not an operational rate.
- Cross-user/workspace tests use a shared in-process cache instance and synthetic identities. Repeat privacy and deletion checks against a real isolated database and multiple backend instances before enabling persistent/shared cache behavior.
