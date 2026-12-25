# API Provider And Credential Requirements

**Prepared:** 2026-12-17  
**Purpose:** List the proposed APIs, feature mapping, required credentials, data limitations, and setup inputs before implementation.  
**Status:** Provider roster is a proposal, not an assertion that these integrations are implemented or enabled.

## Executive Summary

The recommended first version uses the owner-provided OpenAI-compatible AI proxy and a small set of public content APIs. The public metadata/search APIs below do not require a secret key for basic requests. OpenAlex has a free API key option that increases its daily request budget; it is recommended, not a hard prerequisite. Email delivery and server-generated audio are optional integrations and require a provider decision before they can be enabled.

The current codebase already has a private AI proxy client restricted to `https://myaiprovidor.onrender.com/v1`, plus generic AI task contracts, background-job infrastructure, private Supabase storage, and Supabase auth. It does **not** currently have verified models, registered feature job handlers, or the domain routes/persistence needed to make the listed product features operational. This report selects a proposed provider set; it is not a deployment or service activation.

## Proposed Provider Set

| Provider/API | Features using it | Authentication/key | What it supplies | Important limits and rights |
|---|---|---|---|---|
| Owner AI proxy: `https://myaiprovidor.onrender.com/v1` | Research synthesis, claim assessment, translation, assistant/document Q&A, optional digest summaries | Owner-provided bearer API key; backend only | OpenAI-compatible `chat/completions`; the existing client also expects structured JSON-schema responses for structured tasks | Must verify the exact model IDs, supported structured-output mode, context/output limits, embedding endpoint, token usage response, pricing, and request limits. Current adapter does not support audio generation. Do not assume the API key alone establishes model capability or price. |
| GDELT DOC 2.0: `https://api.gdeltproject.org/api/v2/doc/doc` | Discover, topic/article search, research/verify web-news evidence, digest inputs, alert checks | No API key for the public endpoint | Searchable global-news article metadata and article URLs; can return article-list JSON | Search coverage and fields are provider-dependent. GDELT's API can throttle/fail; the live endpoint returned HTTP 429 during this report's check. Do not scrape or republish full article text by default. Check current API behavior and usage terms at implementation time. |
| OpenAlex Works API: `https://api.openalex.org/works` | Scholarly Discover, research/verify scholarly sources, digest, topic trends | No key for basic use; a free API key is recommended to raise the daily budget; higher usage can be pay-as-you-go | Scholarly work metadata, abstracts where available, open-access locations, concepts/topics, authors and dates | OpenAlex documents its data as CC0, but not every linked full text is open or reusable. Its API may return external, untrusted text; escape/sanitize it before display. Keep a hard request budget if a paid usage tier is enabled. |
| Crossref REST: `https://api.crossref.org/works` | Scholarly discovery, research/verify citation metadata, DOI resolution, digest | No sign-up or API key for public REST API; include a contact `mailto` in requests for the polite pool | Publisher-deposited DOI metadata, titles, authors, dates, links, license metadata, and abstracts in some records | Crossref says almost all metadata is not subject to copyright, but some abstracts may be copyrighted. Store/display metadata with attribution and license-aware handling; do not treat every abstract as unrestricted full text. |
| arXiv API: `https://export.arxiv.org/api/query` | Research/Discover for arXiv-covered fields, scholarly alerts and digest | No API key | Preprint metadata, abstract, categories, author and abstract/PDF links | Terms require no more than one request every three seconds across all machines under our control. Metadata is CC0; PDF/source redistribution is not allowed unless the paper's license permits it. Link to arXiv instead of proxying PDFs. |
| Supabase Auth, PostgREST and private Storage | All authenticated features; user/workspace data, tasks, documents, conversations, alerts, reading progress, RLS | Project URL + publishable/anon key; server-only secret/service-role key for trusted backend operations | Identity/JWT, Postgres, RLS, object storage, durable product state | The current migrations include some primitives, not all feature tables/adapters. Add owner-scoped migrations and RLS per feature; never put service-role credentials in browser variables or client bundles. |
| Browser Web Speech API (`SpeechSynthesis`) | Optional Listen/read-aloud fallback | No API key | Reads text using voices available on the user's browser/device | Voice/language availability varies by device/browser. It does not create a durable MP3/audio asset and therefore is not equivalent to persisted server-side audio generation. |
| Resend Email API: `https://api.resend.com` (optional) | Optional email delivery for Alerts/Digest | Server-only Resend API key, authorization `Bearer re_...` | Transactional email delivery | Not required for in-app alerts. Resend documents a default 10 requests/second per team; domain verification, sender policy, consent/unsubscribe, bounce handling and delivery retries still need implementation. |

## Feature-to-API Map

