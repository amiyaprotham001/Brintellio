# Brintellio Frontend UX Specification

> **Deployment target note (2026-12-23):** This is UX intent, not hosting guidance. Vercel/Worker/API assumptions in this document are superseded by Cloudflare Workers + OpenNext and Azure Linux VM. Current deployment contract: `docs/production/07-deployment-authority-and-release-contract.md`.

**Status:** proposed, reviewable UX specification for every actual frontend route in the accepted 2026-12-13 audit. It is not an implementation report, a backend contract, legal/marketing copy, or evidence of a live service. Use with [navigation map](PRODUCT_NAVIGATION_MAP.md), [readiness matrix](FRONTEND_READINESS_MATRIX.md), [P05 visual direction](PREMIUM_VISUAL_DESIGN_SPEC_P05.md), and [API integration map](FRONTEND_API_INTEGRATION_MAP.md). In any conflict, current source and an approved backend contract establish actual behavior; this document describes intended behavior subject to those gates.

Parts A5/A6 were not found in the repository or supplied in this task. The [task benchmark](COMPETITOR_FRONTEND_BENCHMARK.md) records dated public-reference observations and historical screenshots, with significant authenticated and visual gaps. It is research input, not proof of competitor quality or page acceptance.

## 1. Product And Design Principles

Brintellio is an Information, Research & Knowledge Intelligence Platform. A person can Discover, Understand, Verify, Listen and Remember without being forced through a sequential flow. The differentiator is continuity between original source, evidence, interpretation and personal knowledge. Wherever a handoff is not supported by a verified capability, present its readiness and do not simulate it.

Use P05's Evidence Desk: warm paper and ink, mineral teal, editorial titles, restrained surfaces and calm information density. Preserve existing semantic tokens, typography, themes and primitives. A Source Trail places returned publisher/source, publication date and retrieval date near content, distinctly labelled and not guessed. Distinguish original text, permitted excerpt, AI interpretation, evidence status and uncertainty. Do not imply verification proves truth. Citation links must resolve only to actual authorized returned source records. Use rules, spacing and reading hierarchy rather than nested decorative cards.

## 2. Shared Screen Contract

The following rules apply to **every route section** below. Route entries specify job, top-to-bottom hierarchy, actions, data, URL/selection, exceptions and dependency; they inherit this complete state, responsive and accessibility contract. A state marked inapplicable below does not require a misleading placeholder.

### Universal states

| State | Required treatment |
|---|---|
| Loading / skeleton | For an actual async request, show a labelled, non-interactive skeleton matching content shape and announce loading with a polite status. Avoid implying known records or numbers. Static pages have no service-loading skeleton. |
| First-use empty | Show only after a successful authorized response establishes an empty owned collection or no prior activity. Explain a useful next step only if the action is available; otherwise explain its readiness. Do not call a missing service empty. |
| No results | After a successful filtered/search response, retain the query and controls, state no matches and allow clearing or changing filters. No-results is not applicable to static content and non-search forms. |
| Unavailable / disabled | Explain the missing service/configuration or capability persistently, near affected controls. A disabled action has an adjacent text reason; if a native disabled element cannot receive focus, the reason remains in normal reading order. Do not show a fake loading loop, result, metric, record or enabled operation. |
| Permission denied | On an actual authorization failure show an access-safe message without confirming another user's resource. Offer a safe parent route or sign-in if appropriate, without promising access. Public static content has no resource-permission state. |
| Validation | Keep values on invalid input, associate field errors with labels, focus an error summary or first invalid field after submission, and do not send an invalid request. Validation is not applicable without input. |
| Server/network error | Keep safe input and last confirmed content when appropriate; distinguish it from denial and unavailable. Show persistent, actionable recovery and retry only when meaningful. Avoid exposing internals or private payloads. |
| Success | Display only after the relevant service confirms the operation; announce it and update the affected region. Local-only actions must say they are local. Critical outcomes remain visible beyond a toast. Static navigation success is arrival at the destination. |

For async tasks, separate accepted, queued, running, completed, partial, failed and cancelled only when reported; never equate request acceptance with a result. On destructive actions, describe the affected object and consequences in a named confirmation dialog; return focus safely. For uncertain mutation outcomes do not silently retry an expensive action or claim failure/success: preserve input and use only approved idempotency/reconciliation behavior.

### Breakpoints, themes and accessibility

- **375px:** one reading column, wrapped metadata, stacked controls and actions, compact gutters, navigation drawer, no page-level horizontal scrolling. Dense structured content may have a labelled, keyboard-scrollable region when reflow would destroy meaning. Player and overlays must not obscure focused controls.
- **768px:** retain a comfortable reading measure; use a compact rail/drawer, two columns only when each remains usable, and wrap rather than truncate essential labels. Filters may use a labelled disclosure with active-filter summary.
- **1440px:** stable grouped sidebar, centered content measure, optional secondary context rail for filters, contents or evidence. Do not stretch long prose or add empty hero whitespace.
- All routes use semantic headings, one main landmark, labelled controls, visible focus, logical tab order, touch-friendly targets, text reflow and zoom. Dialogs trap/restore focus; menus and disclosures expose state; errors and status changes are announced without interrupting the user unnecessarily. Do not rely on color, hover, placeholder text or icon alone. Support reduced motion. The same hierarchy and accessible contrast apply to light, dark and system theme.
- For document viewers, audio and dynamic reports also provide keyboard-operable controls, clear accessible names and nonvisual alternatives when actually returned/available; do not assert that arbitrary third-party source content is accessible. No autoplay. Preserve scroll position and focus when loading additional items or changing a panel.

