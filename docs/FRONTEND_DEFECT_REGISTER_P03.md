# P03 Complete Frontend Defect Register

Audit date: 2026-12-12. This register consolidates the P01 baseline and P02 browser inspection with a static review of current frontend paths. It records defects and explicitly disclosed integration gaps; it does not implement fixes.

## Severity

- **P0:** Critical data, security, or functionality issue.
- **P1:** Major user workflow failure.
- **P2:** Important usability, accessibility, integration, or visual issue.
- **P3:** Minor polish or maintenance issue.

No P0 issue was confirmed in the available environment. Finding priority describes user impact, not certainty that a currently intended roadmap feature is production-ready.

## Scope And Limits

- P01 baseline: `docs/FRONTEND_BASELINE_P01.md`. P02 browser evidence: `docs/FRONTEND_ROUTE_INSPECTION_P02.md`.
- P02 rendered 38 route targets in Edge at 375 × 900, 768 × 900, and 1440 × 900. All protected `/app` paths redirected to sign-in, so their actual page layouts, states, and interactions were not browser-verified.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `APP_BASE_URL` were unset. Authentication, email delivery, database/RLS, and live feature services could not be verified.
- P01 baseline tests (`typecheck`, `lint`, unit tests, and build) passed. Playwright E2E did not run because its configured Chromium binary was unavailable. These are baseline results, not proof of live service behavior.
- Git was unavailable during P01; branch/worktree state is unknown.
- Do not infer a visual, performance, or accessibility defect for protected screens from their component source alone. Findings below are tied to observed behavior or explicit absent integrations.

## Register

### P03-001 — Protected-route redirects lose deep-link destination

- **Severity:** P1
- **Category:** Navigation, conditional logic, state preservation
- **Location:** `src/app/(product)/app/layout.tsx:30`; redirect helper in `src/lib/supabase/middleware.ts`; root `middleware.ts`.
- **Root cause:** The unauthenticated product-layout fallback hard-codes `/login?next=%2Fapp`. In the P02 browser run, this fallback determined the final URL even for nested paths and query strings.
- **User impact:** Returning after sign-in loses the requested page and its query-backed state. All 25 inspected protected routes ended at the dashboard sign-in target.
- **Required fix:** Preserve the original local pathname and query when redirecting, and use one consistent redirect path for middleware and the product layout. Validate the return target as a safe same-origin path.
- **Verification:** In Edge with no session, open `/app/settings?tab=security` and a dynamic route; assert the login `next` value retains the full local destination. Complete sign-in in a configured test environment and assert return to that destination.
- **Backend dependency:** Supabase auth configuration/session needed to verify post-login return; redirect construction itself is frontend/middleware work.

### P03-002 — Authentication and protected app are unavailable without runtime Supabase configuration

- **Severity:** P1 when these routes are intended to be usable in the target deployment
- **Category:** Authentication, backend integration, deployment configuration
- **Location:** `src/lib/supabase/server.ts:8-11`; `src/lib/supabase/middleware.ts`; required variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `APP_BASE_URL`.
- **Root cause:** The inspected environment has no Supabase URL/key or callback base URL. Auth actions return an explicit unavailable message; protected routes redirect to login. This is an environment/deployment prerequisite, not evidence that the auth code itself fails with valid credentials.
- **User impact:** Users cannot create accounts, sign in, recover/verify accounts, or reach the protected product in an environment with the same missing configuration.
- **Required fix:** Supply validated project-specific runtime configuration in each deployment, never place service-role/provider secrets in `NEXT_PUBLIC_` variables, and ensure the callback URL matches the configured auth provider. Do not treat `.env.example` values as deployable credentials.
- **Verification:** In an isolated configured Supabase project, run registration, email confirmation, sign-in, sign-out, recovery, callback, and protected-route journeys; also verify the missing-config state remains safe and explicit.
- **Backend dependency:** Supabase project, auth provider/email delivery, callback allowlist, and deployment secret/config management.

### P03-003 — Product feature services are absent behind documented API contracts

