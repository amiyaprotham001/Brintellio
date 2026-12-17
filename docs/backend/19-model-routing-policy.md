# Model Registry and Routing Policy

**Date:** 2026-12-15  
**Status:** COMPLETE AND VERIFIED  
Model/provider execution status: NOT STARTED.

## Provider and Model Verification Status

No AI model provider is configured in the source, package dependencies or reported environment. The proposed `AI_AND_PROCESSING.md:22-25` vendors are candidates only: OpenAI, Google Gemini, Anthropic Claude, Mistral, Groq and OpenRouter. Vercel AI SDK is mentioned in `docs/architecture/README.md:21` as an architectural candidate, not a provider configuration. No inference API credentials, model IDs, verified model rates or cache-capability evidence was found.

| Provider candidate (research only) | Configured model IDs / versions | Capabilities, limits and official pricing source | Prompt-caching verification | Status |
|---|---|---|---|---|
| OpenAI | None | Unverified; pricing/API/model source must be selected and recorded before enablement. | Not evaluated; not configured. | NOT STARTED |
| Google Gemini | None | Unverified; pricing/API/model source must be selected and recorded before enablement. | Not evaluated; not configured. | NOT STARTED |
| Anthropic Claude | None | Unverified; pricing/API/model source must be selected and recorded before enablement. | Not evaluated; not configured. | NOT STARTED |
| Mistral | None | Unverified; pricing/API/model source must be selected and recorded before enablement. | Not evaluated; not configured. | NOT STARTED |
| Groq | None | Unverified; pricing/API/model source must be selected and recorded before enablement. | Not evaluated; not configured. | NOT STARTED |
| OpenRouter | None | Unverified; upstream/route/model identity, price, capability and data handling would need per-model/provider verification. | Not evaluated; not configured. | NOT STARTED |

This table records candidates from owner-provided research; it does not select them, imply current API access, license, commercial terms, compatibility, free quota or capability. For the set of configured providers (empty), prompt-cache support verification is **not applicable**. No prompt cache is active or claimed. Before a candidate becomes an enabled model, verify its exact official provider documentation and live sandbox usage response under owner approval.

## Registry Contract

Keep non-secret, owner-controlled, versioned registry data separate from user-supplied requests. Initial registry ownership should be reviewed, versioned backend configuration under `/backend`, with enablement changes shipped through reviewed deployments; there is no need to add a database table/admin UI while no models are configured. The earlier `docs/research/AI_AND_PROCESSING.md:74` proposes `ai_model_registry`; reconsider a SQL/admin-managed registry only after an actual operational need for runtime model changes is demonstrated and the owner approves its migration/RLS/audit design. Never duplicate untrusted model IDs supplied by the browser or store provider secrets as registry data.

Required registry fields:

| Field group | Required values |
|---|---|
| Identity | `provider_id`, exact `model_id`, `model_version/revision`, `provider_api_version`, `registry_entry_version`, stable display label. |
| Capability | Explicit enum set for text, structured/schema output, tool calling, vision/image, audio input, audio output/TTS, speech recognition/STT, embeddings, streaming, batch and provider prompt caching. Each capability is `verified_supported`, `verified_unsupported` or `not_verified`, with official source. Never infer from model name. |
| Limits | Input/context tokens, output tokens, modalities/file limits, request rate, concurrent request, batch limits, token counting method, region, cutoff/window semantics; value + units + source/effective date or null if unverified. |
| Cost | Currency and unit rates for input, cache read, cache write, output, embeddings/audio/other billable units; pricing source URL, access/verification time, effective date, SKU/region and whether provider usage can report actual billable counts. Do not carry stale price into an enabled entry. |
| Prompt cache | Official docs URL, exact model eligibility, API field/semantics, stable-prefix/minimum-size rule, read/write token fields/rates, TTL/expiry, invalidation behavior, data-retention terms and evidence from a repeated live request's cache usage fields. |
| Privacy/commercial | Data region, training/retention terms, deletion, commercial permission, safety controls, required attribution and per-feature approved data classification. |
| Operational | Health/circuit state, finite deadlines, per-provider concurrency/rate configuration, max attempts, idempotency/billing semantics, error mapping and safe fallback IDs. |
| Governance | `status` (only `NOT STARTED`, `BLOCKED`, `IMPLEMENTED BUT NOT VERIFIED`, or `COMPLETE AND VERIFIED` as appropriate), verification owner/date, evidence URLs/test artifact, enable date and expiry/review date. Candidate entries remain disabled. |

An active entry must have no unknown required capability/limit/price/terms for the task it will run. Registry version is attached to every usage event and cache key. Disable a model automatically on expired verification, capability mismatch, unresolved price or unsafe provider outage.

Illustrative empty state (not an operational registry or executable configuration):

```json
{
  "registryVersion": 1,
  "verifiedAt": null,
  "models": [],
  "candidateProviders": [
    {
      "providerId": "openai",
      "configured": false,
      "models": [],
      "capabilities": {},
      "limits": {},
      "pricingSourceUrl": null,
      "promptCache": "not_verified",
      "verificationDate": null,
      "status": "NOT STARTED"
    }
  ]
}
```

Repeat candidate metadata for the other vendors only after a concrete task needs evaluation. Do not fill `models`, `limits`, price or verification date with placeholders that could be mistaken for facts.

## Task-to-Model Policy

Routing is server-owned. First gate on privacy, plan and budget, then capability and quality; only then optimize cost/latency among eligible models.