### URLs, data and capability gates

Use existing paths and valid existing URL state; don't invent an endpoint, request field, storage behavior or persistence promise. Opaque identifiers and cursors must be encoded and validated according to an approved contract. Preserve applied filters, sort, selected task, project and return path across navigation and safe authentication where supported. A refresh/back/forward operation restores supported URL state; transient form drafts are not silently represented as persisted. Use a safe parent link for direct-entry detail pages. Never put access tokens, sensitive draft text, private document contents or other secrets into a URL.

All product API, feature DTO, storage, authorization and capability details are unverified unless the readiness matrix explicitly says local workspace/project handlers exist. Those handlers are same-origin Next.js legacy behavior, not a verified Cloudflare Worker integration. Auth is Supabase SSR/server actions; live deployment and actual account operations remain unverified. Feature-specific controls below describe their *intended outcome when the relevant operation becomes Live*, not authorization to invent a service. Existing UI may not yet satisfy every acceptance criterion here.

## 3. Public Routes

These pages inherit universal state and breakpoint rules. Static content needs neither loading nor no-results states; contact and auth forms use validation/error/success as noted. Public copy and legal wording require owner/legal approval and are intentionally not authored here.

### `/` Home

- **Job:** understand the platform's source-to-knowledge purpose and decide where to learn or enter.
- **Hierarchy:** public header; concise positioning; source-to-evidence journey; illustrative product explanation clearly marked as static; truthful capability/readiness context; links to features and account entry; footer.
- **Actions:** primary link to `/features` or, when account service is appropriately available, `/register`; secondary `/login`. No enabled CTA may promise an unavailable product operation.
- **Data/state:** approved product facts and current status only; no usage metrics, live research, user activity or invented testimonials. No filter, sorting, pagination or selection. Static preview is not user data. If auth is unavailable, account links can reach a truthful status/form rather than implying successful sign-up.
- **Layout/accessibility:** at 375 stack text and preview; 768 keep concise sections; 1440 use a bounded editorial layout. Preview is labelled and cannot masquerade as interactive evidence; keyboard links and headings follow reading order.
- **Dependency:** static route; account CTAs depend on unverified Supabase Auth. No live feature data required.

### `/features`

- **Job:** understand the journey and which workflows are actually available.
- **Hierarchy:** page heading; journey overview; ordered capability sections; readiness explanation; contextual account/help links; footer.
- **Actions:** navigate to relevant explanatory section or account entry; do not launch a backend-pending workflow as a working service.
- **Data/state:** approved capability descriptions and per-operation status; no manufactured feature examples, source citations, capabilities or benefits. Section anchors are local; no filter, sort or pagination. No-results and service-loading are inapplicable.
- **Layout/accessibility:** stack sections at 375, optional paired explanation at 768, readable editorial columns at 1440; anchors have visible focus and landmarks.
- **Dependency:** static route; actual capabilities require feature contracts in the readiness matrix.

### `/pricing`

- **Job:** learn whether pricing and account access are defined.
- **Hierarchy:** title; plain status; any owner-approved pricing information only; account and contact-status links.
- **Actions:** visit account entry or contact status; no checkout, plan selection or subscription action until verified.
- **Data/state:** no prices, free-tier limits, subscriptions, plan comparisons or billing totals without approved factual data. No query, filters or pagination; static states only.
- **Layout/accessibility:** at 375 use a single short column; at 768/1440 only use a comparison layout if real approved offerings exist. Preserve heading/table semantics if comparison is introduced.
- **Dependency:** pricing/billing decision and verified service are missing.

### `/about`

- **Job:** understand Brintellio's purpose and current project status.
- **Hierarchy:** purpose; source/evidence principles; verified organizational/product facts; links to features and contact status.
- **Actions:** open features; secondary contact. No service-dependent action.
- **Data/state:** only approved factual details; no fabricated team, history, customer, provider or certification. No filters/selection/pagination; static states only.
- **Layout/accessibility:** single editorial column at 375; controlled measure at 768/1440. Link text identifies destination.
- **Dependency:** approved product/organization facts, not an API.

### `/contact`

- **Job:** learn whether a message can be delivered and, if so, contact the organization.
- **Hierarchy:** title and delivery status; verified contact channel or clearly labelled local-only form; validation feedback; relevant links.
- **Actions:** while delivery is missing, local field validation may be offered only with an explicit not-sent label; no send action or success. If a verified channel is later available, submit only through its approved contract and report confirmed delivery status precisely.
- **Data/state:** user-entered form fields only; retain on validation/server error without logging or implying retention. No list filter/pagination. No message history, ticket ID or delivery confirmation without a response.
- **Layout/accessibility:** stack explanation and form at 375; at 768/1440 pair them only if labels remain readable. Inputs have visible labels, associated errors and an announced status.
- **Dependency:** contact endpoint, delivery, abuse controls and retention policy are unverified/missing.

### `/privacy`