- **Severity:** P1 for product workflows represented as available; otherwise an explicit roadmap/integration blocker
- **Category:** Backend integration, dead/unavailable workflows, error/empty states
- **Location:** `src/app/api/v1/` currently contains only the three workspace/project handler files; absent search contract and its explicit unavailable state are documented at `docs/MODULES_AND_API.md:133-149`. Other affected route contracts are specified in the same document.
- **Root cause:** P01 found no matching service handlers for global search/dashboard data, articles/discovery/topics/sources/digest, research, document upload/processing/chat, audio generation/library/history, saved library/annotations, assistant, alerts/notifications, verification/translation, usage, and developer API services. Several UIs explicitly present these as unavailable or planned rather than returning fabricated data.
- **User impact:** These represented workflows cannot complete against a live service; users may encounter unavailable or empty states in the corresponding product pages. P02 could not inspect those screens because auth configuration was absent.
- **Required fix:** Decide and document which routes are active versus roadmap; for active workflows, implement and secure the corresponding endpoints, connect UI states to real responses, and retain explicit unavailable/error messaging until integrations exist. Avoid enabling actions that cannot complete.
- **Verification:** For each activated feature, add contract/unit tests plus authenticated browser tests for loading, success, empty, validation, authorization, and server-error paths against a configured test backend.
- **Backend dependency:** Yes. Per-feature APIs, persistence, processing providers, authorization/RLS, and operational configuration are required; scope varies by workflow.

### P03-004 — Mobile public navigation does not close on Escape

- **Severity:** P2
- **Category:** Accessibility, keyboard navigation, mobile usability
- **Location:** `src/components/shell/public-header.tsx:23-55`.
- **Root cause:** The menu disclosure is controlled only by the toggle and link click handlers; no Escape-key handling closes it.
- **User impact:** Keyboard users who open the mobile menu cannot dismiss it using the expected Escape behavior; `aria-expanded` remains true.
- **Required fix:** Close the open menu on Escape, preserve focus predictably, and ensure the disclosure remains operable by keyboard and assistive technology.
- **Verification:** At a mobile viewport, open the menu, press Escape, assert it is hidden and `aria-expanded=false`, then verify focus remains on or returns to the toggle. Include a keyboard regression test.
- **Backend dependency:** None.

### P03-005 — Public copy does not distinguish unimplemented service from nonexistent auth routes

- **Severity:** P2
- **Category:** Misleading interface/content, onboarding
- **Location:** `src/app/(public)/page.tsx` trust copy; `src/components/marketing/pricing-page.tsx`; `/login` and `/register` route pages.
- **Root cause:** Home copy says there is “no sign-in” and pricing says “No public signup flow” despite reachable login/registration forms. Those forms currently cannot complete because Supabase is unconfigured, but the copy does not explain that distinction.
- **User impact:** Visitors receive conflicting expectations about whether accounts/routes exist and whether signup is temporarily unavailable or not offered.
- **Required fix:** Align marketing copy with actual route and service status. State clearly when account routes exist but account creation/auth is not configured; enable a signup CTA only when it has a working destination.
- **Verification:** Compare home/pricing text with the auth route state in configured and unconfigured environments; assert every CTA destination and disabled-state explanation matches.
- **Backend dependency:** Supabase configuration is required to enable signup; copy correction is frontend/content work.

### P03-006 — Privacy and terms routes are draft outlines, not usable legal documents

- **Severity:** P2; elevate before public launch where policies are required
- **Category:** Incomplete content, privacy/compliance trust
- **Location:** `/privacy`, `/terms`; shared content in `src/components/marketing/information-pages.tsx`.
- **Root cause:** Both routes show “Draft structure only” and section-level pending-content text instead of approved policy/contract language.
- **User impact:** Visitors cannot rely on these routes for actual privacy practices or terms. The visible draft warning reduces, but does not remove, the launch/compliance risk.
- **Required fix:** Publish reviewed, accurate policies that match implemented data collection, processors, retention, account behavior, and service terms; otherwise keep these routes clearly unavailable and do not imply completion.
- **Verification:** Legal/product review against current data flows and production configuration; browser check that each footer/legal link reaches the approved document.
- **Backend dependency:** Backend/data-flow inventory and vendor/retention facts are required; legal review required.

### P03-007 — Contact form cannot deliver messages

