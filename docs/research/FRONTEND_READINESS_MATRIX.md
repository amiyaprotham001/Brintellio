# Brintellio Frontend Readiness Matrix

> **Deployment target note (2026-12-23):** Any legacy Worker-base-URL or Next route transition references below are historical. Current target is Cloudflare Workers + OpenNext and Azure Linux VM; runtime and release gates are in `docs/production/07-deployment-authority-and-release-contract.md`.

**Status:** current-state baseline and action policy, updated 2026-12-16 for PROMPT 09. This is not deployment certification. A route, component, mock, proposal or schema does not prove a service works. For design intent see [the UX specification](FRONTEND_UX_SPEC.md); navigation is in [the map](PRODUCT_NAVIGATION_MAP.md).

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
| Discover, Digest, Sources, Topics, Articles | UI ready, backend pending | Feature clients and proposed contracts exist; no feed/article/topic/source handlers or enabled provider adapters. Article saving receives an explicit unavailable response from the document-only library. | Allow navigation and explain unavailable feed/content/saving; never substitute stories, publishers, sources, dates, summaries or follows. |
| Research and Verify | UI ready, backend pending | Client submission/task/report UI and proposed contracts; no verified jobs or providers | Do not submit or claim a task, result, evidence, citation, verification or completion until supported by an approved service. |
| Documents, viewer and document chat | UI ready, backend pending | A private Supabase storage adapter, signed grants, quota/job/document schema and injected processors exist; frontend `/api/v1/documents/*` routes, a deployed worker, configured parser/OCR/scanner/search index and AI provider are not verified or connected. | Gate upload/view/search/chat on returned capabilities and validated responses. Browser file checks are preliminary; the service must validate and authorize uploads, content ranges and citation references. No example file contents, upload success, parsed text or citations. Mocked tests are not integration verification. |
| Assistant and Translate | UI ready, backend pending | Client capability/task UI; no verified provider or service | Do not offer enabled generation or invent supported languages, messages, translations or answers. |
| Listen/audio | UI ready, backend pending | Browser player exists; catalog, media generation and history service unverified | Only play an actual authorized returned asset when supported; no fabricated audio, transcript, queue or listening progress. |
| Library, collections, notes/highlights | UI ready, local document-only handlers and owner-scoped schema; target unverified | Current frontend contracts now have same-origin handlers and persistence for collections, processed private document saves, and document notes/highlights. Article/research/topic resources are explicitly unavailable. | Show real empty states from the database. Explain that non-document resource types are unavailable; never turn unsupported sources into saved records. Target Supabase application and document upload workflow remain unverified. |
| Alerts and notifications | UI ready, backend pending | No verified alert, scheduler, delivery or notification service | Show explanation; do not present active monitoring, counts, schedules, preferences or history. |
| Workspace and projects | UI ready, local backend implemented, target unverified | Three same-origin Next.js product handler files and local DTOs exist; migration and authenticated CRUD against the configured database were not verified | Keep legacy behavior isolated and do not remove it. Do not claim Worker support or live data without deployment-specific proof. If an eligible environment is verified, enable only confirmed owner-scoped CRUD. |
| Developer overview/docs | Planned | Status/documentation routes exist; no supported public developer API | Explain status and navigate between informational pages; do not present internal routes as public API. |
| Developer keys, usage, webhooks | Planned | No key lifecycle, usage ledger or webhook delivery service | No operational actions, keys, endpoints, events, histories or zero-valued usage figures. |
| Advanced settings | Planned or unavailable per operation | Language/region, account notification/privacy controls, MFA/session management, connected AI providers, usage/subscription, export and deletion are not verified services | Label each control and reason; do not imply account-wide persistence, privacy changes, export, deletion or provider connection. |

## Activation Gate

For each operation, product and backend owners must approve its actual target, method, authentication, request/response schema, authorization, capability semantics, errors and relevant data/retention expectations. The frontend then verifies response validation and state handling, and tests success, empty, denied, invalid, unavailable and failure paths against an isolated real integration environment. Confirm provenance for source-bearing output and safe logging for private data. Only then can that operation be marked Live for that environment. These are acceptance conditions, not instructions to implement backend logic in Next.js or components.