- **Job:** find the status of privacy information and, when approved, the actual privacy policy.
- **Hierarchy:** title; prominent draft/unavailable status until approved; approved contents and sections only; related terms/contact status links.
- **Actions:** navigate local section anchors or related pages; no acceptance action.
- **Data/state:** no effective date, rights, processing/retention claims or policy copy without legal and operational approval. No search/filter/pagination; empty/legal-unavailable status is not a successful policy.
- **Layout/accessibility:** anchors and long text reflow at 375, optional contents rail at 1440; section headings and focus targets are semantic.
- **Dependency:** approved legal wording and verified operational facts; no current policy service.

### `/terms`

- **Job:** inspect the status of terms and, when approved, the actual terms of service.
- **Hierarchy:** title; prominent draft/unavailable status; approved sections/contents only; privacy/contact status links.
- **Actions:** navigate section anchors; no agreement or contract acceptance is implied.
- **Data/state:** no obligations, jurisdiction, effective date, pricing or enforcement claim without approval. No filter, pagination or backend result.
- **Layout/accessibility:** same legal reading/anchor pattern as `/privacy` at all widths.
- **Dependency:** legal and product approval; no active legal document verified.

## 4. Authentication And Protected Access

Auth pages preserve only a validated safe local `next` destination and query; do not expose credentials or tokens in the URL, console, analytics or error text. Authentication errors remain persistent and non-enumerating where appropriate. Form loading disables duplicate submission with an explanation and retains safe values; never retain or echo passwords after an outcome. Network/configuration, validation and expired-link states are distinct. Supabase server-side Auth calls exist; no live end-to-end workflow or deployment has been verified.

### `/login`

- **Job/hierarchy:** sign in and continue to the intended destination; brand/heading, labelled credentials, persistent status/errors, primary sign-in, recovery and registration links.
- **Actions:** submit only when configured; secondary recovery or registration preserves safe `next`. Success returns to safe destination, otherwise `/app`.
- **Data/state:** email and password; no result list/filter/pagination. Invalid input, incorrect credentials, unavailable config, network failure and successful redirect are distinct. Do not claim authentication on form validation alone.
- **Responsive/a11y:** single form column at 375, centered bounded form at 768/1440; proper autocomplete, password input and error association. Dependency: unverified Supabase Auth/session.

### `/register`

- **Job/hierarchy:** create an account; heading and readiness, labelled identity/credentials, validation, submit, sign-in and relevant legal-status links.
- **Actions:** request registration only when supported; explain whether verification is required using actual response/configuration. Preserve safe `next`.
- **Data/state:** only approved registration fields, validation and server response. No fake account, email delivery or verification success; no list/filter/pagination. Respect non-enumerating messaging.
- **Responsive/a11y:** bounded stacked form at every width; password requirements and errors are programmatically associated. Dependency: Supabase Auth, email/callback and approved legal status, not verified live.

### `/verify-email`

- **Job/hierarchy:** understand verification status and request another link where supported; status heading, explanation, email form, feedback, sign-in link.
- **Actions:** resend via actual Auth flow; never confirm delivery or verification solely from a request. Preserve safe next context if supported.
- **Data/state:** email and generic request outcome; invalid, unavailable, expired and failure states distinct. No filters/pagination. Do not display a fabricated delivery timestamp.
- **Responsive/a11y:** single column at 375/768/1440; announce form feedback. Dependency: unverified Supabase email delivery and callback configuration.

### `/forgot-password`

- **Job/hierarchy:** request account recovery; heading, labelled email, submit, generic status, link back to sign-in.
- **Actions:** request reset via actual service; no disclosure of account existence or guaranteed email delivery.
- **Data/state:** invalid email, unavailable config, service failure and generic accepted request; no list/filter/pagination or fake email timestamp.
- **Responsive/a11y:** compact single-column form; accessible error/status and correct autocomplete. Dependency: unverified Supabase Auth/email and callback.

### `/reset-password`

- **Job/hierarchy:** set a new password with a valid recovery session; status, labelled password/confirmation where required by the UI, submit, sign-in/recovery fallback.
- **Actions:** update only after authorized service confirmation; expired or invalid session links to recovery. Do not retain passwords on navigation.
- **Data/state:** validation, expired session, unavailable service, server error and confirmed success; no filter/pagination. Never show secret/token values.
- **Responsive/a11y:** single readable form at every width; label requirements and errors, avoid revealing passwords. Dependency: unverified recovery session and Supabase update operation.
- **Current implementation gap:** the existing update operation checks an authenticated Supabase user, not a recovery-specific session. The UI describes a signed-in password update; recovery-only enforcement remains pending an approved Auth contract and must not be claimed as implemented.

### `/auth/callback` and protected `/app/*`

- **Job/hierarchy:** process an Auth callback safely, then redirect to a validated local `next`; this handler is not a navigable page. Protected layouts validate the session before rendering private content.
- **Actions/state:** successful verification goes to safe destination; unavailable/failed/expired recovery returns to an appropriate auth page with a non-sensitive notice. No empty, filter, selection, skeleton or data display is applicable to the callback. A protected-route redirect must preserve safe pathname and query; middleware and layout fallback now carry a validated path, but deployed session refresh and fallback remain unverified.
- **Accessibility/responsive:** destination notice must be visible and announced; no layout changes inside the handler. Do not expose tokens, private content, or the existence of unauthorized resources.
- **Dependency:** Supabase server session/callback and safe redirect implementation; live flows unverified. URL fragments are not sent to the server.

## 5. Shared Application Shell