- **Severity:** P2
- **Category:** Form workflow, backend integration, feedback
- **Location:** `src/components/marketing/contact-form.tsx:21-24, 34-43`.
- **Root cause:** The submit implementation intentionally throws “Contact submission is not configured”; there is no server-side delivery endpoint. The UI validates fields and clearly reports that values are not sent.
- **User impact:** Visitors cannot contact the organization through the advertised form. The explicit warning/error prevents silent data loss but does not complete the workflow.
- **Required fix:** Connect a protected server-side contact endpoint with abuse controls, secure delivery, and a reviewed retention policy, or remove/replace the form with a working contact destination.
- **Verification:** Submit valid and invalid cases; assert delivery only for valid input, accessible success/error feedback, rate-limit/abuse handling, and no client-side exposure of service credentials.
- **Backend dependency:** Yes. Secure message endpoint/provider, abuse protection, and retention policy.

### P03-008 — Supabase environment example is malformed and project-specific

- **Severity:** P2
- **Category:** Configuration/onboarding, integration reliability
- **Location:** `.env.example:1-3` (malformed URL assignment on line 1; see P01 baseline).
- **Root cause:** P01 reports a duplicated/malformed `NEXT_PUBLIC_SUPABASE_URL` assignment and project-specific public Supabase values in the example, despite documentation indicating project configuration should not be committed.
- **User impact:** Developers can configure the wrong variable or copy non-neutral project settings, preventing auth/database setup and obscuring which values must be supplied. The anon key is public-client material by design; P01 did not identify a service-role secret exposure.
- **Required fix:** Correct the variable syntax, use neutral placeholders, document each required variable and callback URL, and ensure no service-role/private credentials are included.
- **Verification:** Parse the sample as dotenv, validate required variable names against runtime consumers, and run a clean local setup using documented placeholders without exposing real credentials.
- **Backend dependency:** Supabase project values and deployment configuration; no API implementation required.

### P03-009 — Client-side route transitions emit a smooth-scroll compatibility warning

- **Severity:** P3
- **Category:** Runtime warning, navigation polish
- **Location:** `src/app/globals.css:122` (`html { scroll-behavior: smooth; }`), surfaced by the Next.js router.
- **Root cause:** Global smooth scrolling is enabled without the Next.js `data-scroll-behavior="smooth"` opt-in expected by the router.
- **User impact:** Navigation succeeds, but the browser console emits a warning and future Next.js behavior may differ during route transitions.
- **Required fix:** Apply the documented Next.js smooth-scroll integration or scope smooth scrolling to in-page navigation without affecting router transitions.
- **Verification:** Navigate between public routes in Edge and assert the warning is absent while anchor scrolling and reduced-motion behavior remain correct.
- **Backend dependency:** None.

### P03-010 — Global search drops the selected research task ID

- **Severity:** P2
- **Category:** Search navigation, state restoration
- **Location:** `src/components/shell/global-search.tsx:68-75`; destination consumer `src/app/(product)/app/research/page.tsx:3-7`.
- **Root cause:** `getSearchResultHref()` maps every research result to `/app/research` instead of including its result ID as the `taskId` query parameter accepted by the research route.
- **User impact:** Selecting a research result opens the general research page without restoring the selected task/report; the user must locate the result again.
- **Required fix:** Include the encoded task ID in the research result destination and keep its format consistent with route validation.
- **Verification:** With a search response containing a research result, select it and assert `taskId` is in the URL and the corresponding task/report is restored.
- **Backend dependency:** Search and research task services are required for live end-to-end verification; URL mapping is frontend-only.

### P03-011 — Multiple research reports reuse fragment and accessibility IDs

- **Severity:** P2
- **Category:** Accessibility, navigation, duplicate DOM IDs
- **Location:** `src/components/research/research-report.tsx:31,34,36,38,40,42,44`; multiple instances can render in `src/components/research/research-dashboard.tsx:316-318` and `src/components/research/research-task-progress.tsx:195`.
- **Root cause:** Each `ResearchReportView` emits fixed IDs such as `research-findings`, `research-sources`, and corresponding heading IDs. Report section IDs are index-based but not unique per report.
- **User impact:** When multiple reports are visible, duplicate IDs can make contents links jump into another report and can associate a section with another report's heading for assistive technology.
- **Required fix:** Pass or derive a stable per-report ID prefix and apply it to every section, heading, and contents fragment target.
- **Verification:** Render two reports with the same sections; assert document IDs are unique, each contents link points within its own report, and accessible names reference the matching report headings.
- **Backend dependency:** No backend change for the fix; multiple completed reports are needed to reproduce realistic composition.

