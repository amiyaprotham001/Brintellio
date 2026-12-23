# Central AI Gateway

**Status:** IMPLEMENTED BUT NOT VERIFIED FOR PROVIDER EXECUTION

All future AI work must enter through `backend/src/ai-gateway.ts` (`AiGateway.run`). Features must not instantiate vendor SDKs, choose arbitrary models/endpoints, or make direct provider calls. The gateway owns task validation, plan and permission checks, model selection, input/output bounds, exact-cache lookup, usage reservation/settlement, BYOK access and accounting events.

## Current Boundary

- The model registry is intentionally empty. No inference provider, SDK, platform key, or AI endpoint is configured. Requests therefore fail closed with `MODEL_UNAVAILABLE` before reserving credits or invoking an adapter.
- The authenticated `POST /api/v1/ai/tasks` route funnels requests through the gateway and rejects client-supplied actor/model/provider settings. Server startup conditionally constructs and injects an `AiGateway` only when Supabase, provider credentials, and a current verified model registry are configured; the default empty registry keeps it disabled. Subscription/entitlement and budget provisioning remain incomplete.
- An owner-supplied OpenAI-compatible proxy adapter exists for the fixed chat-completions and embeddings paths, but it is not injected or enabled. The credential shown in chat is masked and was neither stored nor used.
- `planFor` and `authorize` must resolve trusted server-side entitlement and permissions. Client-provided plan, actor, provider, model, price, capabilities and limits are never authoritative.
- At least one compatible verified model is required for a task. The gateway may try a later candidate only after an explicitly safe-to-fallback provider error; it does not retry or fall back after ambiguous/billable timeout outcomes. Reusing a request ID with different canonical input now returns an idempotency conflict; old stored results without a verified fingerprint fail closed.
- Task inputs/outputs are schema validated. The adapter must use the verified model tokenizer for preflight input counts and enforce the supplied output cap. Invalid/unknown token usage is stored as unavailable, not fabricated.

## Safety and Billing

1. Resolve the user's entitlement and requested task permission server-side.
2. Require a model that is enabled and has a verified task capability, input/output limits, documentation, pricing, and verification date.
3. Count input with the model's verified tokenizer and enforce the task/model context limits.
4. Check an exact private cache using actor, workspace, permission version, prompt version, source versions, task, model/version/key mode and registry version.
5. Atomically reserve the estimated maximum platform cost against user and workspace budgets. BYOK reserves zero platform cost but remains metered. Budget absence/exhaustion fails closed.
6. Invoke each compatible candidate at most once with a finite deadline and output bound. Continue to another candidate only for an explicitly safe, non-billable fallback error; retries after ambiguous/billable timeout outcomes remain disabled until provider idempotency and billing semantics are verified.
7. Settle with provider-reported actual cost if present; otherwise settle from provider-reported token counts and verified rates as an estimate. Missing usage or ambiguous timeout retains the reservation for reconciliation. Never infer token counts.
8. Validate output and record model, provider, task, workspace/user, key mode, token/cache usage, estimated/actual cost, duration and error state.

The ledger stores USD in integer micro-units. `actual_cost_micros_usd` is null unless the adapter reports actual billed cost; rate-derived cost remains `estimated_cost_micros_usd`. If token usage is missing after an attempted request, the reservation is held as ambiguous rather than released. The `reserve_ai_usage` and `settle_ai_usage` RPCs are transactionally idempotent for a request/reservation.

## Token-Saving Controls

Implemented: bounded context/output, server-side model capability routing, structured task schemas, exact response caching, and source-version cache invalidation. Existing source deduplication is separate and may reduce downstream context after rights and authorization checks.

Not active: provider prompt caching, semantic response cache, embeddings/vector RAG, document summaries/chunk retrieval, and provider batching. These need verified provider capabilities, tenant-safe source retrieval, retention approvals, quality benchmarks, and documented invalidation before enablement. Exact response cache is process-local, bounded, short-lived and never shared across actors/workspaces; unsafe task classes opt out.

## Verification Gate

Before enabling an adapter, select a provider and exact model/version; review official API, capability, limit, price, privacy/retention and commercial terms; test usage and timeout/billing semantics; configure an approved platform secret; provision plan budgets/entitlements; provide the user-JWT-scoped repository and secret manager; add adapter contract/integration tests; and have the owner approve production enablement. See `34-model-registry.md`, `35-byok-security.md`, `36-token-accounting.md`, and `37-ai-cache-policy.md`.