The five-entry grouping, full route mapping, account utilities and search behavior are specified in [PRODUCT_NAVIGATION_MAP.md](PRODUCT_NAVIGATION_MAP.md). Header order: navigation trigger when needed, current location/breadcrumb, search, notification entry, account/theme utilities. Keep one page `h1`, a skip link, active route indication and a stable main landmark. Do not manufacture a notification count, activity or signed-in identity; use only authorized returned identity.

- **Search:** labelled dialog with focus management, shortcut, service-returned type groups, safe destinations, genuine empty/no-results vs unavailable distinction, and keyboard selection as specified in the navigation map. Preserve query/page if supported. No matching local handler exists; the historical keyboard-focus failure below remains unverified in the accepted audit.
- **Notification entry:** opens a small persistent explanation while unavailable; do not expose a read/unread action or history until a verified service supports it. This is not a page route.
- **Account/theme:** authenticated account menu offers settings and sign-out when supported. Theme selection is browser-local light/dark/system; do not imply account synchronization. Menus restore focus on Escape/close. Account actions show persistent errors.
- **Responsive:** drawer at 375; drawer or compact rail at 768; grouped sidebar at 1440. Overlay traps focus, supports Escape and restores focus; labels remain available to assistive technology in a collapsed rail.

## 6. Product Routes

Every product route is protected. All future service actions below are gated by the [readiness policy](FRONTEND_READINESS_MATRIX.md); the listed dependencies are capability descriptions, not approved HTTP contracts. In addition to each route's explicit states, every applicable shared state in section 2 is mandatory. Filters, sort and pagination only operate on a validated response; preserve query-backed state where supported, and never fake results.

### `/app` Overview

- **Job/hierarchy:** orient a signed-in person and offer a nonblocking first-use path; title/status, optional dismissible orientation, concise entry links, then real recent resources/activity only if returned, followed by unavailable explanations.
- **Actions:** open Discover, Research, Library or Workspace; secondary dismiss orientation with explicitly browser/session-local scope. Do not enable unavailable creation shortcuts.
- **Data/URL:** authorized user identity and actual returned recent items only; no counts, recent activity or personal fixtures without real data. No overview-level filter/sort/pagination is specified. Current overview code makes six feature-specific requests, not an aggregate dashboard request; development fixtures are a separately labelled preview and are not real user data.
- **State/responsive/a11y:** no-data is not an empty account without a response. At 375 stack sections, 768 allow two compact groups, 1440 keep a focused content column. Dismissal and state changes are keyboard/announced.
- **Dependency:** overview aggregation unverified/absent; navigation itself is local. No invented analytics, content, task status or notification history.

### `/app/discover`

- **Job/hierarchy:** find attributable information; title/readiness, filter/search toolbar, applied-filter summary, attributed results, pagination and contextual links to topic/source/article.
- **Actions:** apply/clear filters; open a returned article; save only after a verified library service accepts it. Secondary source and topic navigation uses returned identifiers.
- **Data/URL:** returned headline, source/publisher, separate publication/retrieval dates, optional excerpt and provenance; query/topic/source/date/sort and cursor/page as supported. Selection preserves feed state for return. No invented stories, dates, sources, rankings or relevance scores.
- **State/responsive/a11y:** distinguish first-use empty, no matches, unavailable, denied and malformed/error responses. At 375 stack filters and use a linear feed; 768 wrap toolbar; 1440 allow a filter rail. Use list/article semantics and announced result changes.
- **Dependency:** discovery/source/article and save/follow contracts and services unverified.

### `/app/topics/[topicId]`

- **Job/hierarchy:** inspect an authorized topic and its source-backed coverage; topic identity/status, filter toolbar, returned stories and related topics.
- **Actions:** open returned story/source; follow/unfollow only when authorized and confirmed by a service.
- **Data/URL:** route topic ID, returned name/description/follow state, source/date/query/sort filters and pagination when supported. Preserve topic and applied filters; no fake follow, trend, count or story.
- **State/responsive/a11y:** unavailable, missing, denied and empty are distinct; provide parent `/app/discover`. At 375 stack, 768 wrap, 1440 allow secondary filter rail. Follow is a labelled stateful control and updates only after confirmation.
- **Dependency:** topic/feed/follow contracts and services unverified.

### `/app/sources`

- **Job/hierarchy:** find a source and understand returned provenance; title/status, search/type filters, source list, pagination.
- **Actions:** search/filter; open returned homepage or related content with clear external-link indication. No unsupported rating or follow action.
- **Data/URL:** actual name, source type, domain, homepage, returned recent content and reliability metadata only when supplied with methodology; retain query/type/cursor. Do not create source names, reliability claims or scores.
- **State/responsive/a11y:** distinguish no matches from unavailable/denied. At 375 linear list, 768 wrapped filters, 1440 optional filter rail. Each result is a semantic list item and external links have descriptive names.
- **Dependency:** source catalog contract/service unverified.

### `/app/digest`

- **Job/hierarchy:** scan sourced summaries; title/readiness, filter/group toolbar, source-attributed digest entries, pagination.
- **Actions:** open returned article or source; save or play only if a verified response and corresponding capability allow it.
- **Data/URL:** actual source, dates, summary origin, limitations and returned group labels; query/topic/source/date/group and pagination when supported. No invented digest, schedule, summary, generated timestamp or audio.
- **State/responsive/a11y:** distinguish unavailable from a successful empty digest. At 375 stack controls and entries, 768 wrapped toolbar, 1440 optional context rail. Label generated interpretation and announce results.
- **Dependency:** digest/source/summary, library and audio contracts/services unverified.