| Task class | Preferred capability tier | Quality/routing conditions | Explicit no-route cases |
|---|---|---|---|
| Language detection, coarse classification, tags, short structured extraction | Least-cost verified lightweight text/structured-output model, or deterministic code where reliable. | Fixed schema, language/domain golden set; model must meet precision/recall and calibration gates. Route deterministic rules first if they pass the same tests. | No model lacking input language, output schema/structured support or token limits. No generated labels treated as source fact without provenance. |
| Short summary / digest key points | Lightweight verified text model after source/license checks. | Source-anchored facts, publication/retrieval dates, attribution, bounded output and citation/source coverage tests. | No summary from inaccessible/unlicensed full text. No unsupported prompt-cache/schema capability. |
| Complex synthesis, Research, Verify | Stronger verified reasoning/synthesis model with adequate context and structured output; retrieval system must supply real evidence. | Quality gate includes conflicting evidence, source independence, citations, uncertainty and complete coverage. Use a tested capability-specific model, not a vendor-name assumption. | No model-only “fact check”, invented citations, model prior as evidence, insufficient context or unsupported tools. Do not semantic-cache as substitute. |
| Private document Q&A / assistant | Verified text/reasoning model with required input/output schema; only compact authorized RAG context. | Cross-user isolation, injection resistance, locator citation, retention/region and quality checks; reauthorize sources each turn. | No unverified retention policy, no arbitrary context IDs/URL tools, no full-PDF or unbounded conversation. |
| Translation / simplification | Verified language-capable translation or text model, selected by language pair and privacy terms. | Human bilingual rubric for meaning, named entities, numbers, tone and citation/locator alignment; preserve original as canonical. | No language pair not verified; no “automatic” detection/quality promise without result. |
| Embedding | Specialized verified embedding model only. | Dimensions, normalization, languages, batch/rate, price, retention and retrieval benchmark version recorded. | Never send embedding task to a general model. No vector provider until measured gain and owner approval. |
| Transcription / speech recognition | Specialized verified STT provider/model. | File/stream formats, language, speaker/word timestamps, privacy, duration/quota and quality validated. | No general LLM substitute for audio recognition. Unsupported format/language fails explicitly. |
| Speech generation/listening | Specialized verified TTS provider/model and actual voice/format capabilities. | Verify supported languages/voices, output format, duration/price, latency, rights and private storage. | No general LLM used to claim audio generated. Do not invent voices or persistent public media URLs. |

### Selection Algorithm

1. Resolve task from a server enum; never accept arbitrary provider/model/price/cache override from client.
2. Resolve verified actor, plan (Free/Pro), platform/BYOK payer choice, privacy/data class, owner-approved provider allowlist and current quota.
3. Filter registry to enabled, non-expired entries with all required capability flags verified, allowed region/retention/commercial use, sufficient input/context/output capacity and healthy provider state.
4. Reject candidates whose input/output estimator, rate, budget reservation, timeout, batch/cache semantics or citation/output validation requirement is not known.
5. Reserve budget against plan, feature, user, workspace, request and global caps. The cap is the minimum remaining budget across scopes.
6. Rank eligible models by **already-passed quality tier first**, then verified total cost, latency and provider availability. The cheapest model that does not meet quality threshold is not eligible.
7. Execute one selected candidate under bounded timeout/output. Record actual provider/model/version and usage. Fallback only to a preapproved compatible entry, within remaining budget/deadline and idempotency/billing guarantees.
8. If no candidate remains, fail closed with a truthful unsupported/unavailable/limit result; allow separately tested deterministic/metadata-only output with an explicit label. Do not report fake AI success.

### Plan and BYOK Rules

- Platform-managed credentials are default for both plans. Free users cannot create, submit or store a personal provider key; enforce in API and entitlement logic, not merely hide a form.
- Pro may opt into BYOK only for providers/models whose API terms, capability, privacy and key-handling flow are verified. BYOK does not change quality requirements, tenant isolation, prompt/content policy, quotas, output/input caps, route permissions or abuse controls.
- User-supplied model names are mapped to server-allowed registry IDs. Never pass arbitrary endpoint/base URL/provider name from BYOK settings (SSRF/credential exfiltration risk).
- Personal keys are encrypted by an owner-approved managed key design, decrypted only in a narrow provider adapter, redacted from all logs, rotated/revoked/deleted on request and never stored in registry or cache key. This mechanism is not implemented/selected yet.
- Maintain separate platform financial ledger vs BYOK token/task telemetry. Display spend only when provider gives reliable data and owner approves the representation.

## Prompt Caching Verification Protocol

For each configured provider/model/version independently:

1. Open current official API/model documentation and confirm feature availability, exact request prefix semantics, minimum cacheable prefix, cache read/write usage fields, pricing and cache expiration/invalidation.
2. Verify the provider accepts the request shape and model in the intended region/account with an approved sandbox key; record docs URL/access date and account/region caveats.
3. Run a deterministic repeated request with stable system/tool/template prefix and different variable user input; capture provider-reported total and cached input tokens, cache-write events/cost, model/version, latency and result equality/quality.
4. Test prefix change, prompt/tool/schema version, expiry/TTL and revocation. Confirm cache miss after changes and no cache hit crossing private user/tenant/resource scopes.
5. Mark supported only when official docs plus actual response usage verify behavior; otherwise status is unsupported/unverified and adapter sends no cache-specific fields. Do not infer from a fast second response or vendor marketing.

Current outcome: no configured providers, so there are no active-provider rows to verify and no prompt caching is active. Vendor candidate rows remain unverified as above.

## References

- `docs/research/AI_AND_PROCESSING.md:3,22-25,46-76,80-84,262-264` is a proposed provider/router/registry contract, not configured API access.
- [Supabase JWT/provider data boundaries](https://supabase.com/docs/guides/auth/jwts)
- Provider-specific model capability, prompt-cache and price sources must be added here only after provider selection; none is claimed by this document.
