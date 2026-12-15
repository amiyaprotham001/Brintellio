# Brintellio Frontend Readiness Matrix

**Status:** current-state baseline and action policy as of the accepted 2026-12-13 audit, not deployment certification. A route, component, mock, proposal or schema does not prove a service works. For design intent see [the UX specification](FRONTEND_UX_SPEC.md); navigation is in [the map](PRODUCT_NAVIGATION_MAP.md).

## Readiness Vocabulary And CTA Policy

Readiness is assigned **per operation and environment**, not just per page. Show the least optimistic applicable status. An environment with an unverified deployment never inherits another environment's status.

| Status | Required evidence | Allowed UI and CTA behavior |
|---|---|---|
| **Live** | Approved contract, configured target, real authorized end-to-end success and failure evidence for this operation in the relevant environment. | Enable only supported actions; reflect actual loading, permission, success and error outcomes. A live page can still contain pending actions. |
| **UI ready, backend pending** | Route and client interaction exist, but required contract, service or target deployment is missing or not verified. | Route may be opened to show useful UI and a persistent, plain-language dependency explanation. Do not enable a submit/mutation that cannot complete; show an adjacent reason. A local-only navigation, validation, theme or reading action may remain enabled and must be labeled with its real scope. Never report backend success. |
| **Planned** | Product or operational capability is only a future direction; no confirmed delivery or service. | Show a concise status and relevant non-operational navigation. Do not expose a functional-looking create/send/play/save control, waitlist, ETA, pricing, credential or usage metric unless separately approved and implemented. |
| **Unavailable** | An otherwise eligible capability cannot be used now: service/configuration missing, connectivity failure or verified service-side unavailability. | State what cannot be done and preserve entered data safely where possible. Offer a genuine retry only when meaningful; explain why disabled actions are disabled. Do not conflate with an empty list, denial or validation error. |

Permission denied, loading, genuine empty, validation failure, server error and success are **runtime states**, not substitutes for readiness. An unknown service state is not Live. Permission failures must not disclose whether another user's resource exists. A failed request must not become an empty state. Do not infer backend health from a browser-only flag or a route returning HTML. Navigation to an existing status page can remain enabled even when its underlying operation is not.

## Current Capability Register

No production operation was verified live in the accepted audit. "Implemented locally" means source code exists, not that a configured target, provider or real user workflow was exercised. Tests marked mocked are not backend integration tests.

| Surface / operation | Current state | Evidence and boundary | Allowed current behavior |
|---|---|---|---|
| Public home, features, about and static navigation | UI ready; static interactions are local | Actual public routes and page tests; no service required to read them | Render factual, approved content and working links; do not market pending capabilities as active. |
| Pricing | UI ready; billing/prices planned | Pricing page exists; pricing and billing are undecided | Explain pricing status without price, plan, entitlement or checkout claims. |
| Contact | UI ready, backend pending | Local validation only; no delivery channel | Explain that values are not sent; do not label local validation as message delivery or offer a send CTA. Owner/backend blockers: an approved secure delivery target, abuse controls, and a reviewed handling and retention policy. |
| Privacy and terms | UI ready, approved content pending | Both routes are unpublished status notices | Keep unavailable status prominent; do not imply an effective policy or legal commitment. |
| Login, registration, verification, reset, sign-out, profile/password | UI ready, target service unverified | Supabase SSR Auth code exists; current configuration, live operations, email and deployment were not verified in the accepted audit | In a configured deployment show existing validated forms; distinguish configuration and service failure. Promote an operation to Live only after safe environment-specific validation. |
| Theme | Local browser interaction | `next-themes` selection; not an account-synced service | Allow light, dark and system selection; describe browser-local persistence. |
| Overview and onboarding | UI ready, backend pending | Overview issues six feature-specific requests, not a dashboard aggregate; corresponding feature handlers are absent. No fixture data is shown by the current overview. | Show orientation and honest unavailable/first-use content; do not claim live status, personal metrics or activity without evidence. |
| Discover, Digest, Sources, Topics, Articles | UI ready, backend pending | Feature clients and proposed contracts exist; corresponding handlers and configured service not verified | Allow navigation and explain unavailable feed/content/saving; never substitute stories, publishers, sources, dates, summaries or follows. |
| Research and Verify | UI ready, backend pending | Client submission/task/report UI and proposed contracts; no verified jobs or providers | Do not submit or claim a task, result, evidence, citation, verification or completion until supported by an approved service. |
| Documents, viewer and document chat | UI ready, backend pending | Client UI and proposed upload/view/chat contracts; no verified Worker target, upload signer, object storage (including R2), finalization, parser, range-stream service, retrieval or AI provider | Gate upload/view/search/chat on returned capabilities and validated responses. Browser file checks are preliminary; the service must validate and authorize uploads, content ranges and citation references. No example file contents, upload success, parsed text or citations. Mocked tests are not integration verification. |
| Assistant and Translate | UI ready, backend pending | Client capability/task UI; no verified provider or service | Do not offer enabled generation or invent supported languages, messages, translations or answers. |
| Listen/audio | UI ready, backend pending | Browser player exists; catalog, media generation and history service unverified | Only play an actual authorized returned asset when supported; no fabricated audio, transcript, queue or listening progress. |
| Library, collections, notes/highlights | UI ready, backend pending | Client interactions and proposed contracts; no matching persistence handlers | Do not create, save, remove, or claim synchronization without a verified service response. Distinguish unavailable from a genuinely empty library. |
| Alerts and notifications | UI ready, backend pending | No verified alert, scheduler, delivery or notification service | Show explanation; do not present active monitoring, counts, schedules, preferences or history. |
| Workspace and projects | UI ready, local backend implemented, target unverified | Three same-origin Next.js product handler files and local DTOs exist; migration and authenticated CRUD against the configured database were not verified | Keep legacy behavior isolated and do not remove it. Do not claim Worker support or live data without deployment-specific proof. If an eligible environment is verified, enable only confirmed owner-scoped CRUD. |
| Developer overview/docs | Planned | Status/documentation routes exist; no supported public developer API | Explain status and navigate between informational pages; do not present internal routes as public API. |
| Developer keys, usage, webhooks | Planned | No key lifecycle, usage ledger or webhook delivery service | No operational actions, keys, endpoints, events, histories or zero-valued usage figures. |
| Advanced settings | Planned or unavailable per operation | Language/region, account notification/privacy controls, MFA/session management, connected AI providers, usage/subscription, export and deletion are not verified services | Label each control and reason; do not imply account-wide persistence, privacy changes, export, deletion or provider connection. |