### `/app/articles/[articleId]`

- **Job/hierarchy:** read an authorized article and trace its source; return link, title and Source Trail, original/permitted content, labelled interpretation, citations/related items, available actions.
- **Actions:** open original source when a valid returned URL exists; save/listen only when verified and authorized. Return to originating list with context when possible.
- **Data/URL:** article ID and only returned title, publisher, author, publication/retrieval dates, content rights and summaries. No inferred body, copyright permission, source, citation, date or audio.
- **State/responsive/a11y:** missing, denied, unavailable and partial source information are distinct. At 375 single reading column, 768/1440 constrained measure with optional contents rail. Use article/headings, source links near claims and accessible external links.
- **Dependency:** article/source/library/audio contracts and services unverified.

### `/app/research`

- **Job/hierarchy:** ask a research question and inspect evidence; title/status, submission form, task history/filters, selected task progress, report with sources and limitations.
- **Actions:** submit a valid question only when service is verified; select a returned task, retry/cancel only if its actual response permits. Copy/open a returned source as secondary action.
- **Data/URL:** only reported question, scope/depth, task status, findings, evidence, citation records and limitations. Preserve `taskId`, valid filters and pagination across refresh/back; unique per-report fragment/heading IDs. No invented research, progress, sources or claims.
- **State/responsive/a11y:** distinguish task acceptance from completion, partial/failed/cancelled when reported; persistent errors and polite progress. At 375 stack form/history/report, 768 use disclosure for filters, 1440 optional history/context rail. Citations resolve to the correct actual report source.
- **Dependency:** approved research/task/evidence contract, authorized persistence, processing and citation resolution unverified.

### `/app/verify`

- **Job/hierarchy:** assess a claim against returned evidence; title/readiness, claim input, task/result, source evidence and uncertainty, optional actual history.
- **Actions:** submit only when service permits; select actual history and open returned evidence. Never label a claim universally true or false beyond an actual service-reported assessment and its limitations.
- **Data/URL:** claim, returned assessment/status, source provenance and limitations; task/history selection and pagination only when supported. Do not fabricate verdicts, corroboration, source records or confidence.
- **State/responsive/a11y:** validate claim, distinguish accepted/partial/failed; unavailable is not an empty verdict. At 375 single column, 768 stack evidence panels, 1440 optional evidence rail. Associate sources with findings and announce task status.
- **Dependency:** verification, evidence retrieval and task contracts/services unverified.

### `/app/documents`

- **Job/hierarchy:** manage authorized documents; title/readiness, capability status and upload entry, filters, document list and pagination.
- **Actions:** select/upload only when verified capabilities and secure storage grant allow it; open, retry or delete only when returned actions permit, with confirmation for deletion.
- **Data/URL:** actual file name, type, size, dates, processing state and service-supported formats/limits; applied query/status and cursor/page only when supported. No example user files, assumed formats, upload success or processing progress.
- **State/responsive/a11y:** distinguish no documents from service unavailable, unsupported file and failed upload. Preserve safe selection on failure. At 375 stack upload and list, 768 wrap controls, 1440 use compact side controls. File input works without drag-and-drop and errors are associated.
- **Dependency:** capability, upload grant, object storage, validation/finalization and document service contracts unverified. Storage is backend-owned; no frontend storage contract is invented here.

### `/app/documents/[documentId]`

- **Job/hierarchy:** read an authorized document and trace page-level context; document identity/status, viewer controls, document content, optional search and chat/notes context, download only if allowed.
- **Actions:** navigate pages/zoom/search only when returned capabilities and content support them; ask document questions or download only when verified and permitted. Parent link returns to document list with context.
- **Data/URL:** actual document ID, name, page reference/count, returned text/PDF or authorized viewer URL and citation references; keep valid page/search state only where supported. No fabricated file content, page count, chat answer or citation.
- **State/responsive/a11y:** viewer loading, inaccessible/expired document, unsupported rendering, no matches and chat unavailable are independent. At 375 viewer and panels stack; 768 use optional collapsible panel; 1440 side-by-side viewer/context when usable. All viewer controls have names and keyboard access; offer returned accessible text/alternative, not a false accessibility guarantee for PDF content.
- **Dependency:** authorized viewer/search/download/document-chat contracts, storage and parsing unverified.

### `/app/assistant`

- **Job/hierarchy:** ask questions with explicit context; capability/status, conversation list, active conversation and source trail, context selector, composer.
- **Actions:** choose only service-returned context, open actual conversations and send/retry only with confirmed support. Sources navigate to authorized returned resources.
- **Data/URL:** returned conversations, messages, source records, context and task status only; preserve selected conversation and filters only through supported state. Do not invent answers, chat history, citations, attachments or streaming behavior.
- **State/responsive/a11y:** maintain unsent draft on error, distinguish unavailable from no conversations; describe partial/failed responses. At 375 stack conversation list and composer, 768 use disclosure, 1440 use two columns. Label context, announce new messages/progress without stealing focus.
- **Dependency:** assistant capabilities, conversations, retrieval, provider and task contracts unverified; document context also depends on documents.

### `/app/translate`

