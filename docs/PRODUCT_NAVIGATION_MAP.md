# Brintellio Product Navigation Map

**Status:** proposed frontend information architecture, not a claim that any service is live. Baseline: accepted current-state audit of 2026-12-13. Route existence comes from the App Router inventory; service readiness is governed by [the readiness matrix](FRONTEND_READINESS_MATRIX.md). [The UX spec](FRONTEND_UX_SPEC.md) defines screen behavior.

**Current decision:** retain the existing application navigation. The requested product/service catalogue is missing, and this proposal does not establish owner approval for further information-architecture changes. The current shell already has five linked groups; their presence does not establish approval of this proposal or completion of its acceptance criteria.

## Product Structure

The journey is Discover -> Understand -> Verify -> Listen -> Remember. This is an orientation model, not a required wizard: users can start at any accessible route and move directly between source material, interpretation, evidence, playback and saved knowledge. Never suggest that these handoffs work until their destination capability is confirmed.

### Public navigation

- Header: Home `/`, Features `/features`, Pricing `/pricing`, About `/about`; account entry `/login` and `/register`.
- Footer: Contact `/contact`, Privacy `/privacy`, Terms `/terms`, plus the public links above. Keep legal-unavailable status and contact delivery status visible where relevant.
- Auth routes `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` use an uncluttered auth layout with a return to `/`. `/auth/callback` is a handler, not navigation.

### Proposed application navigation

Use five primary entries, each a link to its landing route. A disclosure adjacent to the link reveals child destinations; the link itself must remain navigable. Persist expansion locally only if doing so does not reveal private data, and automatically expose the group containing the current route. Group labels are navigation aids, not new URLs or new backend capabilities.

| Primary entry | Landing route | Child navigation and context |
|---|---|---|
| Home | `/app` | Overview and first-use guidance. |
| Discover | `/app/discover` | Digest `/app/digest`; Sources `/app/sources`. Topics `/app/topics/[topicId]` and articles `/app/articles/[articleId]` are contextual destinations, not permanent nav entries. |
| Research | `/app/research` | Verify `/app/verify`; Assistant `/app/assistant`; Translate `/app/translate`. Selected research tasks remain at `/app/research?taskId=...`. |
| Library | `/app/library` | Documents `/app/documents`; Listen `/app/listen`; Notes and highlights `/app/notes`. Collection `/app/library/collections/[collectionId]` and document `/app/documents/[documentId]` are contextual destinations. |
| Workspace | `/app/workspace` | Alerts `/app/alerts`; project detail `/app/workspace/projects/[projectId]` is contextual. |

Settings `/app/settings`, theme and sign-out belong in the account utility area, not the primary hierarchy. Notifications are a clearly labeled utility entry with an unavailable explanation until a service is confirmed. Search is a global utility, not a primary destination. Developer routes remain directly reachable and discoverable through a low-emphasis settings/help link labelled planned; do not promote developer operations in core navigation or expose internal product APIs as a public API.

The current navigation in `src/components/shell/application-navigation.ts` already contains these five linked groups. Retain its existing structure pending the missing catalogue and owner approval; this document does not authorize a further redesign. Do not hide reachable UI-ready routes merely because their backend is pending. Show a short, text-based readiness label at the destination and, where space permits, in navigation. Provide an explanation on selection; do not present the route itself as disabled if it contains useful status or guidance.

### Every current developer route

`/app/developer` is the status overview; `/app/developer/docs` is documentation/status navigation; `/app/developer/api-keys`, `/app/developer/usage`, and `/app/developer/webhooks` are planned status pages, not operational controls. Their internal navigation stays within the developer area. No public API, key issuance, usage ledger, or webhooks are verified.

## Route Changes

**None proposed.** Preserve every current path and parameter name. In particular, use `/register`, not the target-only `/signup`; `/app/research?taskId=...`, not the target-only `/app/research/[taskId]`. `/security` and `/app/usage` are not current routes. The target route map in `ARCHITECTURE.md` is not proof of implementation.

If a future approved change is necessary, first inventory inbound/internal links, query and fragment semantics, tests and docs; add same-origin permanent redirects preserving safe query/fragment context where possible; update links, tests, documentation and bookmarks; retain compatibility until a removal window is approved. Do not create redirects or change URLs in this specification workstream.

## Context And Navigation