| Product feature | Proposed API/data flow | Persistence and async work | Key needed? |
|---|---|---|---|
| Discover, Topics, Sources, Articles | Query GDELT for web news and OpenAlex/Crossref/arXiv for scholarly records; normalize to one source DTO while retaining provider/source URL, retrieved time, publication time, license/availability facts and provider ID. Implement the existing UI paths `/api/v1/discover`, `/topics`, `/sources`, `/articles`, and follow/save operations. | Cache normalized metadata with source-version/provenance; user follows/saves remain owner-scoped. Provider calls need bounded concurrency, timeout, caching and per-provider backoff. | No mandatory source key. Optional OpenAlex free key recommended. |
| Research | Validate the existing research submission DTO; search configured source adapters; pass only authorized/licensed source excerpts and stable source IDs to the AI proxy for a source-cited synthesis. Implement history/detail/retry/cancel routes used by the UI. | Durable owner-scoped task and result/source records; background job for multi-provider work; persist partial/limited results and failure category. | AI proxy key; no required content-source key. |
| Verify | Search the same source adapters for evidence; ask the AI proxy to classify claims only against fetched evidence; validate every returned citation against the server-created source set. | Durable claim, evidence, source and assessment records; async job status, retry and history. Do not represent this as a truth guarantee. | AI proxy key; no required content-source key. |
| Digest | Select normalized saved/followed or configured source items, optionally summarize with AI proxy, and return source-linked items. | Owner-scoped digest preferences and generated snapshots; scheduled job and idempotent delivery records. Email is optional; in-app digest requires no mail provider. | AI proxy key only for AI summaries; Resend key only for email delivery. |
| Assistant | Persist conversation/message DTOs. General answers use the AI proxy; documents context first verifies ownership/readiness, retrieves authorized document sections, then calls the proxy with those bounded excerpts. | Owner-scoped conversations/messages and task/result records. A retrieval result must retain document/page/section citation identifiers. UI streaming must be explicitly implemented; the existing proxy buffers responses and is not an SSE relay. | AI proxy key. |
| Translate | Map the UI's translation DTO to the existing AI `translate` task and validate/adapt its response. Add a separate, explicit `simplify` task/schema before advertising simplification; no such AI task exists in the current backend. Validate requested languages/styles against an explicitly configured capability list. Persist task/result and enforce request/usage limits. | Durable request ID/idempotency and result status if async; otherwise persist result/usage synchronously. | AI proxy key. Exact supported languages and model IDs must be confirmed; never advertise unsupported languages. |
| Documents and viewer/search/chat | Use existing Supabase private Storage and signed upload grants. Add the missing UI DTO adapter, owner-scoped list/status/delete/retry, safe extraction, viewer/search and authorized chat retrieval. Prefer local parsing/OCR components where available; expose only completed/scan-clean assets. | Private object storage plus `storage_assets`, extracted page/section records, job state and owner-scoped chat. Document text and prompt content must not be placed in generic job `input_ref`; pass asset references and resolve them server-side. | Supabase config/secrets; AI proxy key only for document chat. Local parsers need no external API key. An external OCR fallback is a separate optional decision. |
| Listen/Audio | First version can play permitted user-owned audio and offer browser `SpeechSynthesis` read-aloud. Map library/history to the UI DTO and store listening progress. | Store owner-scoped progress and media metadata; generated audio files require an approved server-side TTS provider and private storage lifecycle. | No key for browser read-aloud; a TTS key is required for server-generated/persisted audio. Existing AI proxy adapter explicitly does not support audio generation. |
| Alerts | Persist user alert definitions and preferences; schedule checks against the same permitted public source adapters; create in-app alert history only when matching content is found. | RLS-protected alert/preferences/history tables, durable scheduler/job, deduplication by alert/source version, retry/dead-letter handling. Optional email delivery via Resend. | No source API key required in the initial public-source set; Resend key only for email notifications. |

## Credentials And Inputs To Collect

### Required For The Proposed First Version

1. **AI proxy API key:** owner-provided key for `https://myaiprovidor.onrender.com/v1`. Keep it in the backend deployment secret manager as `AI_PROXY_API_KEY`; never send it through chat, commit it, or use a `NEXT_PUBLIC_` variable.
2. **AI model information:** exact model ID returned/supported by the proxy; model context and output-token limits; whether it supports JSON Schema/structured output and embeddings; token-counting method; current input/output price or confirmation that usage is charged to the owner's account. The existing backend has no model registration, so these are required before enabling AI features.
3. **Supabase project config:** `SUPABASE_URL`, publishable/anon key, server-only `SUPABASE_SECRET_KEY` (or legacy service-role key), and production frontend origin. If already present in the deployment, do not resend. Store server-only values in secret management.
4. **Contact email for polite API requests:** a non-secret project contact email to send as `mailto` to Crossref; optionally use it in descriptive User-Agent headers for public providers.

### Optional, Only If The Related Capability Is Approved