- **Job/hierarchy:** translate or simplify text with known capabilities; readiness, language/style controls, labelled source input, output and attribution/status.
- **Actions:** choose only returned supported options and submit when verified; copy actual returned output as a secondary local action. Do not substitute a local translation.
- **Data/URL:** user input, returned languages/limits, actual result and relevant source/output labels; do not put private text in URL. No pagination; no assumed languages, translation, provider or accuracy.
- **State/responsive/a11y:** validate against real limits; retain input on failure; announce accepted/running/completed only if returned. At 375 stack input and output, 768/1440 pair only when readable. Label source/target and status, support keyboard copy.
- **Dependency:** translation capabilities, provider, task and privacy/retention contract unverified.

### `/app/listen`

- **Job/hierarchy:** find and play authorized audio; title/status, search, audio list, persistent player and returned transcript/history if supported.
- **Actions:** play/pause/seek actual authorized asset; queue/rate/resume only when advertised and available. Open original resource when linked.
- **Data/URL:** returned audio title, resource/source, duration, actual transcript and progress; query/cursor only if supported. No synthetic audio, elapsed history, voice, transcript or generation status.
- **State/responsive/a11y:** distinguish unavailable library, empty result, media failure/expired URL and progress-save failure. At 375 player remains compact without covering focus, 768/1440 use persistent bar and readable list. No autoplay; keyboard controls, accessible time/labels and transcript when actually supplied.
- **Dependency:** authorized audio catalog/media/history and capability contracts unverified.

### `/app/library`

- **Job/hierarchy:** find and organize saved knowledge; title/readiness, search/filter/sort, collection navigation, saved resources, pagination.
- **Actions:** open a returned resource or collection; create/move/remove only if confirmed supported and authorized, with deletion confirmation as appropriate.
- **Data/URL:** actual item titles/types, source/date metadata, collections and action permissions; preserve query/type/sort/page. No fabricated saved items, collections, counts or synchronized state.
- **State/responsive/a11y:** first-use empty requires successful response; distinguish no results, unavailable and denied. At 375 stack controls/list, 768 wrap, 1440 optional collection rail. Selection and destructive controls are labelled and confirmed.
- **Dependency:** library, saved-item, collection and authorized resource contracts/services unverified.

### `/app/library/collections/[collectionId]`

- **Job/hierarchy:** inspect a collection and its returned contents; parent link, collection name/status, supported actions, filters and items.
- **Actions:** open an item; rename/move/remove only with verified action permission and confirmed mutation. Safe return to `/app/library`.
- **Data/URL:** actual collection ID/name/items and available actions; preserve supported search/sort/page. No fabricated collection, count or item.
- **State/responsive/a11y:** missing, denied, empty and unavailable distinct. At 375 stack heading/actions/items, 768 wrap, 1440 optional context rail; confirmation dialog restores focus.
- **Dependency:** collection and saved-item contracts/services unverified.

### `/app/notes`

- **Job/hierarchy:** revisit and manage notes/highlights linked to authorized sources; title/readiness, filters/search, annotations and source references, pagination.
- **Actions:** open source; create/edit/delete only after supported and confirmed operations, preserving draft on validation/failure.
- **Data/URL:** actual annotation text, source/page references, timestamps and permissions; filters/sort/page only as supported. Do not invent note content, highlighted passages or source/page links.
- **State/responsive/a11y:** distinguish empty, filtered no-results, unavailable and permission denial. At 375 stack toolbar/list/editor, 768 disclosure for filters, 1440 optional source context. Editor labels/errors and delete confirmation are accessible.
- **Dependency:** annotations, resource authorization and persistence contracts/services unverified.

### `/app/alerts`

- **Job/hierarchy:** manage monitoring only when supported; title/readiness, capability explanation, actual alerts, editor/history/preferences as available.
- **Actions:** create/edit/pause/resume/delete only on returned action capabilities and confirmed service outcomes; notification preferences only if returned and editable.
- **Data/URL:** real alert criteria, schedules, statuses, last/next checks and notification history only when returned; no invented monitoring, frequencies, delivery, counts or schedules. Preserve selected alert/edit draft safely; no unsupported pagination.
- **State/responsive/a11y:** unavailable is not zero alerts; distinguish invalid form, permission, processing and failed delivery if reported. At 375 stack list/editor, 768 allow disclosure, 1440 optional editor panel. Controls and status changes are named/announced.
- **Dependency:** alert configuration, scheduler, notifications and delivery contracts/services unverified.

### `/app/workspace`

- **Job/hierarchy:** manage a personal workspace and its projects; identity/status, project actions, project list, actual related resources/activity when supported.
- **Actions:** open/create an authorized project, then update UI only after confirmed mutation. Offer related features only with actual service capability.
- **Data/URL:** real personal workspace/project names, descriptions, IDs and returned permissions; no fabricated project, activity, members or collaboration. No arbitrary project cursor promised: current local list is unbounded and pagination is not implemented. Preserve chosen project context where supported.
- **State/responsive/a11y:** genuine empty needs successful response; distinguish unavailable, denied, validation and mutation failure. At 375 stack form/list, 768 wrap, 1440 use a compact list and optional context. Accessible field labels and confirmation.
- **Dependency:** local same-origin workspace handlers exist; configured database migration/authenticated CRUD and Worker replacement are unverified. Do not remove or break legacy behavior pending a safe approved migration.

### `/app/workspace/projects/[projectId]`

