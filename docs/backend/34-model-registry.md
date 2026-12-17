# Provider and Model Registry

**Status:** CONTRACT IMPLEMENTED; NO VERIFIED MODELS CONFIGURED

`backend/src/model-registry.ts` defines the server-owned registry contract. `modelRegistry.models` is empty by design. No capabilities or pricing are inferred from model names. Existing provider candidates in `19-model-routing-policy.md` remain research-only and are not model registrations.

Every future model row must record:

| Field | Meaning |
|---|---|
| `providerId`, `modelId`, `modelVersion` | Exact provider route, stable API model identifier and revision. |
| `inputLimit`, `outputLimit` | Verified token limits; null blocks execution. Record tokenizer/counting semantics and API/region in supporting evidence. |
| `modalities` | Explicit verified input/output modalities (text, image, audio, etc.). |
| `capabilities` | Explicit `verified_supported`, `verified_unsupported` or `not_verified` for text, structured output, audio output, embeddings, streaming, prompt caching and batch. |
| Input, cached-input and output prices | Integer USD micro-units per million tokens plus official `priceSource`; unknown rates block execution. Cached rate must be verified before cached-token costing. |
| `officialDocumentation`, `verifiedAt`, `availability` | HTTPS primary documentation, evidence date and disabled/enabled state. Only owner-approved, current registrations may be enabled. |

The current runtime `isModelRunnable` additionally requires a verified supported capability, enabled state, context limits, input/output prices and official evidence. The deployment change that enables a row must carry the complete capability/price/retention review and owner approval; keep disabled when any task-specific requirement is unknown.

## Owner-Supplied Private Proxy Candidate

The owner confirmed this unified proxy is intended as Brintellio's shared, platform-managed AI provider, not as an individual user's BYOK credential. The supplied URL is `https://myaiprovidor.onrender.com/v1`; it is described as OpenAI-compatible, with chat completions, Responses, Anthropic-compatible Messages and embeddings endpoints. The supplied chat examples use `auto` or `auto:fast`; embeddings use `auto` or a model family. This information is a candidate description, not independent endpoint, protocol, security or terms verification.

`backend/src/private-ai-proxy.ts` implements bounded server-only support for the supplied `/chat/completions` and `/embeddings` paths. It does not currently implement `/responses`, `/messages`, audio generation, streaming, automatic retries or a provider credential-validation probe. `AI_PROXY_BASE_URL` and `AI_PROXY_API_KEY` are paired server settings; the base URL is restricted to the exact HTTPS host and `/v1` path. The API key belongs in the deployment secret manager, not source, browser settings or logs. The credential displayed in chat was redacted, so no usable key was configured or sent.

The proxy's routing chain behind `auto`/`auto:fast` is dynamic and its exact model/version, tokenizer, limits, capabilities, regional availability, cached-token behavior, pricing and billed-usage format are unknown. No authoritative documentation or price source was supplied. Consequently no `private-ai-proxy` model row is registered or enabled, the production server does not inject this adapter, and gateway requests continue to fail closed. Configure the key only after these facts and server-side budget/secret integrations are verified; the proxy address and endpoint list alone do not satisfy the model activation gate.

Exact model ID/version, official documentation, limits/tokenizer, structured output/streaming/embeddings/audio/batch/prompt-cache support, provider-reported usage semantics, prices, availability/region, data retention/training, commercial use and BYOK validation behavior all remain unresolved. Do not populate the registry or enable a route until those facts are verified and approved.
