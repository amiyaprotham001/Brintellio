# Performance Baseline

**Measured:** 2026-12-17 UTC  
**Status:** LOCAL SYNTHETIC BASELINE ONLY; NO PRODUCTION SLO OR LOAD CLAIM

## Scope and Runtime

This baseline uses the current local source tree. The backend is Hono 5.0.3, the frontend is Next.js 15.5.29, and the observed runtime is Node v26.15.0 / npm 11.21.3. Both root and backend package engine declarations require Node `<26`; this runtime is outside the declared range, so measurements are exploratory and must be repeated on a supported runtime before release decisions.

No production endpoint, Supabase database, provider, queue, or browser was contacted. The backend health and AI gateway measurements ran in-process; they exclude TCP/TLS, reverse proxy, Cloudflare, auth provider, remote database, and provider latency.

## Measured Results

| Area | Evidence | Result | Interpretation |
|---|---|---|---|
| Backend API latency | 25 warmups, then 500 sequential calls to `createApp().request('/api/v1/health')`; body consumed. | 500/500 HTTP 200, 0 non-200. p50 0.072 ms, p95 0.150 ms, p99 0.245 ms; min 0.044 ms, max 0.908 ms. | In-process health-route dispatch only, not network/API SLO latency. Percentiles are descriptive for this single run. |
| API process resources | Same 500-call run; `process.cpuUsage()` and RSS sampled before/after. | CPU user 63,000 us, system 15,000 us. RSS 84,455,424 to 102,477,824 bytes. | Short-run CPU and endpoint RSS samples are noisy; RSS delta is not peak memory and is not an application capacity result. |
| AI gateway exact-cache path | 25 warmups, then 500 unique synthetic classify inputs each run once as a miss and once as an exact hit; executor, usage store and plan store mocked. | Miss p50/p95/p99 0.075/0.154/0.186 ms. Hit 0.064/0.135/0.212 ms. 500 misses, 500 hits, 500 executor calls for misses, zero executor calls for hits, zero test failures. | A microbenchmark of gateway control flow and memory cache. Hit p99 was not lower in this run. It is not an upstream-provider or production comparison. |
| AI test fixture resource sample | Same cache experiment. | CPU user 78,000 us, system 0 us; RSS 68,517,888 to 85,860,352 bytes. | Endpoint samples only; no peak sampler, no real provider, no concurrent load. |
| Frontend production build | `npm run build` (Next.js 15.5.29). | Passed; 19 static pages generated. First Load JS: shared 103 kB; `/` 116 kB; `/app` 210 kB; `/app/research` 154 kB. Middleware 67.1 kB. | Build-reported bundle sizes, not browser download, parse, render, LCP, INP, CLS, or transfer-compressed measurements. |
| Correctness suites | Backend `npm test -- --reporter=dot`; root `npm test -- --reporter=dot`. | Backend 15 files / 129 tests passed in 2.18 s. Frontend 72 files / 749 tests passed in 20.68 s. | Functional tests, not load tests. The frontend suite emitted duplicate React key warnings for `topic-story-1`, plus existing localStorage/script warnings. |

The AI cache run used a fixed synthetic output and a fake model registration with mock usage. Its token fixtures were 10 input and 5 output tokens on each measured miss, zero cached-input tokens, and null actual provider cost; hits recorded null input/output usage and zero response-cache inference cost. Those are test fixtures, not measured customer tasks or provider bills. The 50% hit ratio was imposed by the benchmark workload and is not an observed application hit rate.

## Not Measured

| Requested metric | Status and reason |
|---|---|
| Remote API latency and P50/P95/P99 | Not measured. No backend deployment/API origin was available for this run. |
| Database query time / query plans | Not measured. No live database was queried, and repository logs do not separate database spans from end-to-end request duration. |
| Production cache hit rate | Not measured. Only a forced-replay synthetic workload ran. |
| Provider requests per feature | No active model registry or production provider invocation was present; no real feature traffic was sampled. |
| Real input/output/cached tokens and cost per task | Not measured. No verified active model, real provider usage, or billable provider call was used. |
| Queue wait/latency and failure rate | No live queue workload was run. Worker code can emit queue counts and oldest queued age, but there is no sampled deployment telemetry here. |
| Sustained CPU, peak memory, event-loop delay | Not measured under representative concurrency/load. RSS samples above are not peak measurements. |
| Browser load performance | No browser run or field telemetry. The production build alone cannot establish user-perceived load time. |

Existing backend request logs record end-to-end handler `durationMs` and RSS. AI usage records provider-reported tokens, cache status, duration and usage source when the gateway is invoked. The worker can emit queue counts/oldest queued age plus CPU/RSS. These hooks do not constitute a collected production time series or separate DB/provider timing spans.

## Reproduction Notes

The one-off local health harness warmed `createApp()` with 25 in-process `app.request()` calls, then timed 500 sequential health calls with `performance.now()`, consumed each response body, and sampled status, RSS and CPU usage. The one-off cache harness warmed the gateway with 25 requests, then issued 500 unique classify inputs followed by one exact replay each using mocked executor, usage, entitlements, authorization and plan dependencies. No benchmark harness file was added.

For a representative baseline, repeat on a supported Node version with a fixed deployed region, authenticated route, safe isolated database/provider fixtures, agreed concurrency and task corpus. Collect trace-level DB/provider/queue spans and browser field/lab data before setting SLOs.