- **Job/hierarchy:** review and manage an authorized project; parent link, project identity/status, actual description/actions, supported related resources and activity.
- **Actions:** edit or delete only if authorized and confirmed; open returned related resources. Return to workspace after confirmed deletion or denial without exposing another owner's data.
- **Data/URL:** encoded project ID and supported workspace context, actual name/description/actions; preserve context in current supported state. No fabricated related research, files, saves or activity.
- **State/responsive/a11y:** distinguish missing/denied/unavailable from no related resources; preserve edit draft on failure and confirm deletion. At 375 stack sections/actions, 768 wrap, 1440 optional context rail. Named dialog returns focus.
- **Dependency:** local project handlers/DTOs exist; real database/migration and Worker contract unverified. Related feature services are separately pending.

## 7. Settings And Developer Routes

### `/app/settings`

- **Job/hierarchy:** manage the signed-in account and understand available controls; account identity, profile/password forms, appearance, then clearly labelled unavailable sections.
- **Actions:** update profile/password only when session and Auth operation permit; confirm password change. Theme light/dark/system works locally. Other actions remain unavailable until individually verified.
- **Data/URL:** only authenticated returned identity, email verification state, supported profile fields and local theme. Preserve section anchors without claiming account sync. No fabricated MFA, sessions, provider connections, usage, subscription, exports or deletion status; no list pagination.
- **State/responsive/a11y:** persistent field errors/success and session failure; theme change is local, not server success. At 375 stack sections, 768 use compact section navigation, 1440 optional anchor rail. Password fields, confirmation dialog, state and focus are accessible.
- **Dependency:** Supabase profile/password operations unverified live; advanced account contracts/services absent; theme is browser-local.

### `/app/developer`

- **Job/hierarchy:** understand the status of the developer platform; heading, explicit planned notice, informational links to docs/keys/usage/webhooks.
- **Actions:** navigate informational pages only. No create key or integration action.
- **Data/URL:** approved developer status; no claimed public API base URL, credentials, metrics or availability. No filter/pagination.
- **State/responsive/a11y:** planned/unavailable status is persistent; static navigation has no loading/no-results. At 375 stack links, 768/1440 keep compact list; links are descriptive.
- **Dependency:** developer product/API contract not available.

### `/app/developer/docs`

- **Job/hierarchy:** find approved developer documentation or learn it is not published; title/status, navigation, approved content only.
- **Actions:** navigate existing approved documentation anchors; do not provide runnable integration instructions for internal endpoints.
- **Data/URL:** no fabricated endpoint, HTTP method, authentication scheme, schema, SDK or sample credential. Local anchors only; no backend pagination.
- **State/responsive/a11y:** planned content is not an empty successful reference. At 375 one reading column, 768/1440 optional contents navigation; semantic sections and keyboard links.
- **Dependency:** approved public developer contract and documentation are missing.

### `/app/developer/api-keys`

- **Job/hierarchy:** understand key availability; title/status, brief explanation, link to developer overview/docs.
- **Actions:** navigation only; no create, reveal, revoke or rotate until an authorized secure key lifecycle exists.
- **Data/URL:** no key identifiers, secrets, permissions, created dates or history without service data. No filter/pagination in current status page.
- **State/responsive/a11y:** show planned status, not an empty key list; stack at 375 and preserve readable content at 768/1440. Dependency: key lifecycle and security contract absent.

### `/app/developer/usage`

- **Job/hierarchy:** understand developer usage availability; title/status and developer navigation.
- **Actions:** navigation only; no export, filtering, billing or quota action until supported.
- **Data/URL:** no zero totals, charts, rates, periods or invoices without an authorized usage ledger. No current pagination/filter.
- **State/responsive/a11y:** planned is not zero usage; stack at 375 and use bounded content at 768/1440. Dependency: usage/billing contract and ledger absent.

### `/app/developer/webhooks`

- **Job/hierarchy:** understand webhook availability; title/status and developer navigation.
- **Actions:** navigation only; no add, test, replay, edit or delete until a verified service exists.
- **Data/URL:** no event history, URLs, secrets, delivery state or fabricated examples presented as operational. No current filter/pagination.
- **State/responsive/a11y:** planned is not an empty endpoint list; stack at 375 and keep bounded content at 768/1440. Dependency: subscriptions, signing and delivery contract/service absent.

## 8. Ten Highest-Impact UX Problems

Ranked using the accepted audit; items describe observed gaps or explicit acceptance risks, not unverified visual findings.