Current product calls are relative same-origin `/api/v1/*`. Local handlers now cover workspace/projects, document-only global search, document-only Library/collections, and document-only notes/highlights. The Cloudflare Worker base URL, bearer-token behavior, document frontend routes, and other feature services are not verified. Do not switch off legacy functionality or invent a Worker endpoint during the transition. Contract proposals and client parsers are not backend approval.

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

## PROMPT 09 Module Delivery Status

The statuses below report local code and configured dependencies as of 2026-12-16. **Implemented locally** is not **Live**: Supabase targets, migrations, providers, and end-to-end deployment are not verified. Provider-independent modules were connected only where the existing frontend already makes the matching request and the repository has an authorization-safe resource. No missing endpoint or provider response is filled with example data.

| Group | Module | Status | Evidence / boundary |
|---|---|---|---|
| A — Workspace and core | User profile | Implemented locally; target unverified | Existing authenticated Supabase Auth Server Action updates only the current user's `full_name`; email/profile display comes from `auth.getUser()`. |
| A — Workspace and core | Workspace | Implemented locally; target unverified | Existing owner-scoped personal workspace route, RLS migration, UI loading/empty/error states. |
| A — Workspace and core | Projects | Implemented locally; target unverified | Existing owner-scoped create/read/update/delete handlers and project UI; local tests mock Supabase. |
| A — Workspace and core | Membership | Blocked | No membership/invitation contract, member table, or frontend request. The current workspace is personal. |
| A — Workspace and core | Permissions | Partial: personal owner only | RLS and route checks enforce owner access. No team roles, sharing, or permission-management contract exists. |
| A — Workspace and core | Global search | Partial and disabled by default | `GET /api/v1/search` uses an owner-scoped full-text RPC over ready document sections and reports unavailable types in `meta`; it returns unavailable until `DOCUMENT_SEARCH_ENABLED=true` after worker/index verification. |
| A — Workspace and core | Library | Partial: collections and document API only | Collection UI and owner-scoped saved-item handlers exist. The document-save handler accepts only ready documents, but the document viewer/upload workflow does not yet provide a connected save control. Article/research/topic types return unavailable and are not persisted. |
| A — Workspace and core | Notes | Partial: processed documents only | Owner-scoped note CRUD, collection association, and optional page/section source reference. |
| A — Workspace and core | Highlights | Partial: processed documents only | Owner-scoped highlight CRUD requires exact user-supplied text and a source location; no article source is enabled. |
| A — Workspace and core | History | Blocked | No history route or table. Browser back navigation is not account history or a persisted activity log. |
| B — Discover and news | Discover | Blocked | No feed handler or production-enabled source adapter. |
| B — Discover and news | News aggregation | Blocked | Provider registry has no enabled adapters; publisher/legal/quota gates remain. |
| B — Discover and news | Topic management | Blocked | No topics persistence/handler or source-backed topic contract. |
| B — Discover and news | Source management | Blocked | No source directory handler or enabled source adapter. |
| B — Discover and news | Personalized feed | Blocked | No approved feed inputs or persisted user/source preference contract. |
| B — Discover and news | Trend discovery | Blocked | No verified aggregation window, source coverage, or trend service. |
| B — Discover and news | Event timeline | Blocked | No event grouping service or provenance-backed source records. |
| B — Discover and news | Article comparison | Blocked | No article records/content sources; publisher content is not reproduced. |
| B — Discover and news | Digest | Blocked | No verified feed or digest generation/delivery service. |
| C — Research | Research workspace | Blocked | Frontend task UI exists; no research task persistence route/worker is configured. |
| C — Research | Research planning | Blocked | No verified planner model/provider or task service. |
| C — Research | Research execution | Blocked | No research worker/provider or source ledger service. |
| C — Research | Literature review | Blocked | Academic providers are documented but none are registered/enabled in the runtime. |
| C — Research | Academic discovery | Blocked | OpenAlex/Crossref/Europe PMC are registry candidates, not enabled adapters or live credentials. |
| C — Research | Citation assistant | Blocked | No source retrieval and citation validation workflow; citations must not be invented. |
| C — Research | Research report | Blocked | No persisted research evidence/report service. |
| C — Research | Research history | Blocked | No research job/history table or handler in the app API. |
| D — Verify and evidence | Claim extraction | Blocked | Requires an enabled, evidence-grounded AI workflow that is absent. |
| D — Verify and evidence | Evidence search | Blocked | No external evidence search service is enabled. |
| D — Verify and evidence | Source comparison | Blocked | No article/source corpus or retrieval handler. |
| D — Verify and evidence | Evidence classification | Blocked | No verified model, evidence rules, or persistence. |
| D — Verify and evidence | Contradiction detection | Blocked | No independent evidence corpus or classification service. |
| D — Verify and evidence | Uncertainty reporting | Blocked | No verification task/results service; AI inference cannot be presented as independently verified fact. |
| D — Verify and evidence | Verification report | Blocked | No durable evidence/source ledger or report API. |
| E — Documents and assistant | PDF reader | Blocked at frontend workflow | Private storage/signing and processing foundations exist, but document UI upload/view routes, deployed workers, range streaming, and configured parsers are absent. |
| E — Documents and assistant | Document chat | Blocked | No document frontend API/retrieval adapter or enabled AI model. |
| E — Documents and assistant | Document intelligence | Blocked | Processing interfaces exist; malware scanner, extraction/OCR providers and worker deployment are not configured. |
| E — Documents and assistant | Document comparison | Blocked | No document comparison API or approved analysis model. |
| E — Documents and assistant | Report intelligence | Blocked | No report analysis/provider workflow. |
| E — Documents and assistant | Personal knowledge assistant | Blocked | Document search foundation exists, but permission-aware RAG and AI provider are not enabled. |
| E — Documents and assistant | AI Assistant | Blocked | Model registry is empty and no assistant handler/provider is configured. |
| F — Translate and audio | Translation | Blocked | No configured translation provider or task handler. |
| F — Translate and audio | Language detection | Blocked | No configured language service; UI capability claims are not backed by a provider. |
| F — Translate and audio | Listen | Blocked | No verified catalog/history API or generated authorized audio result. |
| F — Translate and audio | Text-to-speech | Blocked | Provider interface exists; no actual provider/voice or worker is configured. |
| F — Translate and audio | Speech-to-text | Blocked | Provider interface exists; no actual provider/worker is configured. |
| F — Translate and audio | Audio briefing | Blocked | Provider/job interfaces exist; no source-resolution repository/provider deployment. |
| F — Translate and audio | Audio summaries | Blocked | Provider/job interfaces exist; no configured provider or persisted frontend workflow. |
| G — Alerts and notifications | Alerts | Blocked | No alert persistence/API. |
| G — Alerts and notifications | Monitoring rules | Blocked | No source polling service, rule evaluation worker, or rule contract. |
| G — Alerts and notifications | Daily digest | Blocked | No feed, scheduler, or digest delivery service. |
| G — Alerts and notifications | Scheduled notifications | Blocked | No timezone-aware scheduler or idempotent delivery worker. |
| G — Alerts and notifications | Notification preferences | Blocked | No persisted preference API. |
| G — Alerts and notifications | Email notifications | Blocked | No configured email provider or approved delivery/abuse/retention policy. |
| H — Developer and admin | Developer API | Blocked | Internal same-origin UI routes are not a public developer API. |
| H — Developer and admin | API keys | Blocked | No key lifecycle, hashing, scopes, revoke, or audit service. |
| H — Developer and admin | Usage dashboard | Partial accounting only | AI/audio/storage accounting schemas exist, but no complete user-facing usage API or billing reconciliation. |
| H — Developer and admin | Admin operations | Blocked | No admin identity/role authorization or admin-only handler. |
| H — Developer and admin | Audit logs | Blocked | No append-only actor/action audit table or API. |
| H — Developer and admin | Feature flags | Blocked | No persistent/admin-controlled flag service; UI capability responses remain local to implemented contracts. |
| H — Developer and admin | Provider health | Blocked | Candidate inventory is documentation only; no enabled adapters or health API. |

## Owner And Legal Checklist

Before publishing privacy or terms content, the product owner and legal counsel must establish and approve the applicable facts and wording. The following remain unresolved, not statements of current policy:

- Actual data collected and processing purposes.
- Processors and other recipients.
- Storage locations, retention periods, and deletion processes.
- Cookies and similar technologies.
- An approved contact method.
- Governing terms, effective date, and jurisdiction.