### P03-012 — Architecture route blueprint does not match implemented route names

- **Severity:** P3
- **Category:** Navigation documentation, developer onboarding
- **Location:** `ARCHITECTURE.md:113-145`; current account route is `/register`, with no `/signup` or `/security` route.
- **Root cause:** The architecture URL map lists `/signup` and `/security` as targets, while the app implements `/register` and no `/security`. The document does label the map as target architecture, so this is documentation drift rather than a confirmed runtime link failure.
- **User impact:** Contributors may add links or tests for nonexistent routes, or treat the target blueprint as proof that a route is implemented.
- **Required fix:** Label planned routes as planned and maintain a separate implemented-route list generated from or checked against `src/app`.
- **Verification:** Keep target routes explicitly labeled and compare the documented implemented-route list to the App Router route tree; resolve any links intended to be live against a real route.
- **Backend dependency:** None.

## Coverage Gaps And Unconfirmed Areas

- No separate visual design, color-token, typography, spacing, or horizontal-overflow defect was confirmed on the publicly reachable pages at the three P02 viewports. Product-route visual quality remains **unverified**, not passed, because auth redirects prevented rendering.
- No P0 security issue was confirmed in the reviewed auth/workspace code. The workspace API derives the actor from the server session, scopes workspace/project queries to the owner, rejects non-same-origin mutations, returns private/no-store JSON, and the provided migration enables owner-scoped RLS. RLS/runtime behavior remains unverified because no configured Supabase project is available.
- P02 observed no broken `<img>` assets, failed local HTTP responses, or page exceptions on rendered pages. External resource performance, Core Web Vitals, and authenticated API failures were not measured.
- Back/next behavior inside protected product workflows, complete keyboard/screen-reader behavior, and form/API state handling in authenticated views remain unverified; do not treat the absence of findings as a pass.
- E2E coverage is a verification gap: P01's two Playwright cases did not run because the configured Chromium binary was missing. Provision browser dependencies in CI and add authenticated journeys when a safe test backend is available.
- Architecture route map drift (`/security`, `/signup` versus current routes) is documented in P01 as target-blueprint drift, not a confirmed runtime link defect; reconcile it with the product route catalogue when that catalogue is established.

## Completion

This is a defect and integration-gap register only. No frontend/backend fixes were made as part of P03.

## Supabase Fix Follow-up

- **P03-001 resolved locally:** moved `middleware.ts` next to `src/app` as `src/middleware.ts`. A configured unauthenticated request to `/app/settings?tab=security` now redirects with `next=%2Fapp%2Fsettings%3Ftab%3Dsecurity`.
- **P03-002 resolved for this workspace only:** `.env.local` now contains the existing project's public Supabase URL/anon key and local callback base URL. The file is ignored by `.gitignore`; no service-role key is used. The read-only Auth health endpoint returned HTTP 200. Production/deployment variables and Auth email/callback settings are not verified.
- **P03-008 resolved:** `.env.example` now has a valid URL assignment and neutral placeholders; project-specific local configuration is kept in ignored `.env.local`.
- **P03-009 rechecked and resolved locally:** installed Next.js 15.5.29 still contains the reported warning; the root `<html>` opts into the documented `data-scroll-behavior="smooth"` integration. Browser coverage checks native in-page anchor scrolling, client-side navigation, warning absence, and reduced motion.
- **P03-012 rechecked and resolved in documentation:** `ARCHITECTURE.md` now separates the implemented App Router inventory from explicitly non-current targets. `/register` and `/app/research?taskId=...` are the current paths; no missing target route was added.
- No sign-up, password-recovery, or other account mutation was sent to the Supabase project. The migration's application state was not checked.