- Treat pathname plus valid query string as the shareable source of route, selected task, applied filters, sort and pagination where already supported. Preserve it through safe sign-in redirects, browser back/forward and result links. Validate return destinations as local paths, reject external/protocol-relative targets, and never use a client-supplied project or workspace ID as authorization.
- Middleware and the product-layout auth fallback preserve the nested pathname and query as the login return target. A selected research task remains `/app/research?taskId=...`. HTTP requests do not transmit browser fragments, so server redirects cannot preserve them. Avoid placing secrets, private content or sensitive search terms into a URL by default; any exception needs product/privacy review.
- Preserve a selected project only when it is explicitly selected and authorized. Carry current supported context in existing URL state where available; otherwise retain it in the current session with an explicit return link. Do not invent a cross-page or account-persisted project-selection contract. If the target no longer exists or access is denied, offer a safe return to the owning list without substituting another project.
- Project links currently include `?workspaceId=...` on `/app/workspace/projects/[projectId]`; the detail view requires this context and checks access through the existing owner-scoped service. A direct project URL without it cannot load the project.
- Back/return behavior should restore the originating list's valid filter, sort and page state when possible. Direct entry gets a sensible parent link rather than relying on browser history. Never silently reset a task, filter or collection selection.

## Global Search And Command Entry

- Header search and `Ctrl+K`/`Cmd+K` open the same labelled dialog; do not intercept the shortcut in editable inputs where it would prevent native text operations. Set initial focus to the search field, trap focus while open, close on Escape, restore focus to the invoking control when it still exists, and provide a visible close control. Announce loading, result count, errors and empty states with appropriately scoped live regions.
- Search only authorized service-returned records. Group returned results by meaningful resource type, such as Articles, Research, Documents, and Library, only when that group has returned results. Each result shows its title and only returned source/type/date context. Support keyboard movement with native list/link semantics or a correctly implemented accessible combobox pattern; do not mix competing focus models.
- Enter follows the selected result; research results retain the encoded `taskId`, and other results use their actual existing detail route. Preserve a safe return path and applied search context where supported. An empty query offers orientation, not fabricated recent history. A genuine empty response says no matches; a missing service says search is unavailable, not no results. Show retry only when an actual request can be retried.
- Search currently has no implemented local product handler. A previous document records a keyboard-focus failure, but it was not reproduced in the accepted audit. The desired behavior above is a future acceptance criterion, not a claim that the current UI passes it.

## First Use

After authenticated entry, offer a compact, dismissible orientation on `/app`: explain the source-to-knowledge journey and offer navigation to Discover, Research and Library with their real readiness shown. Do not block the shell, force a project, infer interests, or claim sample content is personal data. If account-persistent onboarding state is not contracted, make any dismissal browser-local or session-only and label its scope. Experienced users can skip it and open any available destination directly.

## Responsive And Accessibility Rules

- At 375px use a labelled modal navigation drawer; restore focus on close, keep primary groups discoverable and prevent background interaction. At 768px use the drawer or a compact rail depending on available space; at 1440px use a stable sidebar with nested groups.
- Always expose current location through a text label and `aria-current`; do not rely on icon or color. Include a skip link, semantic navigation/main landmarks, clear focus, reduced motion, readable reflow and touch targets. Theme selection offers light, dark and system with visible and accessible selected state.
- The header account menu uses proper menu/dialog behavior and focus restoration. Persistent critical errors cannot be replaced by a toast. Notification counts, histories and unread indicators are absent until actually returned by an authorized service.

## Navigation Acceptance And Evidence

The current shell contains five groups, but their presence does not establish approval or completion of this proposal. No URL changes are authorized by this document. Benchmark input and its limitations are in [the task benchmark](COMPETITOR_FRONTEND_BENCHMARK.md); relevant references are Notion's public search/workspace help, not a directly inspected signed-in Brintellio or competitor workflow.

- Every existing route must remain reachable by an appropriately labelled link or contextual result. The five group links remain navigable even when their disclosures are expanded; direct access and browser history must not depend on expansion state.
- Test first use by entering `/app`, dismissing orientation, then locating Discover, Research and Library without blocking an experienced user's direct deep link. This is a future cognitive/interaction test, not observed user research.
- Test keyboard search entry, result traversal, Enter, Escape and focus restoration at 375, 768 and 1440px; test unavailable separately from a genuine empty response. Do not intercept editable-input shortcuts unless the resulting behavior has been explicitly tested.
- Preserve only contract-supported, privacy-reviewed query state. Research task IDs use the shared navigation validator at search-result production and the `/app/research` destination. Selected project state must not imply an unsupported cross-feature project association.
- Notification entry and developer links may show honest status pages, but may not fabricate unread counts, API credentials or operational endpoints. An unavailable backend operation is not enabled merely because its page can be opened.
- Current authenticated screenshots, dark theme, screen-reader and touch behavior have not been inspected for this specification. Capture them before any shell redesign.