1. **Core journey cannot complete against verified services.** Discovery, research, evidence, audio and saved knowledge have UI but no matching verified product backend; the route inventory and P04 document only local workspace handlers.
2. **Navigation overstates readiness.** `src/components/shell/application-navigation.ts` labels backend-pending feature destinations `available`, making a reachable page look like a working service.
3. **Target deployment boundary is unclear.** `ARCHITECTURE.md:14-16` claims a Worker and bearer-token client that the accepted audit could not find; current calls are same-origin. This blocks truthful service activation and safe migration.
4. **Protected deep links can lose context.** The product layout fallback redirects to `/app`, despite middleware preserving the original path/query; additionally, search accepts research IDs rejected by the destination. Users can lose task, filter or project context.
5. **Search recovery and keyboard behavior need verification.** The matching local handler is absent. A prior note reports a focus failure at `tests/e2e/accessibility.spec.ts:155`, but it was not reproduced in the accepted audit and is not a current test result or diagnosed root cause.
6. **Search and overview cannot reliably orient users with real knowledge.** Search lacks a handler; overview makes six feature-specific requests without a verified service and currently labels endpoint-backed sections "Live data" even while unavailable (`overview-interactions.tsx:146,201-216`). Missing service must not look live, like an empty account or like real activity.
7. **Trust-critical legal pages are drafts.** Privacy and terms clearly disclose draft status, but users cannot rely on them as approved policies (`information-pages.tsx:121-149`).
8. **Contact cannot deliver a message.** The form explicitly validates locally and states that values are not sent; users have no verified delivery path in the current UI.
9. **Many account, alerts and developer controls lack real operations.** Settings and developer pages correctly disclose gaps, but route presence alone cannot provide export, deletion, monitoring or integration; per-operation status must remain clear.
10. **Repeated feature surface styles may undermine consistency.** The source audit found repeated bordered-card treatments; their visual impact is not yet verified across current protected pages. Evaluate against P05 before consolidating rather than rewriting sound primitives.

## 9. Review And Acceptance

For each subsequent bounded workstream, verify its real route and capability state, implement only the approved subset, and test keyboard focus, screen-reader status, 375/768/1440 reflow, light/dark, reduced motion, loading, empty, denied, validation, unavailable, error and confirmed success as applicable. Use mocked data only in tests and label it as such. A backend integration test must exercise an isolated real service, not a stub. Recheck service readiness per deployment before marking any operation Live. No route change or backend implementation is authorized by this document.

## 10. Page-group Benchmark Cards

Reference IDs resolve to dated URLs, observations and limits in [the benchmark ledger](COMPETITOR_FRONTEND_BENCHMARK.md). These are **future acceptance checks**, not test results. Every route above inherits the shared state, responsive and accessibility contract; evidence must be captured for each page rather than inferred from its group.

| Page group | References | Match | Differentiate / avoid | Measurable acceptance test |
| --- | --- | --- | --- | --- |
| Home, features, pricing, about | F, S | Explain the task and next step. | Evidence Desk and honest readiness; avoid unsupported commercial claims. | At each target width, a user can identify one available next action without invented metrics or pricing. |
| Privacy and terms | PP, BP | Make policy scope and update context findable. | Keep legal content unavailable until approved; never copy another organization's terms. | Without approved legal content, no state claims a policy is effective. |
| Contact | PC, SC | Make a support route explicit when it exists. | Separate unavailable delivery from completed action; Spotify's signed-in contact workflow was not inspected. | Without a confirmed delivery response, no state claims a message was sent. |
| Authentication and callback | G, SR | Distinguish recovery problems and next steps. | Preserve a safe return path; avoid account enumeration. | Mocked successful auth retains permitted path/query; external returns are rejected. |
| Shell, search and overview | N, NW | Named context and clearly scoped search. | Service status reflects actual response; avoid fake recents. | Keyboard opens search, traverses results and restores focus; failed overview requests never show live success. |
| Discover, digest and sources | F, B | Scan source and recency. | Distinguish publication from retrieval; avoid invented feed. | A supplied item shows source/date when provided; back restores supported filter and cursor. |
| Topic and article | B, S | Source context near reading. | Original source remains primary; avoid invented article body. | Supplied provenance is visible at target widths and the original link has an accessible name. |
| Research | P, E | Question, progress and traceable sources. | Surface limitations; do not present pending as completed. | Queued fixture shows no result; provided citation opens its supplied source and return retains task ID. |
| Verify | P, E | Enable evidence review. | Separate evidence from verdict; avoid unsupported confidence. | Without evidence or confirmed response, no verification success or invented verdict appears. |
| Documents and reader | Z, S | Keep file navigation and context together. | Accessible alternate content and actual locator; avoid pretending a file was parsed. | Failed processing shows a persistent error; a supplied citation returns to its actual file locator. |
| Assistant | NL, E | Name source scope. | Source-grounded continuity; avoid presenting unsourced answers as grounded. | Without selected or returned source, the UI never asserts source-grounded completion. |
| Listen | SP, NL | Named playback controls and source context. | Source trail before entertainment; avoid fake audio or history. | Without an asset, Play is unavailable with a reason; with one, keyboard play/pause and supplied source link work. |
| Library, collections and notes | R, ZC | Re-find organized material. | Carry original provenance into saved knowledge; avoid fake items. | Save confirmation appears only after success and reopening preserves the supplied item/source. |
| Workspace and projects | NW, E | Named current context. | Personal-only until a team contract exists; avoid implied feature associations. | A permitted project deep link retains its ID after sign-in; inaccessible projects never display another project's data. |
| Alerts | GA, F | Narrow an interest and maintain context. | Show actual delivery status, not assumed monitoring; avoid fake history. | Without a confirmed capability no operational create or delivery-success state appears. |
| Translate | D, GT | Distinguish source and target language, input and result. | Preserve original and source context; avoid invented translation. | Invalid input retains the original; a failed response never displays translation success. |
| Settings and account | G, NW | Separate account context and recovery. | Explicitly local theme; avoid fake synced preferences. | Theme changes without asserting account persistence; disabled account actions explain why. |
| Developer | SA, EA | Keep specialist API documentation and access distinct. | Show contract readiness; avoid fictional endpoints and credentials. | No key, webhook or usage value appears without an approved real response. |