## Activation Gate

For each operation, product and backend owners must approve its actual target, method, authentication, request/response schema, authorization, capability semantics, errors and relevant data/retention expectations. The frontend then verifies response validation and state handling, and tests success, empty, denied, invalid, unavailable and failure paths against an isolated real integration environment. Confirm provenance for source-bearing output and safe logging for private data. Only then can that operation be marked Live for that environment. These are acceptance conditions, not instructions to implement backend logic in Next.js or components.

Current product calls are relative same-origin `/api/v1/*`; the only actual product handlers are workspace/project routes. The Cloudflare Worker base URL, bearer-token behavior and feature services claimed in the modified architecture document are not verified. Do not switch off legacy functionality or invent a Worker endpoint during the transition. Contract proposals and client parsers are not backend approval.

## Route And Operation Gates

The route-level intent and prohibited data are defined in [the UX specification](FRONTEND_UX_SPEC.md); the reference comparison and historical baseline are [here](COMPETITOR_FRONTEND_BENCHMARK.md). These additional gates prevent an informational route from being mistaken for an operational capability.

| Existing routes or utility | Present action that can remain available | Pending/planned operation that must not be portrayed as live |
| --- | --- | --- |
| `/`, `/features`, `/about` | Read truthful static content and navigate. | Claims that an unverified workflow, statistic or testimonial is real. |
| `/pricing`, `/contact`, `/privacy`, `/terms` | Read the current status; local contact validation only with not-sent disclosure. | Checkout, actual contact delivery, approved pricing or effective legal documents. |
| Auth pages and `/auth/callback` | Existing forms and safe navigation in a properly configured environment, with honest failures. | Real account, email, callback or deployment success without service confirmation. |
| Search, `/app`, discover, digest, sources, topic/article | Open status pages and supported local controls. | Backend search, feed, stories, sources, following, saving or personal activity without confirmed data. |
| Research, verify, assistant, translate | Enter a safe draft where useful; read capability explanations. | Generation, verification, citations, task completion or supported language claims without a verified service response. |
| Documents and document reader | Navigate to status and use local file selection only when the UI does not imply upload. | Storage, upload completion, parsing, reader text, chat or citation locations without validated responses. |
| Listen | Show unavailable state; play only a real authorized asset if the environment supports it. | Generation, transcripts, histories or invented catalog items. |
| Library, collections, notes, alerts | Navigate and explain service readiness. | Saved records, synchronization, annotation, monitoring, notifications or delivery without real service confirmation. |
| Workspace and project routes | Retain existing legacy paths and local CRUD implementation; use only where that environment is verified. | Claiming Worker migration, real project persistence, RLS verification, teams or cross-feature associations without evidence. |
| Settings | Local theme selection; Auth form operations only in a configured environment. | Account synchronization, security controls, export or deletion without verified contracts. |
| Developer overview, docs, keys, usage, webhooks | Informational navigation and planned status. | Public API, key lifecycle, usage numbers and webhook delivery without approved contracts. |

No production service was exercised during the accepted audit or this specification work. A real failure can temporarily make a previously Live operation Unavailable; an unavailable response never establishes an empty account or zero usage.

## Owner And Legal Checklist

Before publishing privacy or terms content, the product owner and legal counsel must establish and approve the applicable facts and wording. The following remain unresolved, not statements of current policy:

- Actual data collected and processing purposes.
- Processors and other recipients.
- Storage locations, retention periods, and deletion processes.
- Cookies and similar technologies.
- An approved contact method.
- Governing terms, effective date, and jurisdiction.