1. **OpenAlex free API key:** recommended for a higher daily budget; basic requests can be tested without it. Do not enable paid usage without a budget cap and owner approval.
2. **Resend API key:** only if Alerts or Digest must send email; otherwise keep those notifications in-app.
3. **TTS provider key and model/voice choice:** only if server-generated, downloadable/persisted audio is required. There is no such support in the configured AI proxy adapter today. Until selected, use browser speech synthesis as a clearly labeled read-aloud fallback or keep generated audio disabled.
4. **OCR provider key:** only if local PDF/image parsers and OCR cannot meet the accepted format/quality requirements. Prefer a local OCR engine first to avoid external document disclosure and usage cost.

### Not Recommended For The Initial Integration

- Do not add NewsAPI or scrape arbitrary publisher pages as a shortcut to claim complete coverage. API availability, redistribution rights, text reuse, rate limits and costs must be reviewed for any additional news source.
- Do not store/serve arXiv PDFs from Brintellio unless the individual submission license permits it.
- Do not rely on a single source provider for fact-checking, claim that an empty result means no evidence exists, or invent a successful task when providers are unavailable.

## Security, DTO And Persistence Requirements

- Browser requests must go through the same-origin authenticated backend proxy or an authenticated Next server adapter; feature endpoints must verify the Supabase user JWT and derive `ownerId` from it, never from a request field.
- Keep UI DTOs compatible with the current contracts under `src/lib/{research,verify,discover,assistant,translate,documents,audio,alerts}`. Use strict Zod request/response validation at the backend boundary and generated/shared contract tests to detect drift.
- Persist product state in migrations with Row Level Security and owner/workspace isolation. Store provider provenance, stable source IDs, source URLs, publication/retrieval timestamps, license facts and incomplete-coverage/failure status.
- Use idempotency keys for mutations and job creation; owner-scope history, task detail, retry, cancel, document access, saved resources, conversations, audio history, alert schedules and results.
- Bound provider timeouts, response bytes, fan-out, concurrency, request rates, AI token/context sizes and per-user job admission. Cache public metadata respecting each provider's policy; never cache private AI results across owners.
- Persist only necessary document excerpts under an explicit retention policy. Do not send private documents to the AI proxy until the user-facing disclosure/consent and provider data handling terms have been checked.
- Add integration tests using deterministic fake providers and PGlite for authorization, schema validation, idempotency, error/retry handling, persistence and tenant isolation. Real-service smoke tests are separate opt-in checks and must not be represented by mocked tests.

## Coverage And Cost Expectations

- “Free API” means no mandatory key/fee for the documented basic access; it does not mean unlimited, always available, complete, or licensed for redistribution of every linked item.
- Combining GDELT, OpenAlex, Crossref and arXiv broadens coverage but cannot guarantee that every relevant source, language, region or claim is indexed. Show source counts, timestamps, source links, unsupported coverage and uncertainty.
- GDELT is a news discovery/index service; the product should link to publishers rather than assume full-text hosting rights. Scholarly APIs primarily supply metadata/abstracts and lawful open-access links, not universal full text.
- The AI proxy may incur charges on the owner's account. Configure usage ceilings and report token/usage data when available. The existing backend's AI registry and runtime wiring must be completed before product features can call it.
- E-mail, server TTS and external OCR may create additional per-use costs and disclose user content to another processor; leave disabled until provider, budget, privacy terms and retention are approved.

## Current Codebase Integration Gap

- `backend/src/ai-routes.ts` provides a generic `/api/v1/ai/tasks` route only when an `AiGateway` is injected. The current server does not wire that gateway, and `backend/src/model-registry.ts` has an empty model registry.
- `backend/src/jobs/handlers.ts` has an empty handler registry. Generic queue tables and worker mechanics exist, but feature jobs cannot run without actual handlers.
- The private AI proxy adapter supports chat completion and embeddings, not TTS. Its call path expects the configured endpoint to support the documented OpenAI-compatible request/response shape.
- The frontend currently calls feature paths such as `/api/v1/research`, `/api/v1/verify`, `/api/v1/discover`, `/api/v1/digests`, `/api/v1/assistant/**`, `/api/v1/translate`, `/api/v1/documents/**`, `/api/v1/audio/**`, and `/api/v1/alerts/**`; matching feature backend route families/persistence are not currently present.
- No provider API key was added, no live provider was called successfully as an application integration, and no deployment/service was changed while preparing this report.

## Official References

- GDELT DOC 2.0 API overview: https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
- Crossref REST API and metadata reuse notes: https://www.crossref.org/documentation/retrieve-metadata/rest-api/
- OpenAlex API overview, free key and CC0 data notes: https://docs.openalex.org/how-to-use-the-api/api-overview
- arXiv API manual: https://info.arxiv.org/help/api/user-manual.html
- arXiv API terms and 3-second request interval/content reuse terms: https://info.arxiv.org/help/api/tou.html
- Supabase Data API: https://supabase.com/docs/guides/api
- Resend authentication/rate-limit overview: https://resend.com/docs/api-reference/introduction
- Web Speech API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API
