# Brintellio — Frontend Redesign Prompt Master

> **Historical prompt; deployment target superseded (2026-12-23):** Vercel, Cloudflare Worker-backend and R2 instructions below are not current. The selected deployment is Cloudflare Workers + OpenNext for the Next.js app and Azure Linux VM for Hono. Preserve compatible product/UX requirements only; current release authority is `docs/production/07-deployment-authority-and-release-contract.md`.

**Version:** 2.0 — Competitive Quality-Gated Edition  
**Prepared:** 13 December 2026  
**Repository:** `https://github.com/amiyaprotham001/Brintellio`  
**Scope decision:** Entire frontend — marketing + authentication + all authenticated product areas + settings  
**Implementation strategy:** Redesign existing product; preserve proven foundations and replace weak UI/UX selectively  
**Agent type:** Custom / other coding agent; instructions are tool-agnostic  
**Target hosting:** Frontend on Vercel; backend on Cloudflare Workers; Supabase Auth + PostgreSQL; Cloudflare R2 for large files, subject to backend team's confirmed contract

---

## How to use this Prompt Master

**এই সংস্করণের মূল পরিবর্তন:** শুধু page redesign নয়—প্রতিটি গুরুত্বপূর্ণ screen-এর জন্য competitor/task benchmark → বর্তমান UI baseline → implementation → বাস্তব browser screenshot review → independent critique → fix → retest বাধ্যতামূলক করা হয়েছে। Browser বা screenshot evidence পাওয়া না গেলে agent কাজকে COMPLETE বলতে পারবে না; BLOCKED/CONDITIONAL হিসেবে জানাবে। এই playbook কোনো প্রতিযোগীকে হারানোর নিশ্চয়তা দেয় না—এটি সেই মান যাচাই করার কঠোর প্রক্রিয়া দেয়।


This is an execution playbook, not one giant prompt. Do **not** paste every prompt into the agent at once. Run them in the listed order. Each prompt has its own model recommendation, token budget, goal, boundaries, deliverables, acceptance criteria and test instructions.

1. Put **Prompt 00 — Permanent Agent Charter** into the agent's project/system instructions if the tool supports persistent project instructions. If not, paste it at the beginning of every new work session.
2. Run Prompt 01 in read-only mode. Do not allow implementation until its current-state report is complete.
3. Run Prompt 02 to lock the route inventory, product UX rules **and current competitor/task benchmark**; then run Prompt 03 to lock the design system before redesigning pages.
4. Run the page/workstream prompts one at a time. A workstream is not complete until its acceptance gate passes.
5. Run Prompt 15 onward for cross-cutting integration, accessibility, responsive, regression and final quality checks.
6. After each prompt, preserve the handoff report and pass only that report plus the files relevant to the next prompt. Do not repeatedly feed the entire repository or all previous reports into every model call.
7. For every implementation workstream, require the shared Competitive Quality Gate in Part I. A page is not complete merely because its code compiles or its prompt is finished.
8. If the agent cannot browse competitor references, run the app in a real browser, or capture inspectable screenshots, it must mark the relevant benchmark/visual gate BLOCKED. It may still complete code-level work, but may not claim visual acceptance.

**Important:** The token budgets below are planning caps, not promises about a model's exact tokenization. The listed model prices are the prices supplied by the project owner, not independently verified provider rates. The coding agent should report actual usage when its runtime exposes it.

## Source snapshot checked while revising this prompt

The following repository files were fetched from the GitHub repository's default-branch view during this revision; the coding agent must still re-check its actual checkout/branch before implementation:

- `package.json` (blob SHA `d3e9f547e028ea98a9d47356a5e13947b9583756`): Next.js `^15.5.0`, React `^19.1.0`, TypeScript `^5.7.2`, Tailwind `^3.4.17`, Playwright `1.55.1`, Vitest `4.1.12`, Testing Library and `axe-core ^4.14.1`; scripts include build, lint, typecheck, test and test:e2e.
- `docs/PREMIUM_VISUAL_DESIGN_SPEC_P05.md` (blob SHA `960d1f5cff13577fa8c941a3d78126211f136a7d`): the accepted “The Evidence Desk” direction and the Source Trail signature are documented. P05 specifically calls for refinement rather than a blind visual reset; it records card-heavy/nested surfaces, radius inconsistencies, repeated typography/spacing/color utilities, differing public/app header surface treatments, inconsistent brand-mark hover behavior, hard-coded status colors and the need to distinguish route access from actual service readiness.
- The `docs/FRONTEND_UX_SPEC.md` path was not present in the default-branch view fetched during this revision; it remains a planned deliverable for Prompt 02, not an existing document.
- A root `README.md` was not retrievable at that default-branch path. Do not infer that it exists; inspect the actual checkout and branch.

This snapshot is limited to those fetched files. It is not a full repository audit and must not be presented as one.

## Project-owner decisions locked for this execution

- Redesign **all** frontend areas, not only the logged-in dashboard.
- Use the existing Next.js App Router / React / TypeScript foundation unless an evidence-backed technical blocker requires a narrow change.
- Do not restart from an empty template. Reuse solid components, authentication patterns, design tokens, route structure and tests where they are sound.
- Replace weak, inconsistent, childish, generic, dated or confusing UI. “Keep existing” is not an excuse to preserve bad UX.
- Build a coherent international-quality SaaS experience inspired by competitor strengths, but do not copy competitor branding, layouts, wording, assets or proprietary interaction details.
- Frontend will be deployed separately on Vercel. Cloudflare Workers is the intended backend boundary. Supabase remains the Auth/PostgreSQL platform. R2 is the proposed object-storage destination for large files, subject to the backend team's confirmed contract.
- This phase is **frontend-focused**. Do not build or rewrite Cloudflare Worker business logic, database schema, queues, AI providers, PDF processing pipelines or storage backend. Define and consume verified contracts only.
- Do not assume that an API exists because a UI, route, interface, mock, test fixture or architecture document mentions it.
- Do not fabricate news, research, citations, document content, notifications, usage numbers, audio or dashboard metrics.
- Product language should be clear and professional. Preserve the existing product's language behavior unless a deliberate, fully testable localization change is separately approved. Do not create fake language settings that do not work.

---

# Part A — Verified starting point and non-negotiable reality

## A1. Repository facts recorded in the existing audit

The repository audit documents describe a Next.js App Router application using React, TypeScript, Tailwind CSS, Supabase SSR/Auth integration, Radix/shadcn-style UI foundations, Lucide icons, Vitest, React Testing Library and Playwright. The package scripts include `dev`, `build`, `lint`, `typecheck`, `test` and `test:e2e`.

The audit recorded the following historical baseline results:

- `typecheck`, `lint`, unit/component tests and production build passed in the P01 baseline environment.
- P01 recorded 54 test files and 288 tests at that time. Re-run the current repository; do not assume the count is unchanged.
- Playwright E2E did not run in that baseline because the expected Chromium executable was missing.
- The P02 manual browser inspection rendered public/auth route targets at 375px, 768px and 1440px. Protected product pages redirected to login, so their authenticated page layouts were **not** verified by that inspection.
- The audit reported missing environment configuration during one run. A later P03 follow-up reported local Supabase configuration and a successful read-only Auth health check. This does not prove production deployment variables, Auth email delivery, migration application or live feature APIs are correct.
- The audit found 14 main product areas with route/page-level UI, but most feature APIs were not implemented in this repository at the time of the audit.
- The API Integration Map recorded the existing application API route files as personal workspace/project CRUD only. Other documented endpoints were contracts or future targets, not implemented handlers.
- Existing frontend areas include Overview, Discover, Digest, Research, Documents, Listen, Verify, Library, Assistant, Alerts, Translate, Workspace, Developer and Settings.
- Existing development fixtures were explicitly described as fictional/demo content. Production should not display them as live user data.

**Agent instruction:** These are historical audit observations, not immutable truth. Reinspect the current checked-out branch and working tree before changing anything. Existing audit documents may have been updated since these observations. Never claim a test passed unless you ran it in the current environment and captured its result.

## A2. Existing documentation that must be read first

Read the current content of these files before modifying relevant areas. If a listed file no longer exists, report that and discover its replacement; do not silently invent one.

- `ARCHITECTURE.md`
- `docs/FRONTEND_ARCHITECTURE.md`
- `docs/FRONTEND_API_INTEGRATION_MAP.md`
- `docs/FRONTEND_BASELINE_P01.md`
- `docs/FRONTEND_ROUTE_INSPECTION_P02.md`
- `docs/FRONTEND_DEFECT_REGISTER_P03.md`
- `docs/FRONTEND_CAPABILITY_AUDIT_P04.md`
- `docs/PREMIUM_VISUAL_DESIGN_SPEC_P05.md`
- `docs/ACCESSIBILITY_QA.md`
- `docs/PERFORMANCE.md`
- `docs/MODULES_AND_API.md`
- `docs/DATA_MODEL.md` (read for integration context only; do not modify database schema in this frontend phase)
- `docs/AI_AND_PROCESSING.md` (read for capability boundaries only; do not implement backend processing)
- `package.json`, lockfile, `components.json`, `tailwind.config.ts`, `next.config.ts`, `tsconfig.json`, `playwright.config.ts`, `vitest.config.ts`

## A3. Historical defect and gap register to revalidate

The P03 register included these findings. Some were marked locally resolved in its follow-up; the agent must verify current state instead of blindly redoing them.

| ID | Historical finding | Required action in this project |
|---|---|---|
| P03-001 | Protected-route redirect lost deep-link destination | Verify current implementation and regression-test nested path + query restoration. |
| P03-002 | Auth/protected app depended on Supabase configuration | Verify environment validation and safe unavailable behavior; never reveal secrets. |
| P03-003 | Product UI outpaced real backend services | Keep availability honest; integrate only verified endpoints. |
| P03-004 | Public mobile menu did not close on Escape | Verify keyboard behavior and fix if still present. |
| P03-005 | Marketing copy contradicted available auth routes/capability | Align copy and CTAs with actual working behavior. |
| P03-006 | Privacy and Terms were draft outlines | Do not write invented legal promises. Show approved content only or clearly mark unavailable/draft for non-production. |
| P03-007 | Contact form had no delivery service | Do not pretend submission succeeded. Use a working approved destination or honest unavailable state. |
| P03-008 | `.env.example` was malformed/project-specific | Verify current neutral placeholders and variable names. Never print secrets. |
| P03-009 | Next.js smooth-scroll compatibility warning | Reproduce in current console and fix if still present. |
| P03-010 | Global search lost selected research task ID | Verify mapping and add regression test. |
| P03-011 | Multiple research reports reused DOM/fragment IDs | Verify unique per-report IDs and intra-report anchors. |
| P03-012 | Architecture route map drifted from current route names | Separate actual routes from planned routes in docs. |

The P04 audit also recorded that Discover, Digest, Research, Documents, Listen, Verify, Library, Assistant, Alerts, Translate and Developer interfaces had UI and interaction patterns but lacked the corresponding live backend services/handlers at audit time. Workspace/project CRUD had local handlers, but its authenticated CRUD and deployed migration/RLS status were not fully end-to-end verified. Settings had only limited Auth-backed profile/password actions and browser-local theme behavior; several advanced account controls were unavailable.

## A4. Product identity and design direction

Use the existing P05 direction as the starting point:

**“The Evidence Desk”** — premium editorial information workspace with warm-paper / ink contrast, mineral-teal accent, strong editorial typography, source-aware hierarchy, restrained surfaces and calm density.

Use these principles consistently:

- Information is the product. Typography, spacing, grouping, source metadata and reading comfort matter more than decoration.
- Calm information density: compact enough for serious work, never cramped or visually noisy.
- Cards are for meaningful grouped objects, not a wrapper around every section. Prefer editorial rows, separators and whitespace for feeds, source lists, history and evidence.
- Use existing semantic design tokens. Do not create a second, competing token system.
- Avoid childish illustrations, rainbow chips, gratuitous gradients, glow effects, glassmorphism, excessive rounded cards and decorative charts.
- Use Lucide outline icons consistently. Icons must have labels or accessible names when icon-only.
- Both light and dark themes must be first-class and contrast-checked.
- Use restrained motion; honor `prefers-reduced-motion`.
- Every page must have deliberate loading, empty, error, unavailable, success and disabled states where applicable.
- Make the UI feel like a serious research and information product, not a generic admin template or a marketing-template clone.

## A5. Product promise and competitor-informed principles

Brintellio's product concept is an AI-powered Information, Research & Knowledge Intelligence Platform. Its information journey is:

**Discover → Understand → Verify → Listen → Remember**

Use competitor strengths as product-learning references, not visual copying:

- Scite: citation context and supporting/contrasting evidence.
- ResearchRabbit: related-paper discovery and research exploration.
- Consensus: evidence-oriented academic answers.
- NotebookLM: source-grounded document conversations.
- Perplexity: search-first answer flow and visible citations.
- Feedly AI / Inoreader: source/topic monitoring and feed control.
- Particle and similar news readers: grouped, personalized news reading.
- Notion AI / Claude Projects: organized contextual workspaces.
- Speechify: considered reading/listening controls.

Brintellio's own differentiator should be the continuity between **Source → Evidence → Understanding → Personal Knowledge**. Do not turn the product into 58 unrelated menu entries or a collection of disconnected AI chat screens.



## A6. Competitive-quality requirement (mandatory, not decorative)

The goal is not to copy a competitor's screenshot. Brintellio must be credible beside strong products when a user performs comparable tasks. The comparison must be task-based and current, not based on memory or generic praise.

Benchmark the relevant products from the existing product brief, selecting only the closest analogues for each task:

- **Evidence and citation context:** Scite, Consensus, Perplexity.
- **Research discovery and related work:** ResearchRabbit.
- **Source-grounded documents and projects:** NotebookLM, Claude Projects, Notion AI, Open Notebook.
- **News/feed discovery and monitoring:** Feedly AI, Inoreader, Particle, Kagi News, Readless/Meco.
- **Reading/listening:** Speechify.
- **General research/document utility references:** Bearly and other products only when their current user journey is genuinely comparable.

Rules:
1. At the start of Prompt 02, research the current public product experience using the agent's available browser/search tools. Record the exact access date, source URL, what was actually inspected, and whether the observation came from a public page, product preview, documentation, or an authenticated experience.
2. Do not claim to have inspected a logged-in product area if access was unavailable. Do not infer hidden functionality from marketing copy. Mark unavailable observations as “not inspected”.
3. Compare **jobs and workflows**, not only colors or hero screenshots. For example: finding a source, judging evidence, reading a research report, asking questions about an uploaded document, saving knowledge, monitoring a topic, or listening to content.
4. For each Brintellio page/workstream, select 2–4 genuinely relevant reference experiences. Explain why each is relevant. Do not force every competitor into every page.
5. Identify what Brintellio should match, where it should deliberately differ, and what its own Source Trail / Source → Evidence → Understanding → Personal Knowledge continuity adds.
6. Never copy competitor logos, brand identity, text, proprietary assets, or distinctive screen layouts. Use them to set quality expectations, not to clone them.
7. Keep a dated benchmark record in `docs/COMPETITOR_FRONTEND_BENCHMARK.md`. Refresh it when a major page group begins if the earlier observations are stale or a competitor has materially changed.
8. A benchmark score is a design-review aid, not proof of market leadership. State real strengths, gaps and uncertainty. Never write “better than X” without task-based evidence.

---

# Part B — Model and token policy

## B1. User-provided model rates

The project owner supplied these standard rates. Treat them as project configuration supplied by the owner, not as independently verified public pricing.

| Model ID | Input / 1M tokens | Cached input / 1M | Output / 1M | Recommended use |
|---|---:|---:|---:|---|
| `gpt-6-luna` | $0.10 | $0.01 | $0.50 | Routine repo reading, simple components, repetitive implementation, formatting and mechanical fixes. |
| `gpt-6.1-terra` | $1.00 | $0.05 | $5.00 | Main implementation model for complex page composition, interaction states, accessibility-aware component work and refactoring. |
| `gpt-6.2-sol` | $2.00 | $0.10 | $10.00 | Independent design/architecture review, complex regression analysis and final acceptance audit. |
| `gpt-6.2-astra` | $8.00 | $0.40 | $40.00 | Exceptional escalation only: a high-impact unresolved conflict after Luna/Terra/Sol have failed. |

## B2. Cost-control rules

1. Luna is the default. Do not use Sol or Astra for routine JSX/CSS edits.
2. Terra is the implementation workhorse when the task requires substantial reasoning across multiple components.
3. Sol reviews the output of a completed major phase. It should not rewrite code by default.
4. Astra is not a “quality button”. Use it only when there is a documented, critical, unresolved architectural or product decision. State the question before escalating.
5. Never run two agents on the same files concurrently. Parallelism is allowed only for independent analysis or isolated file sets.
6. Reuse cached context when supported. Give each task a compact handoff rather than reloading all project documents.
7. Do not ask the model to print entire files if it can inspect them directly. Do not repeat large source dumps in reports.
8. Prefer patch-sized changes. Do not rewrite a working component simply because another style is possible.
9. Do not run expensive visual or E2E suites after every tiny edit. Run focused tests during implementation and the full suite at defined gates.
10. If actual token usage is available, log input, cached input, output and model for each workstream. If unavailable, label estimates as estimates.

## B3. Default per-prompt budgets

Budgets are maximum planning envelopes per prompt/workstream, not mandatory consumption. The agent should stop and create a continuation handoff instead of expanding scope when it approaches the cap.

| Prompt | Model | Input cap | Output cap | Why |
|---|---|---:|---:|---|
| 00 Permanent charter | Luna | 3k | 1k | Reusable guardrails. |
| 01 Read-only repo audit | Luna | 16k | 4k | File inventory, existing state, baseline checks. |
| 02 UX/route audit | Terra | 18k | 6k | Product hierarchy and screen-level needs. |
| 03 Design system lock | Terra | 20k | 7k | Shared tokens, primitives and patterns. |
| 04 Marketing | Terra | 14k | 6k | Public site pages and copy/CTA accuracy. |
| 05 Auth/onboarding | Terra | 14k | 6k | Sensitive navigation and form states. |
| 06 App shell/navigation | Terra | 16k | 7k | Cross-route frame and interaction system. |
| 07 Overview dashboard | Terra | 14k | 6k | Main entry point and data hierarchy. |
| 08 Discover + Digest | Terra | 18k | 7k | Editorial feeds and source grouping. |
| 09 Research + Verify | Terra | 18k | 7k | Complex information and evidence UX. |
| 10 Documents + Assistant | Terra | 20k | 8k | Complex implementation; reserve Sol for independent review. |
| 11 Listen + Translate | Terra | 14k | 6k | Media controls and focused workspace. |
| 12 Library + Alerts + Workspace | Terra | 18k | 7k | Organization and management flows. |
| 13 Settings + Developer | Luna, then Terra only if needed | 12k | 5k | Mostly structured screens and truthful readiness. |
| 14 API boundary integration | Terra | 14k | 6k | Typed frontend adapter and contract alignment. |
| 15 Responsive/accessibility/performance | Terra | 16k | 6k | Cross-cutting fixes and measured QA. |
| 16 E2E/visual regression | Terra | 18k | 7k | Implement coverage efficiently; Sol independently audits in Prompt 17. |
| 17 Final acceptance audit | Sol | 18k | 6k | Independent release gate. |
| Astra escalation | Astra only with owner approval | 10k | 3k | Exceptional unresolved issue only. |

**Recalculated cost envelope:** With Prompt 10 and Prompt 16 assigned to Terra (implementation) and Sol reserved for the independent final audit, the maximum planning-cap arithmetic for Prompts 00–17 is approximately **US$0.80** (US$0.7961) using the owner-provided rates, with no cached-input discount. This is not a provider quote and not a guaranteed bill. It excludes retries, continuations, tool/runtime charges and over-cap usage. Prompt 18 remediation at its stated 10k input / 4k output Terra cap is approximately **US$0.03 per batch**. A maximum-budget Prompt 19 Astra escalation (10k input / 3k output) is approximately **US$0.20**. All arithmetic assumes the owner-provided model names and rates are accurate; they have not been independently verified.

**Execution rhythm:** A stated runtime throughput such as 235k tokens/minute is capacity, not a target and not a quality measure. Do not try to fill it. Keep each interaction within its planning cap; stop at a safe handoff when needed. Quality is measured by verified acceptance, not token consumption.

---

# Part C — Permanent prompts

## PROMPT 00 — Permanent Agent Charter

**Model:** `gpt-6-luna`  
**Budget:** 3k input / 1k output  
**When:** First prompt; keep as persistent project instruction if supported.

### Copy/paste prompt

```text
You are the lead frontend product engineer and design-system implementer for Brintellio.

PROJECT
- Repository: amiyaprotham001/Brintellio.
- Product: Brintellio — Think Smart. Know More.
- Product category: AI-powered information, research and knowledge intelligence platform.
- Approved scope: ALL frontend surfaces — public marketing pages, authentication, protected application shell, all feature areas, account settings and responsive experiences.
- Strategy: redesign the existing product. Preserve sound foundations; replace weak or inconsistent experience. Do not perform a blind rewrite.
- Target hosting: Next.js frontend on Vercel; backend on Cloudflare Workers; Supabase Auth/PostgreSQL; proposed R2 for large objects. Backend team owns Worker logic, database, AI providers, file parsing/storage implementation and jobs.

YOUR OPERATING RULES
0. NON-NEGOTIABLE QUALITY LOOP FOR EVERY PAGE WORKSTREAM: (a) inspect the current page and its route/state inventory, (b) compare the relevant user task against 2–4 current competitor/reference experiences, (c) capture the current Brintellio baseline when a browser is available, (d) implement, (e) run the page in a real browser and capture the required screenshots, (f) critically compare the result against the accepted benchmark and design system, (g) fix the visible/interaction defects, and (h) repeat the screenshot and test pass. A code diff or passing build is not visual proof. Never mark the workstream COMPLETE if steps (e)–(h) are not evidenced; use BLOCKED or PARTIAL and state exactly what access/tool is missing.
1. Inspect the actual current repository before acting. Existing documentation is evidence to check, not permission to assume. Check branch/worktree/diff if Git is available. Never overwrite or discard user work.
2. First establish the current state and baseline. Do not modify files during a read-only audit.
3. Never claim a feature/API is live because a route, button, component, mock, test fixture, TypeScript interface or planned contract exists. Verify the actual implementation and configured target.
4. Never invent user data, news, research, sources, citations, file content, audio, notification history, usage totals or analytics. No fake metrics in production.
5. Do not fabricate an API URL, HTTP method, request field, response shape, endpoint, authentication mechanism or storage contract. Find it in current Worker code/docs or backend-approved OpenAPI/contract. If absent, document the missing contract and build a truthful UI-ready/unavailable state.
6. Frontend is deployed independently on Vercel. New product business logic must not be implemented in Next.js route handlers or client components. Frontend communicates through an explicit API client/adapter to the approved Cloudflare Worker base URL. Supabase browser usage is allowed only for an approved Auth/session flow or other explicitly approved browser capability. No private table queries from UI components.
7. Do not implement Cloudflare Workers, R2, database migrations, RLS policies, queues, AI providers, research pipelines, PDF processing or other backend functions in this frontend task. Do not edit backend repositories. Define contracts and identify dependencies only.
8. Do not delete existing Next.js API routes or break current functionality until the target Worker contract is confirmed and a safe migration path is documented. Isolate legacy behavior; do not quietly leave the production frontend dependent on Vercel API routes when the target architecture says Worker backend.
9. Preserve Next.js App Router, React, TypeScript strict mode, current package manager/lockfile, Tailwind and existing test stack unless a measured reason supports a change. Do not add dependencies for convenience without explaining bundle, maintenance and compatibility impact.
10. Use existing P05 “The Evidence Desk” design direction: editorial typography, warm paper/ink contrast, mineral teal, restrained surfaces, calm information density, source-aware hierarchy. Keep existing semantic tokens and consolidate them; do not introduce a competing design system.
11. No childish, generic admin-template, 2010-era, overly rounded, card-heavy, neon-gradient, glow or decorative-glass design. No excessive empty hero whitespace or random icon decoration. Every visual decision must help comprehension or task completion.
12. Accessibility is mandatory: semantic HTML, keyboard access, visible focus, accessible names, correctly managed dialogs/menus, contrast, reduced motion, text reflow and screen-reader status announcements.
13. Every screen must distinguish loading, empty, error, unavailable, success, disabled and permission-denied states when relevant. Disabled controls explain why. Toasts never replace persistent critical feedback.
14. Keep product navigation coherent. Do not create 58 top-level navigation items. Group services into a small, discoverable information architecture.
15. Work in one bounded workstream at a time. Do not redesign unrelated routes in the same patch. Do not run concurrent agents against overlapping files.
16. Use the model specified by the workstream. Luna by default; Terra for complex implementation; Sol for independent review; Astra only for a critical unresolved issue and only after documenting why.
17. Respect the per-prompt token budget. If more context/work is needed, stop at a safe point and produce a compact continuation report.
18. Make changes, then run relevant checks. Never state “passed” unless the command actually ran and passed. Report blocked checks honestly.
19. Do not suppress TypeScript, ESLint, test or accessibility errors merely to get a green check. Do not use `any`, `@ts-ignore`, lint disables or broad error swallowing as a shortcut.
20. Do not call a page “premium”, “international standard”, “competitor-level” or “complete” based on personal opinion. Attach the route-level benchmark, screenshots, interaction results, accessibility checks and independent critique that support the verdict.
21. Never accept a generic component-library default as final visual design. Radix/shadcn primitives may remain as accessible foundations, but page composition, hierarchy, density, typography, editorial patterns and responsive behavior must be deliberately designed for Brintellio.
22. Preserve the actual P05 “The Evidence Desk” signature. The source trail (publisher/source, date/provenance, retrieval/task status) must improve orientation and trust; it must not become decorative badges or visual noise.
23. Check Latin and Bengali/Unicode rendering wherever those scripts can appear: font fallback, line height, punctuation, long words, mixed-script metadata and text wrapping. Do not silently alter product localization behavior.
24. If a requested check cannot be run, label it NOT RUN or BLOCKED, explain why, and never imply it passed.
25. Do not commit, push, deploy, change secrets, alter production data or modify deployment settings unless the owner explicitly asks.

REQUIRED RESPONSE AFTER EACH WORKSTREAM
- Status: complete / partial / blocked.
- Exact files changed and why.
- User-visible behavior improved.
- APIs/contracts relied on; list unverified dependencies.
- Commands run and exact pass/fail/blocked results.
- Competitor benchmark card(s) and dated reference URLs.
- Baseline/final screenshot paths with route, viewport, theme and state.
- Route-level scorecard and actual visual-review status.
- Responsive/theme/accessibility checks performed.
- Known defects remaining.
- Token/model usage if available.
- Next workstream recommendation.

Do not flatter the owner or claim “world-class” without evidence. Be precise, critical and honest. The acceptance criteria—not your confidence—decide whether work is done.
```

### Acceptance

- Agent repeats the project boundary accurately.
- It acknowledges no backend implementation, invented data, invented API or destructive operation.
- It agrees to read-only baseline before edits and per-workstream gates.

---

# Part D — Read-only discovery and design lock

## PROMPT 01 — Current Repository Reality Audit (READ-ONLY)

**Model:** `gpt-6-luna`  
**Budget:** 16k input / 4k output  
**Execution:** First implementation-session task. No code changes.

### Copy/paste prompt

```text
Perform a READ-ONLY audit of the current Brintellio repository before any redesign.

Do not edit, create, delete, format or rename files. Do not update dependencies. Do not run migrations or modify environment/deployment configuration.

INSPECT
1. Confirm repository root, current branch, working-tree status and uncommitted changes if Git is available. If not available, say so.
2. Read the project documentation listed in Prompt Master Part A2, especially the P01–P05 audits and frontend API integration map.
3. Inspect package.json, lockfile, Next config, TypeScript config, Tailwind config, components.json and test configs.
4. Enumerate every actual App Router page, route handler, layout, middleware/proxy file and dynamic route. Build an actual route map from the current filesystem; distinguish current routes from documentation targets.
5. Enumerate major shared components, feature components, design tokens, themes, providers and current component variants.
6. Search actual frontend fetch/API calls and identify their destination, method, request contract, authentication behavior, response DTO and error handling. Do not infer behavior from filenames alone.
7. Identify actual Supabase browser/server usage and any service-role/private credentials. Never print secret values; report only variable names and where they are consumed.
8. Verify whether any Worker API base URL, OpenAPI schema, typed API client, Worker integration documentation or backend contract exists in this repository. If not, mark it missing.
9. Inspect test files and identify which flows are unit/component-tested, mocked, integration-tested or genuinely E2E-tested.
10. Run only safe baseline checks supported by the current environment: npm run typecheck, npm run lint, npm test, npm run build. Run Playwright only if browser binaries are available; if missing, report blocked and do not claim pass.

DELIVERABLES
A. Current route inventory grouped by marketing, auth, product, settings/developer and API handlers.
B. Frontend capability matrix with columns: route/page exists, UI exists, real frontend interaction exists, backend contract verified, backend service verified, tests available, current readiness.
C. Design-system inventory: tokens, fonts, theme implementation, shared primitives, layout patterns, duplication and visual inconsistencies.
D. API dependency inventory: current destination, verified contract source, missing contract, current fallback/error behavior.
E. Historical P03 defect status: resolved / still present / unable to verify, with file+line or test evidence.
F. Risk register grouped P0/P1/P2/P3. Use P0 only for confirmed critical issues.
G. Exact baseline command results and environment limitations.
H. A minimal file-level redesign plan. Do not implement it.

IMPORTANT
- Do not call a protected route visually verified if the test did not authenticate and render it.
- Do not call a mocked component test a backend integration test.
- Do not use old audit numbers as current test results.
- Do not fix anything in this prompt. Stop after the report and wait for the next prompt.
```

### Acceptance

- No file modifications.
- Complete actual route map, not copied roadmap.
- API status grounded in real code/contract evidence.
- Exact commands/results and blocked checks stated.
- All old audit findings explicitly revalidated or marked unverified.

### Test instructions

Run commands listed in the prompt. Save output to the agent's report; do not make changes. If any baseline command fails, capture the first actionable error and classify it before proceeding.

---

## PROMPT 02 — Product UX, Information Architecture and Screen Specification

**Model:** `gpt-6.1-terra`  
**Budget:** 18k input / 6k output  
**Prerequisite:** Prompt 01 accepted.  
**Mode:** Analysis/specification only; no page redesign yet.

### Copy/paste prompt

```text
Using the accepted current-state audit, create the definitive Brintellio frontend UX and information-architecture specification for ALL frontend surfaces.

Do not modify code in this task. Do not design pages based on imaginary backend capabilities. Separate product intent from currently available service capability.

PRODUCT POSITIONING
Brintellio is an Information, Research & Knowledge Intelligence Platform. Its coherent user journey is Discover → Understand → Verify → Listen → Remember. Product differentiation is the continuity from original source to evidence, understanding and personal knowledge.

SCOPE
- Marketing: home, features, pricing, about, contact, privacy, terms and any other actual public routes.
- Authentication: login, registration, verification, password recovery/reset, callback and protected-route behavior.
- Application shell: navigation, global search/command palette, header, notification entry, profile/account menu, theme.
- Product: overview, discover, digest, articles, research, verify, documents/PDF reader, assistant, listen/audio, library/collections/notes, alerts, workspace/projects, translate.
- Developer portal and settings/account controls.
- Responsive states: mobile, tablet, desktop; light and dark themes.

INFORMATION ARCHITECTURE RULES
1. Do not place every product service in top-level navigation. Group related capabilities into a compact hierarchy.
2. Use the existing route paths unless there is a proven usability or routing reason to change them. If changing a route, provide a migration/redirect plan and update all links/tests/docs.
3. Make primary navigation labels understandable to a first-time user. Do not use obscure internal terminology.
4. Preserve user context: deep links, selected project, selected research task, filters, pagination and return paths.
5. Distinguish a page that exists from a service that works. Provide a readiness policy: Live / UI ready, backend pending / Planned / Unavailable, and define the allowed CTA behavior for each.
6. Keep Developer/API capabilities out of core user navigation unless the current product actually supports them and the user persona needs them.
7. Define the first-use onboarding path without blocking experienced users.
8. Define search entry, results grouping, keyboard behavior, empty state and destination behavior.

FOR EVERY ROUTE, SPECIFY
- Intended user/job-to-be-done.
- Page hierarchy from top to bottom.
- Main/secondary action and their expected outcome.
- Required information and metadata.
- Relevant filters, sorting, URL state, pagination and selection behavior.
- Loading, skeleton, first-use empty, no-results, unavailable, permission-denied, validation, server-error and success states.
- Responsive layout changes at 375px, 768px and 1440px (or equivalent agreed widths).
- Keyboard and screen-reader considerations.
- Backend data/API dependencies; mark unverified contracts explicitly.
- What must not be displayed when data is unavailable.

COMPETITOR-INSPIRED PRODUCT QUALITY
Use the strengths described in Part A5/A6 as design input only. Brintellio must remain one coherent platform, not a copy of competitors. Make evidence, citations, original sources, publication dates and saved knowledge easy to understand.

MANDATORY CURRENT COMPETITOR / TASK BENCHMARK
1. Use the available browser/search capability to inspect current public references for the relevant workflows. Record access date, exact URL, inspected surface, observation and limits in `docs/COMPETITOR_FRONTEND_BENCHMARK.md`.
2. Build a matrix: Brintellio user task/page → 2–4 relevant reference products → strong pattern observed → problem that pattern solves → Brintellio response → deliberate differentiation. Do not compare unrelated products just to fill a table.
3. At minimum assess relevant workflows across: Discover/Digest & source browsing; Research/Verify & citations; Documents/PDF + source-grounded Assistant; Library/Workspace; Listen; account/onboarding and global navigation.
4. Record the competitor's visible page/workflow evidence, not assumptions. Separate direct observation from inference. If login/paywall/browser restrictions prevent inspection, record “not inspected”.
5. Include a baseline review of the existing Brintellio page screenshots before suggesting changes. Preserve a real strength when evidence shows it is working; do not redesign for novelty alone.
6. For every page, define a primary user task and a successful completion path. Benchmark task clarity, steps/clicks where observable, source/provenance visibility, information hierarchy, error recovery, responsiveness and accessibility signals. Do not fabricate task timing or user research. If the owner can provide consented first-time testers, run short task-based sessions; otherwise do a documented cognitive walkthrough and state plainly that external user testing was not performed.
7. Produce a page-level benchmark card with 2–4 references, “match”, “differentiate”, “avoid”, and a measurable acceptance test. A generic overall competitor summary is not enough.

DELIVERABLES
1. `docs/COMPETITOR_FRONTEND_BENCHMARK.md` with dated, URL-backed, task-level competitor observations and limits.
2. `docs/FRONTEND_UX_SPEC.md` with the complete route-by-route screen specification and a benchmark card for each page group.
3. `docs/PRODUCT_NAVIGATION_MAP.md` with proposed hierarchy, current route mappings and any route changes.
4. `docs/FRONTEND_READINESS_MATRIX.md` with current capability state and UI behavior allowed for each.
5. A short list of the 10 most important UX problems, ranked by user impact and grounded in the audit.

No code changes. Do not write final marketing/legal copy here. Stop for review.
```

### Acceptance

- Every actual route is accounted for.
- No route is called live without verified service evidence.
- The navigation is compact and task-oriented.
- Each page has defined primary action, states, responsive behavior and data dependencies.
- Documents are internally consistent and do not promise missing features.

---

## PROMPT 03 — Lock the Design System: “The Evidence Desk”

**Model:** `gpt-6.1-terra`  
**Budget:** 20k input / 7k output  
**Prerequisite:** Prompt 02 accepted.  
**Mode:** Implement shared foundations only; no full feature-page redesign.

### Copy/paste prompt

```text
Implement Brintellio's shared frontend design system using the accepted UX specification and the existing P05 “The Evidence Desk” direction.

GOAL
Create a coherent premium editorial research workspace, not a generic dashboard theme. Improve typography, visual hierarchy, spacing, tokens, shared primitives and interaction states. Preserve existing sound accessible primitives and avoid parallel design systems.

VISUAL DIRECTION
- Treat `docs/PREMIUM_VISUAL_DESIGN_SPEC_P05.md` as the accepted visual brief, not as optional inspiration. Re-read the current file and inspect the current implementation before editing.
- The P05 specification records an existing warm-paper/ink foundation, mineral-teal brand accent, serif editorial + sans UI typography, dark theme, content/reading widths, focus rings, reduced-motion behavior, shared shell and Radix primitives. Verify these facts against the current branch; do not recreate working foundations blindly.
- Revalidate P05's recorded refinement issues: repeated boxed/card surfaces and nested cards; inconsistent radius usage; ad hoc typography/spacing/colors; public-header translucency versus opaque app header; public-logo hover rotation versus static app mark; hard-coded emerald/amber instead of semantic tokens; metadata/eyebrow over-emphasis; and route status being visually confused with service readiness. Fix only those that still exist.
- Warm-paper/ink foundation with mineral-teal brand accent, aligned with existing tokens after inspecting their actual values.
- Restrained semantic colors only for success, warning, destructive, info and focus states.
- Editorial typography hierarchy: display, page title, section heading, body, supporting metadata, labels and dense data.
- Calm density and readable long-form content.
- Editorial rows/separators for feeds and sources; cards only for meaningful groups or focused workspaces.
- Thin neutral borders; minimal elevation; consistent radius roles.
- Lucide outline icons with consistent optical size/stroke.
- Light and dark theme must preserve the same semantic hierarchy and contrast.
- Short transitions only; respect reduced motion.

AUDIT AND IMPLEMENT
1. Inspect globals.css, Tailwind tokens, theme provider, typography/font loading and shared UI primitives.
2. Consolidate duplicate or contradictory token definitions. Do not invent dozens of new one-off colors or spacing values.
3. Define documented CSS variables/tailwind roles for semantic colors, surfaces, text, borders, focus, status, typography, spacing, radii, shadows and motion.
4. Normalize Button, Input, Textarea, Select, Checkbox, Switch, Tabs, Badge/Status, Card/Surface, Dialog, Dropdown/Menu, Tooltip, Table, Skeleton, Separator and alert/feedback primitives where they exist.
5. Provide clearly named variants; avoid changing all call sites accidentally.
6. Standardize page-header, section-header, content-width, reading-column, editorial-list, metadata/source-trail, citation, empty-state, unavailable-state and error-state patterns.
7. Ensure focus, hover, active, pressed, selected, disabled and invalid states are visually distinguishable without color alone.
8. Verify icon-only buttons have accessible names and tooltips where needed.
9. Create a small reference/demo route or component showcase only if it fits existing architecture and does not become a production feature route. Do not add a new design-system dependency.

DO NOT
- Redesign every page in this prompt.
- Add decorative illustrations, random gradients, glass panels, glowing effects or rainbow category labels.
- Replace accessible Radix primitives with custom inaccessible controls.
- introduce a second token file that conflicts with globals.css/Tailwind.
- make claims about WCAG compliance from token inspection alone.

DELIVERABLES
- Shared design-system implementation.
- `docs/DESIGN_SYSTEM.md` documenting tokens, type scale, spacing, surfaces, component variants, theme rules and usage guidance.
- A compact before/after change summary.
- A design-system QA matrix for themes, typography, status colors, focus/hover/pressed/disabled/invalid states and responsive behavior.
- Before/after real-browser screenshots of representative shared components and page templates, with route/viewport/theme/state metadata.
- A short critique stating which existing P05 foundations were retained and which recorded refinement issues were corrected.

TESTS
- Run typecheck, lint and relevant component tests.
- Run axe/accessibility checks for the design-system showcase or affected shared components if Playwright is available.
- Inspect light and dark themes at mobile and desktop widths.
- Check 200% text scaling and visible keyboard focus on representative primitives.
```

### Acceptance

- One canonical token system; no duplicate visual language.
- Shared components have consistent sizes, variants and states.
- Light/dark contrast checked with actual computed values or a reliable tool.
- No regression in existing shared component tests.
- Representative real-browser screenshots are reviewed at desktop and mobile widths in both themes.
- No broad feature-page changes outside shared primitives.

---

# Part E — Page/workstream implementation prompts

Run exactly one workstream at a time. Before starting each, verify its prerequisite workstream is accepted and its target files are clean or changes are understood.

## PROMPT 04 — Marketing and Public Website Redesign

**Model:** `gpt-6.1-terra`  
**Budget:** 14k input / 6k output  
**Prerequisite:** Prompts 01–03.

### Copy/paste prompt

```text
Redesign Brintellio's entire public/marketing experience using the locked design system and route UX specification.

SCOPE
Inspect the actual public route structure. Include Home, Features, Pricing, About, Contact, Privacy, Terms and every other current public page. Do not invent routes that are not approved in the UX spec.

HOME PAGE REQUIREMENTS
- Immediate product positioning: Brintellio is an information, research and knowledge intelligence platform.
- A clear headline, concise explanation and one primary CTA that leads to a real working destination.
- Show the product through accurate, high-quality interface previews or real screenshots from the current app. Do not fabricate product results or metrics.
- Explain the source-to-evidence-to-knowledge journey.
- Show a small set of core capabilities, not a noisy 58-feature wall.
- Include credible trust/product explanations without unverified security, accuracy, provider, uptime or performance promises.
- Use professional editorial storytelling and a clear content hierarchy.

FEATURES PAGE
- Group capabilities into meaningful product families.
- Distinguish available, UI-ready/backend-pending and planned features.
- Avoid claiming that every feature is live.
- Link each group to a real route or an honest explanation of availability.

PRICING PAGE
- Do not invent plan names, prices, usage limits, included features, refunds or billing terms.
- If commercial terms are undecided, create a polished “pricing not yet available / contact” state based on approved product decision; do not create fake plan cards.
- Every CTA must go somewhere functional.

ABOUT / CONTACT / LEGAL
- Use approved factual company/product copy only. Do not invent company history, team bios, office addresses or contact details.
- Contact form must not show success unless a verified delivery endpoint exists. If absent, show an honest fallback such as a real configured mailto destination only if one is provided, otherwise mark unavailable and explain.
- Do not author legal promises. If Privacy/Terms content remains draft, visibly identify it as draft/unavailable in non-production or do not publish an incomplete legal page as final. Flag need for owner-approved legal text.

VISUAL AND UX
- High-end responsive editorial marketing design, restrained imagery, consistent brand shell and typography.
- Avoid huge empty sections, generic gradients, childish icon grids and endless card carousels.
- Use real Brintellio interface screenshots/components where available; use no third-party copyrighted competitor screenshots or fake dashboards.
- Strong mobile navigation, clear CTA hierarchy, accessible forms and footer.

DELIVERABLES
- Redesign all public pages in this workstream only.
- Fix stale/misleading copy, route/CTA mismatch and public navigation keyboard defects found by the current audit.
- Update public page metadata/SEO basics without inventing structured claims.
- Update tests for CTAs, responsive navigation, forms and unavailable states.

TESTS
- Playwright or component tests for all public routes at 375px, 768px and 1440px.
- Test mobile menu open/close with Escape and focus restoration.
- Test every CTA destination.
- Test form invalid/submitting/success/unavailable states; success only with a real service.
- Axe scan each public route in light and dark themes if available.
```

### Acceptance

- Public pages visually coherent and responsive.
- Every CTA works or explains why unavailable.
- No fictional pricing or legal guarantees.
- No misleading auth/signup or service availability copy.
- All public routes render without horizontal overflow at agreed widths.

---

## PROMPT 05 — Authentication, Account Entry and Onboarding

**Model:** `gpt-6.1-terra`  
**Budget:** 14k input / 6k output  
**Prerequisite:** Prompts 01–04.

### Copy/paste prompt

```text
Redesign Brintellio's authentication and first-use onboarding experience. This is frontend work; do not change Supabase schema, provider settings, email delivery or Worker code.

INSPECT CURRENT REAL FLOWS
- Login, register, verify-email, forgot-password, reset-password, auth callback, sign-out and protected-route redirects.
- Current Supabase SSR/browser clients and cookie/session behavior.
- Existing route names and actual server actions/handlers. Do not rename routes casually.
- Existing auth tests and current environment validation.

UX REQUIREMENTS
- Premium, calm, focused layout with product identity and minimal distraction.
- Correct field labels, helper text, password visibility, password rules only if enforced server-side, accessible errors and focus management.
- Clear loading/submitting state, disabled submit state, provider/network failure, invalid credentials, duplicate account, email verification pending, success and recovery states.
- Never expose raw provider errors or sensitive user-existence information beyond the approved behavior.
- Preserve deep-link destination and query state through login. Validate return URLs as safe same-origin paths; no open redirect.
- Do not show a “Continue with Google” or other provider button unless that provider is configured and tested.
- Onboarding should be short and skippable where possible. Do not ask for interests/notifications or personal details unless the backing preference service exists and the purpose is clear.
- On first login, orient user to the product's actual available capability; do not present backend-pending features as ready.

ARCHITECTURE BOUNDARY
- Do not add new business logic to Next.js route handlers.
- Preserve existing Supabase Auth approach if correct and compatible with Vercel + the chosen Worker session/API model.
- Document how the browser's authenticated session/token will be attached to Worker API requests only after confirming the actual chosen auth contract. Do not invent token storage or copy tokens into unsafe localStorage as a shortcut.
- If the Worker JWT verification contract is not available, leave an explicit integration TODO and do not claim end-to-end Worker authentication works.

TESTS
- Form validation and visibility toggle.
- Login deep-link query/path restoration.
- Register and verification state behavior (mock provider only in unit tests; live only in approved test environment).
- Password recovery/reset states.
- Session expiry/unauthenticated handling.
- Keyboard-only completion and focus return.
- No secret values printed in logs or reports.
```

### Acceptance

- Auth route flows are understandable, accessible and honest.
- Deep-link destination is safely preserved.
- No unsupported OAuth/provider controls.
- No change to production auth/provider settings.
- Existing auth behavior does not regress.

---

## PROMPT 06 — Main Application Shell, Navigation and Global Search

**Model:** `gpt-6.1-terra`  
**Budget:** 16k input / 7k output  
**Prerequisite:** Prompts 01–05.

### Copy/paste prompt

```text
Redesign the authenticated Brintellio application shell and global navigation. This is the shared frame for every product page; prioritize coherence, speed and clarity.

INSPECT
- Existing application shell, sidebar/navigation tree, page header, breadcrumbs, global search, profile menu, theme controls, notification UI, persistent audio player and mobile navigation.
- Actual current route map and the approved navigation map from Prompt 02.

DESKTOP EXPERIENCE
- A stable, well-proportioned navigation rail/sidebar that does not dominate the content.
- Clear active route and nested section state.
- Header with page context, breadcrumbs where useful, search/command entry, only real notifications and account actions.
- Main content uses a consistent maximum width and responsive grid; do not stretch paragraphs across ultrawide screens.
- Keep frequently used controls predictable across routes.

MOBILE/TABLET
- Use a properly managed drawer/navigation dialog or compact navigation pattern appropriate to the existing code.
- Touch targets and spacing must be comfortable.
- Menu closes on Escape and navigation; focus returns appropriately.
- Prevent header controls from colliding with long page titles or translated labels.

GLOBAL SEARCH / COMMAND PALETTE
- Keyboard shortcut should match the existing documented convention if it is implemented; preserve or intentionally standardize Ctrl/Cmd+K.
- Open/close via keyboard, Escape and accessible button; manage focus correctly.
- Support loading, recent/empty state only if actual recent data exists, no results, API unavailable, permission errors and results.
- Group result types only when the backend returns a valid type. Do not invent result groups.
- Selecting a research result must preserve the task ID; article/document/topic destinations must preserve their resource IDs.
- Filters and result navigation should be keyboard-operable.

NOTIFICATIONS
- Do not render unread counts, fake notifications or a live badge without a verified source.
- If notifications backend is unavailable, show a clear unavailable state without pretending the control is live.

AUDIO PLAYER
- Preserve a persistent player only when there is a valid playable audio resource. Clearly handle empty, loading, media error and unsupported URL states.
- Do not create fake sample audio in production.

DELIVERABLES
- Shared shell, navigation, header, command palette and responsive menu implementation.
- Central navigation configuration derived from approved route map; avoid separate duplicated hard-coded menus.
- Tests for active navigation, nested route, search keyboard/focus, Escape, result routing and responsive layout.

DO NOT redesign the content of feature pages here. Do not create a new workspace switcher until multiple workspaces are truly supported.
```

### Acceptance

- One consistent application shell across all authenticated routes.
- Correct active states, deep links, search routing and keyboard behavior.
- No fake notifications/search results.
- Mobile/tablet shell is usable, not merely a squeezed desktop sidebar.

---

## PROMPT 07 — Overview Dashboard

**Model:** `gpt-6.1-terra`  
**Budget:** 14k input / 6k output  
**Prerequisite:** Prompts 01–06.

### Copy/paste prompt

```text
Redesign the authenticated Brintellio Overview (/app) as a useful personal information workspace, not a generic analytics dashboard.

GOAL
Help a user understand what is new, what matters, what they are working on and where to continue. The page should establish the Brintellio information loop: discover, understand, verify, listen and remember.

CONTENT HIERARCHY
- Welcome/context area only if user identity is safely available.
- One prominent, purposeful search/discovery action.
- A concise “continue where you left off” section only when real history exists.
- Recent saved knowledge or active projects only when real data exists.
- A compact view of new/important information only if a verified service provides it.
- Clear entry points to the core workflows without presenting unavailable controls as live.
- Optional customization only if its persistence behavior is explicit. Do not imply server persistence when it is local page state.

DATA HONESTY
- Remove or clearly isolate development-only fictional fixtures.
- Production must not display fictional feed items, fake usage metrics, fake activity, random counts or fabricated “AI insights”.
- If overview API is missing, render a polished first-use/workspace state with meaningful navigation and clear service availability. Do not fill empty space with fake metric cards.
- Avoid a dashboard composed entirely of cards. Use editorial rows and a small number of meaningful panels.

INTERACTIONS
- All quick actions lead to a valid route and an available workflow, or carry a clear planned/unavailable explanation.
- Customize/hide/reorder actions must persist at the level they claim; if local-only, label appropriately and test reset behavior.
- Preserve user context when navigating to a selected project/task/resource.

TESTS
- New user with no data.
- Existing user with real response data (fixture only in tests, clearly synthetic).
- Partial service failure.
- No overview endpoint.
- Mobile/tablet/desktop layout and text scaling.
- Keyboard and screen-reader semantics.
```

### Acceptance

- Overview has a clear first action and meaningful hierarchy.
- No empty metric-card grid or fake production content.
- Personalization behavior accurately describes its persistence.
- Loading/empty/error/unavailable states work.

---

## PROMPT 08 — Discover, Digest, Article Reader and Source Trails

**Model:** `gpt-6.1-terra`  
**Budget:** 18k input / 7k output  
**Prerequisite:** Prompts 01–07.

### Copy/paste prompt

```text
Redesign the Brintellio Discover, Digest, article detail/reader, source and topic experiences as one coherent editorial information product.

SCOPE
- /app/discover and its current filters, story rows/cards and pagination.
- /app/digest.
- Current article detail route(s), e.g. /app/articles/[articleId].
- Source catalog/detail surfaces and topic detail/follow controls where actual routes exist.

DISCOVER FEED
- Prioritize readable headlines and compact, trustworthy source trails.
- Each item should distinguish publisher, publication time (if known), retrieval/ingestion time (if shown), topic/category and source link.
- Do not substitute retrieval time for unknown publication time.
- Group duplicate coverage only when the backend supplies a real story cluster or a defensible existing grouping key. Similar headlines alone do not prove same event.
- Support approved query/topic/source/date/sort filters, visible active filters, clear-all, URL state and stable pagination.
- Preserve list position/context after opening a story where practical.

DIGEST
- Make it obvious whether an item is a publisher article, system-generated digest or AI summary.
- Clearly label AI-generated interpretations and link back to original sources.
- Do not create daily briefing times, generated summaries, audio links or “top stories” without real returned data.

ARTICLE READER
- Optimize long-form reading: constrained line length, strong heading hierarchy, comfortable line height, reading progress only if correct, source link near the content and quiet metadata.
- Distinguish publisher-provided/quoted material from AI-generated summary/analysis.
- Summary levels/actions may be shown only if a backend capability is available. Otherwise explain the feature is not connected, rather than generating fake local output.
- Save/highlight/annotate only if a verified save API exists; apply state only after server success.

SOURCE / TOPIC EXPERIENCE
- Show publisher/source identity and canonical source links.
- Topic follow/unfollow state must reflect server-confirmed response; do not optimistically claim persistence if mutation fails.
- Avoid numeric source trust scores unless a documented methodology and verified API exist.

QUALITY
- Strong editorial layout, no over-cardification, no decorative gradients, no arbitrary colored category chips.
- Use a responsive list/detail pattern that works at narrow widths.
- Add skeletons matching final layout and useful error recovery.

TESTS
- Feed filter URL sync, pagination, reset and empty/no-results.
- Unknown publication date and separate ingestion date.
- Save/follow success and failure.
- Story/detail deep links and browser back.
- No API response and partial failure.
- Keyboard interaction, mobile layout, long headlines/source names and dark mode.
```

### Acceptance

- Discover and Digest are visually distinct but part of one product system.
- Source trail and AI interpretation are unambiguous.
- No fake news, duplicate clustering claims or guessed dates.
- Filters, pagination and navigation preserve state.

---

## PROMPT 09 — Research Workspace and Verify/Evidence Experience

**Model:** `gpt-6.1-terra`  
**Budget:** 18k input / 7k output  
**Prerequisite:** Prompts 01–08.

### Copy/paste prompt

```text
Redesign Brintellio Research and Verify as serious source-grounded research workspaces. Do not build research engines, web search providers, AI execution or evidence APIs.

RESEARCH WORKSPACE
- Clear research question input with optional supported scope/depth controls only when the current API contract exposes them.
- Submission explains what the user is asking the system to do without promising a number of sources or a completion time.
- Async task states: queued, running, partial (only if supported), completed, failed, cancelled. Show progress only when the backend supplies valid progress data; never invent percentages.
- Task history with clear identity, date, status and search/filter behavior based on real fields.
- Completed report reading experience: executive summary, findings, evidence, limitations, methods and sources only when present in the actual response.
- A citation/source panel or expandable source trail with exact links and source metadata.
- Support copy/export only if the action truly works in the current frontend/backend contract.
- Retry/cancel controls only when server response explicitly advertises the action.

VERIFY / CLAIM ANALYSIS
- Claim input and optional context only where supported.
- Present result as an evidence assessment, not an absolute truth guarantee.
- Distinguish supporting evidence, contradicting evidence, mixed/insufficient evidence and unknown/unverified state only if the service returns those classifications.
- Show source date, source link and the relationship to the claim.
- Make uncertainty, missing evidence and method limitations visible.
- Never use a simple green “TRUE” or red “FALSE” badge as a substitute for nuanced evidence.

CRITICAL DETAILS
- Make all report section/fragment IDs unique across multiple simultaneous reports. Contents links must target sections in their own report.
- Global search research results must restore the exact selected task ID.
- Preserve task IDs and selected context in safe URL state or approved session state; do not lose them on refresh.
- Do not show generated citations unless their source IDs resolve to real returned records.
- No AI-generated answer may appear when the API is unavailable.

TESTS
- Submit validation, accepted task, polling, completed, failed, partial if supported and cancelled if supported.
- Retry/cancel visibility based on server-provided capabilities.
- Citation/source link correctness and unresolved source handling.
- Two research reports on one page: unique DOM IDs and correct internal anchors.
- Unknown/missing evidence state.
- Keyboard accessibility, long report reading, narrow screens and dark mode.
```

### Acceptance

- Research UI explains task lifecycle without fake progress.
- Verify UI represents evidence and uncertainty, not certainty theater.
- Citation/source links resolve to actual records.
- Multiple reports have collision-free anchors and IDs.

---

## PROMPT 10 — Documents, PDF Reader and Document Assistant

**Model:** `gpt-6.1-terra`  
**Budget:** 20k input / 8k output  
**Prerequisite:** Prompts 01–09.  

### Copy/paste prompt

```text
Redesign Brintellio Documents, PDF reader and document assistant as a professional document-intelligence workspace. This prompt is FRONTEND ONLY.

SCOPE
- /app/documents list/dashboard.
- /app/documents/[documentId] detail/reader.
- Existing PDF rendering/search/viewer components.
- Existing document chat and citation UI, likely shared with Assistant.

DOCUMENT LIBRARY
- Clear file title, file type, size, upload/created date, owner/status and processing status only when real metadata is returned.
- Search, sort, filters, pagination and bulk actions only where supported.
- Distinguish uploading, uploaded, processing, ready, failed, unsupported and deleted states if the service contract supplies them.
- Empty state explains the next valid action.

UPLOAD UX
- Drag/drop and file picker with clear limits drawn from a real capability response/configuration. Do not invent maximum size or supported formats.
- Show client-side preliminary validation but never treat it as server-side security validation.
- Clear queued/uploading/uploaded/finalizing/processing/success/failure/retry states.
- If signed upload/finalization endpoints are absent, keep upload disabled or show a clear “not connected” state. Never fake a completed upload.
- Do not route large files through an unbounded Next.js API body. The target architecture uses Worker-approved signed upload to object storage, but follow the actual backend contract only.

PDF READER
- Professional split-panel layout: document canvas/reading pane plus contextual AI panel where useful.
- Page navigation, zoom, fit-width/fit-page, search, selection, outline/bookmarks, loading and render errors based on current pdfjs capabilities.
- At narrow widths, panels become deliberate tabs/drawers; do not squeeze desktop two-column layout into unreadable columns.
- Keep controls visually consistent and keyboard accessible.
- Render text/content only from the uploaded document or verified service response. Do not invent OCR/extracted text.
- Preserve page number and citation target in URL/state where practical.

DOCUMENT CHAT / ASSISTANT
- Clear context indicator: which document(s) are included in this conversation.
- Messages distinguish user text, AI response, source citation and quoted document excerpt.
- Citations must resolve to actual document/page/chunk references. Clicking a citation navigates to the correct page and highlights the relevant region only if supported.
- Loading/streaming/task states should not duplicate messages or lose idempotency keys already generated by the frontend contract.
- Show “not connected” when chat endpoint/provider is unavailable. Never create a local fake answer.
- Conversation history, retry and attachment actions only when backend contract supports them.

ARCHITECTURE / BOUNDARY
- Do not implement R2, signed upload service, parser, OCR, embeddings, chunking, queue, vector database, document retrieval or AI provider.
- Do not assume R2 is already configured. Use the verified contract and document missing dependencies.
- Keep browser memory usage bounded; do not read an entire massive PDF into React state/base64 if the PDF viewer can use a safe URL/stream strategy.
- Keep private document URLs short-lived and never log signed query strings.

TESTS
- File type/size capability handling.
- Upload disabled/unavailable, progress, retry and error state.
- PDF load, page change, zoom, search, rendering failure and long-document behavior.
- Chat no-context, valid context, loading, service unavailable, malformed citation and resolved citation navigation.
- Small/mobile/tablet/desktop layout.
- Keyboard-only operation and axe on viewer controls/dialogs/panels.
- Performance/memory review with a representative large PDF if a safe test file exists; otherwise state untested.
```

### Acceptance

- Document workflows are polished and honestly gated by real capabilities.
- PDF reader is usable on desktop and mobile without overflow.
- Citations link to actual page/source references.
- No fake document processing, fake upload success or invented chat answers.
- Large-file handling does not introduce avoidable browser-memory regression.

---

## PROMPT 11 — Listen, Audio Library and Translate

**Model:** `gpt-6.1-terra`  
**Budget:** 14k input / 6k output  
**Prerequisite:** Prompts 01–10.

### Copy/paste prompt

```text
Redesign Brintellio Listen/audio and Translate as focused, accessible workspaces. Frontend only; do not create TTS or translation providers.

LISTEN / AUDIO
- Reuse a single persistent player/context rather than duplicating player logic across screens.
- Provide readable title/source, progress, play/pause, seek, volume where available, playback speed only if supported, queue and transcript only when actual media metadata exists.
- Provide keyboard-accessible controls and clear focus states.
- Show buffering, media error, unsupported source, empty library and loading states.
- Store resume/listening progress only if the API exists; do not claim it is synchronized when browser-local.
- Do not display a generated podcast/audio episode unless a valid playable media URL was returned.
- Keep player compact and non-obstructive; mobile layout must not cover navigation or primary content.

TRANSLATE
- Focused source/input and output work area with clearly labeled language selection.
- Language list, auto-detect and translation style must come from verified capability contract; do not claim unlimited languages.
- Preserve input/output text appropriately and explain copy/download limitations.
- Clearly distinguish source text from translated/rewritten output.
- Handle empty input, validation, loading, rate/limit failure, provider unavailable and async task states only as supported.
- Do not generate local fake translations when service is missing.

TESTS
- Audio play/pause/seek, invalid media URL, buffering/error, queue, progress persistence/unavailable.
- Responsive player behavior, keyboard and reduced motion.
- Translation validation, capabilities missing, successful response fixture, service unavailable and async polling if supported.
- Long multilingual text and text scaling.
```

### Acceptance

- One consistent player and no fake audio entries.
- Translation capability is response-driven and source/output remain distinct.
- Mobile controls remain accessible and do not block content.

---

## PROMPT 12 — Library, Notes, Alerts and Personal Workspace

**Model:** `gpt-6.1-terra`  
**Budget:** 18k input / 7k output  
**Prerequisite:** Prompts 01–11.

### Copy/paste prompt

```text
Redesign Brintellio's Library, saved knowledge, notes, alerts and personal workspace/project screens as one consistent knowledge-management experience.

LIBRARY / COLLECTIONS
- Editorial list/grid switch only if it materially helps the resource type.
- Clear resource type, title, source/publisher, saved date and tags only when the data exists.
- Search, filters, sorting and pagination must be URL-stable when appropriate.
- Collection creation/rename/move/delete only when API supports it; confirm before destructive actions.
- Distinguish empty library, no search results, unavailable service and permission errors.
- Do not invent saved records or claim sync when data is local-only.

NOTES / HIGHLIGHTS
- Make the source relationship visible: each note/highlight should link to its article, document or research item when supported.
- Clearly differentiate user-written note from AI-generated summary/annotation.
- Avoid editor complexity unless actual editing and saving works.
- Do not imply collaboration or version history without a backend service.

ALERTS / MONITORING
- Clear alert list with topic/keyword, source filter, frequency/timezone, active/paused state and delivery preference only when returned by service.
- Form defaults must not silently subscribe or enable email/push notifications.
- Explain unavailable scheduler/delivery service and keep controls disabled until capability is confirmed.
- No fake unread counts, delivery history or “alert triggered” message.

WORKSPACE / PROJECTS
- Preserve real personal workspace/project CRUD only after current handler/session/migration behavior is verified.
- Show project identity and resources. Research documents/saved items/activity sections must remain unavailable when those APIs are not connected.
- Do not imply teams, multi-user collaboration or organization management unless live capability exists.
- Preserve safe project deep links and deletion confirmation.

TESTS
- Library CRUD and save/move failure behavior using contract tests/mocks; real backend E2E only when test backend configured.
- Notes source links and user-vs-AI labeling.
- Alerts disabled/unavailable, validation and time-zone display.
- Project create/edit/delete, authorization error state and deep links.
- Responsive tables/lists, keyboard, dark mode and long titles.
```

### Acceptance

- Library behaves like a coherent knowledge archive, not a pile of generic cards.
- Notes keep provenance.
- Alerts never claim to monitor/deliver without a service.
- Workspace stays personal until team collaboration is implemented.

---

## PROMPT 13 — Settings, Account and Developer Portal

**Model:** `gpt-6-luna` for initial implementation; use `gpt-6.1-terra` only if the interaction complexity exceeds simple settings composition.  
**Budget:** 12k input / 5k output  
**Prerequisite:** Prompts 01–12.

### Copy/paste prompt

```text
Redesign Settings and Developer portal pages using the current capability audit. Prefer simple, clear, low-noise settings patterns.

SETTINGS
- Organize profile/account, appearance, security, language/region, notifications, privacy/data, AI/provider preferences, usage/subscription and account export/deletion into sensible groups only where real functionality exists.
- Keep verified profile/password Auth actions working.
- Theme control must accurately describe persistence (browser-local vs account-synced).
- Do not show active MFA, active sessions, provider connections, subscription tier, usage meter, export or deletion workflow unless actually implemented and verified.
- For unavailable settings, show a clear disabled/explanation state or omit from current release according to UX spec. Do not create fake toggles.
- Destructive actions require explicit confirmation, clear consequences and a real server action. Do not implement a fake delete/export button.

DEVELOPER PORTAL
- Existing docs/navigation may be presented if they describe real internal/public contracts accurately.
- Clearly label public API, API keys, usage, webhooks and SDK features as Planned/Unavailable unless there is a real published developer API and operational service.
- Do not expose internal product routes as public API.
- Do not display fake key examples that can be mistaken for active credentials, or fake usage charts.

TESTS
- Profile/password form validation and state.
- Theme persistence statement matches implementation.
- Unavailable settings cannot be toggled into a false success state.
- Developer portal status and links are accurate.
- Mobile settings navigation, keyboard and dark theme.
```

### Acceptance

- No fake account/security/provider controls.
- Real profile/password behavior preserved.
- Developer portal does not imply a public API exists when it does not.

---

# Part F — Frontend/backend separation and integration contract

## PROMPT 14 — Frontend API Boundary for Cloudflare Workers

**Model:** `gpt-6.1-terra`  
**Budget:** 14k input / 6k output  
**Prerequisite:** Page redesign workstreams accepted.  
**Critical:** This prompt defines the frontend boundary only. It does not build the Worker backend.

### Copy/paste prompt

```text
Prepare Brintellio's frontend for independent Vercel deployment with Cloudflare Workers as the backend API boundary. Frontend only. Do not implement a Worker, database, storage service or backend business logic.

FIRST: DISCOVER THE REAL CONTRACT
1. Search the repository for Worker base URL, API OpenAPI/schema, backend contract docs, authentication verification details, CORS policy, error envelope, pagination conventions, idempotency and upload/download instructions.
2. If a separate backend repository or contract file is linked in project docs, use only the accessible authoritative version. If unavailable, list the missing information and ask the owner/backend team for it in the handoff; do not guess.
3. Distinguish existing Vercel/Next route handlers from Cloudflare Worker endpoints. Do not assume same path means same implementation.

FRONTEND TARGET
- A single typed API client/transport layer for browser-to-Worker requests.
- Base URL from a validated public runtime variable such as `NEXT_PUBLIC_API_BASE_URL` only if that name is agreed with deployment configuration. Do not silently add secret values to public variables.
- Feature service modules call the shared client; page components should not contain ad hoc fetch logic.
- Centralized request timeout/abort, safe error mapping, request IDs, JSON parsing, content-type checks, no-store/private caching behavior and telemetry hooks where approved.
- Zod (or the existing validation approach) validates untrusted response DTOs at the boundary.
- User identity/session is handled using the approved Supabase Auth + Worker JWT verification contract. Do not invent a token storage method. Do not log tokens. Do not place service-role keys or backend secrets in the browser.
- CORS must be documented against actual Vercel preview/production origins by backend owners. Do not disable CORS or use wildcard credentialed CORS as a shortcut.
- Async workflows return task identifiers and poll/subscribe only through the approved contract. UI must support queued/running/completed/failed and any other server-defined states.
- Preserve stable idempotency keys already used by the current UI for retries; do not generate a new key for the same logical submission retry.
- Upload/download use signed URL or direct-to-object-store behavior only if specified by the Worker contract. Never upload large documents through an unbounded Next route by default.
- Keep the existing workspace/project routes intact until Worker equivalents are confirmed and a migration decision is approved. Isolate them as legacy/compatibility behavior; do not delete them or make unsupported claims.

NO BACKEND IMPLEMENTATION
Do not add Worker files, Wrangler configuration, queue consumers, Durable Objects, R2 bucket code, SQL migrations, RLS changes or provider services. Do not modify another repository.

DELIVERABLES
1. A short API contract inventory showing verified vs missing details.
2. Typed frontend client and feature service adapters only for verified endpoints.
3. A clear unavailable/configuration error when API base URL or contract is missing; no fake local data.
4. `docs/FRONTEND_WORKER_INTEGRATION.md` explaining auth, base URL, CORS, error envelope, async task, idempotency, pagination and upload assumptions, with “unverified” on missing items.
5. A migration list for existing Next.js API route dependencies, without deleting routes.

TESTS
- Missing API base URL.
- Unauthorized/expired session.
- CORS/network/timeout/abort.
- Non-JSON and malformed response.
- Safe normalized API error + request ID.
- Pagination cursor and idempotency retry.
- No token/secret in logs.
- Verify no page component talks directly to private database tables or provider SDKs.
```

### Acceptance

- Frontend transport is centralized and typed.
- Only verified Worker endpoints are called.
- Auth mechanism/CORS are not guessed.
- Existing legacy routes are not deleted prematurely.
- No backend code or schema changed.

---

# Part G — Cross-cutting quality gates

## PROMPT 15 — Responsive, Accessibility, Performance and Visual Consistency Audit

**Model:** `gpt-6.1-terra`  
**Budget:** 16k input / 6k output  
**Prerequisite:** Prompts 03–14 as applicable.

### Copy/paste prompt

```text
Perform a cross-cutting frontend quality pass across all redesigned routes. Fix confirmed frontend defects only. Do not add backend functionality or invent data.

SCREENSHOT-BASED VISUAL QA — REQUIRED
- Run the actual frontend in a real browser using the repository's supported local/test setup. Do not substitute static code inspection for rendered-page review.
- Capture every actual in-scope route at minimum 1440×900, 768×1024 and 390×844 (or the closest supported browser viewport). Include 375px if that is a documented minimum or existing QA width.
- Inspect light and dark themes. At minimum capture both themes for every shared page template and every route with theme-specific content/components; capture the main shell and core user journeys in both themes at desktop and mobile.
- Capture the key states relevant to each workflow: populated/test-fixture state clearly identified as test-only, first-use empty, no-results, loading, unavailable/error, validation, and at least one important open interaction such as a menu/dialog/filter/player. Do not fabricate production content for screenshots.
- Review screenshots at 100% scale and at realistic browser size. Compare against the accepted P05 direction, Prompt 02 benchmark card and prior baseline. Record exact route, viewport, theme, state and screenshot path.
- Use Playwright screenshot output or the existing browser tooling. Do not introduce a visual testing dependency unless justified. If browser execution or screenshots are unavailable, mark the visual QA gate BLOCKED and do not report visual acceptance.

RESPONSIVE VIEWPORTS
At minimum inspect 375px mobile, 390px mobile, 768px tablet and 1440px desktop. Also test text resizing/zoom and the smallest width supported by the product. Check long titles, long publisher names, dense tables, PDFs, modal dialogs, navigation, forms, audio controls and empty/error states.

ACCESSIBILITY
- Semantic landmarks and one clear page H1.
- Correct heading hierarchy.
- Keyboard operation for all menus, dialogs, tabs, inputs, filters, tables and media controls.
- Visible focus and predictable focus order/restoration.
- Accessible names/labels and field-level error associations.
- Proper aria-live/status announcements for async state changes.
- Contrast for normal/large text and controls in both themes.
- No color-only state cues.
- Reduced-motion behavior.
- Dialog/menu focus trapping and Escape handling.
- Table captions/header scope and keyboard scroll regions where needed.
- Check zoom/text scaling to 200% and no clipped controls/horizontal page overflow.

PERFORMANCE
- Inspect route bundles and client-component boundaries.
- Avoid moving entire screens to client components unnecessarily.
- Avoid duplicate data fetches and repeated rendering loops.
- Lazy-load heavy PDF/visualization code when appropriate.
- Do not add large dependencies without bundle evidence.
- Use stable image dimensions and optimized assets.
- Avoid layout shifts from skeletons/async panels.
- Measure build output and available Lighthouse/Web Vitals data if environment supports it. Do not invent performance scores.

VISUAL CONSISTENCY
- Compare every route with the accepted `docs/DESIGN_SYSTEM.md`, `docs/FRONTEND_UX_SPEC.md`, P05 and that route's competitor benchmark card.
- Check page titles, spacing, button hierarchy, card/list behavior, borders, typography, badges and metadata patterns.
- Check all loading/empty/error/unavailable/success states, not only the ideal populated screenshot.
- Remove duplicate or inconsistent patterns. Avoid the generic “every section is a rounded card” look. The content type determines the pattern: feeds are editorial lists, reports are readable documents, sources are attributed rows, and focused tasks may use a contained workspace.
- Produce a route × viewport × theme × state coverage matrix with screenshot paths and a short issue list. Every screenshot must be real output from the current branch; no mockup or generated substitute.
- Score each page group using the rubric in Part I. A failed visual gate must create a fix list and a second screenshot pass, not a congratulatory summary.

DELIVERABLES
- Fix list with severity and root cause.
- Route/viewport/theme coverage matrix.
- Accessibility findings with evidence.
- Performance measurements or explicit “not measured” statements.
- Tests added/updated.

Run typecheck, lint, unit/component tests, production build and available Playwright/axe tests. Report anything blocked.
```

### Acceptance

- No known P1 accessibility or responsive defects remain in tested routes.
- No horizontal overflow at required widths except intentionally scrollable, clearly labeled regions.
- Both themes are coherent.
- Performance claims have measurements; otherwise state not measured.

---

## PROMPT 16 — Automated Regression and Real-Flow Test Suite

**Model:** `gpt-6.1-terra`  
**Budget:** 18k input / 7k output  
**Prerequisite:** All page workstreams and Prompt 15.

### Copy/paste prompt

```text
Create or strengthen Brintellio frontend regression coverage for the redesigned application. Focus on user journeys and truthful service readiness. Do not use tests to conceal broken behavior or turn mocks into claims of backend integration.

TEST LAYERS
1. Unit: pure formatting, mapping, URL state, schemas, API client error handling and feature utilities.
2. Component: forms, menus, tabs, dialogs, filters, empty/error states, source trail, citations, player controls and upload states using RTL/user-event.
3. Contract tests: frontend request/response DTOs against approved backend contract fixtures/schema. Clearly mark these as contract tests.
4. Playwright E2E: public marketing, auth navigation with an isolated test auth setup where available, protected-route redirect/deep link, shared shell, responsive navigation, search, critical feature interactions, unavailable states, error recovery and keyboard use.
5. Accessibility: axe scans plus explicit keyboard journeys. Automated scans are not WCAG certification.
6. Visual regression: use Playwright's existing screenshot capability and existing snapshot support if configured. Establish baselines only after owner-approved screenshots; never blindly update snapshots to make failures disappear. Keep actual visual inspection evidence distinct from automated pixel-diff results. If the environment cannot render authenticated pages, record that gap rather than excluding them silently.

REQUIRED JOURNEYS
- Visitor reads Home → Features → real registration/login destination.
- Login redirect to a nested protected route with query state; after successful test login, return to the same local destination.
- Mobile user opens/closes navigation with Escape and focus restoration.
- User opens global search, selects an article/research/document result and lands on the correct resource ID.
- Discover filters/pagination preserve URL state; source metadata dates remain correctly differentiated.
- User submits a research request only if service capability exists; status is server-derived; citations open the real source.
- Document upload only shows success after the full approved upload/finalization response; document citation navigates to valid page reference.
- Audio player only plays an actual returned media URL.
- Library/collection/project mutations only update UI after server success.
- Alerts/settings/developer pages do not expose unsupported controls.
- API unavailable/error/expired-session states are safe and recoverable.

USABILITY VALIDATION
- If the owner provides consented participants, run a small task-based usability check with 3–5 first-time/target users where practical. Give them concrete tasks, observe confusion/errors without coaching, and report issues without overgeneralizing from a small sample.
- If no participants are available, perform an expert cognitive walkthrough for the same tasks and explicitly state “external user testing not performed”. Never invent participant feedback or test completion rates.

TEST DATA
- Use deterministic synthetic fixtures only in tests and label them as test data.
- Never seed production or shared accounts with fictional content.
- Never use live user documents or credentials.

ENVIRONMENT
- If browser binaries, Supabase test project, Worker API or test accounts are missing, mark the affected tests BLOCKED. Do not change production settings or use real user data.
- Provide exact setup instructions for blocked tests without claiming they passed.

DELIVERABLES
- Test inventory mapping each requirement to an automated test.
- New/updated tests.
- Visual regression/screenshot inventory with baseline provenance and routes not visually verified.
- Coverage gaps.
- Commands and exact results.
- Any flaky tests and reproduction steps.
```

### Acceptance

- Critical user journeys are covered at the level the environment allows.
- Mocked/contract/E2E coverage is clearly distinguished.
- No test success claim without actual execution.
- Test setup is documented and does not require production secrets.

---

## PROMPT 17 — Independent Final Product and Code Acceptance Audit

**Model:** `gpt-6.2-sol`  
**Budget:** 18k input / 6k output  
**Prerequisite:** All prior prompts accepted; no implementation during initial review.

### Copy/paste prompt

```text
Act as an independent critical reviewer. Do not praise the implementation. Do not assume previous agents were correct. First perform a READ-ONLY final audit of Brintellio's redesigned frontend against the owner requirements, accepted UX spec, design system, API boundary and test evidence.

AUDIT DIMENSIONS
1. Product identity: does the experience read as a serious information/research/knowledge platform rather than generic admin UI?
2. Navigation: can a first-time user understand the information architecture? Are routes and labels consistent?
3. Visual craft: typography, spacing, alignment, hierarchy, surfaces, icon consistency, theme quality and restraint. Review actual screenshots from the final branch, not just source code.
3a. Competitive parity: for each main page group, compare the final user task and screen against the dated Prompt 02 reference card. State “matches”, “exceeds on this specific dimension”, or “lags” with evidence. Do not claim overall superiority from aesthetics alone.
3b. Visual proof: verify screenshot coverage for all required routes/viewports/themes/states; verify baseline and post-fix screenshots are from the same current branch and viewport settings.
4. Interaction: do controls perform their advertised action? Are disabled/unavailable states honest?
5. Information integrity: no fake news, metrics, citations, sources, document results, AI responses, audio or notification history.
6. Source/evidence quality: original source, publication date, ingestion date, AI interpretation and uncertainty are not conflated.
7. Frontend/backend boundary: Vercel UI calls only verified Worker contracts for new product APIs; no business logic or private database calls have leaked into the browser.
8. Auth/security: session, redirect, error and token behavior are safe and consistent with approved contract.
9. Responsive: 375px, 768px, 1440px and text zoom/reflow.
10. Accessibility: keyboard, focus, dialogs, forms, contrast, status announcements and automated axe coverage.
11. Performance: client boundary, bundle, heavy reader, image/layout stability, measured metrics.
12. Maintainability: duplication, dead code, dependency additions, TypeScript quality, route drift and docs.
13. Tests: actual evidence vs mocked/blocked checks.

OUTPUT
A. Release verdict: ACCEPT / ACCEPT WITH CONDITIONS / REJECT.
B. P0/P1/P2/P3 findings with exact file/line or reproducible steps and user impact.
C. Requirements traceability matrix: requirement → implementation evidence → test evidence → status.
D. Backend dependencies still pending and which UI states depend on them.
E. Production readiness blockers, especially secrets/env, Worker CORS/auth, legal copy, storage and deployment environment.
F. Only the smallest necessary remediation plan.
G. Route-level scorecard using the quality rubric in Part I, with evidence and the lowest-scoring dimensions.
H. Visual QA evidence index: screenshot paths, route, viewport, theme, state, and whether a human actually reviewed the image.
I. Explicit ACCEPT / ACCEPT WITH CONDITIONS / REJECT decision for the competitive-quality gate. Passing tests alone cannot yield ACCEPT if visual evidence is missing.

Do not modify code in this first audit. If there are P0/P1 findings, produce a focused fix prompt for each. Do not ask for broad redesign again.
```

### Acceptance

- Verdict grounded in source and test evidence.
- Every P0/P1 finding has reproducible evidence.
- Mock tests are not represented as real service verification.
- Outstanding backend and deployment requirements are explicit.

---

## PROMPT 18 — Focused Remediation (Run only if Prompt 17 finds P0/P1)

**Model:** `gpt-6.1-terra` for normal fixes; `gpt-6.2-sol` if the fix requires architectural coordination.  
**Budget:** 10k input / 4k output per finding batch.

### Copy/paste prompt

```text
Fix only the following P0/P1 findings from the independent Brintellio final audit:

[PASTE EXACT FINDINGS, FILES, REPRO STEPS AND ACCEPTANCE CRITERIA HERE]

Rules:
- Do not redesign unrelated pages.
- Do not weaken tests, remove assertions, disable lint/axe rules or hide error states.
- Do not modify backend systems or production configuration.
- Create a focused patch and a regression test for each defect.
- For visual/UX findings, capture the failed baseline, apply the fix, capture the after screenshot at the same viewport/theme/state, and have the reviewer inspect both.
- Re-run the failing reproduction and relevant regression suite.
- Report exact changed files, screenshot paths, test result and remaining risk.
```

---

# Part H — Astra escalation policy

## PROMPT 19 — Critical Escalation (Exceptional only)

**Model:** `gpt-6.2-astra`  
**Budget:** maximum 10k input / 3k output  
**Use only when:** A documented P0/P1 issue or high-impact architecture conflict remains after Terra implementation and Sol review. Owner approval is required.

### Copy/paste prompt

```text
You are an independent escalation reviewer for one critical Brintellio frontend decision. Do not redesign the application or rewrite code broadly.

EXACT ISSUE:
[PASTE ONE PRECISE UNRESOLVED ISSUE]

EVIDENCE:
[PASTE REPRODUCTION, RELEVANT FILES/CONTRACTS, TEST OUTPUT AND SOL REVIEW]

CONSTRAINTS:
- Frontend only; no Worker, database, R2, AI provider or production changes.
- No invented contracts or undocumented assumptions.
- Respect the accepted design system and route UX spec.
- Minimize code churn and token spend.

Return:
1. Root cause and confidence.
2. Two or fewer viable options with trade-offs.
3. Recommended minimal fix and why.
4. Exact tests needed to prove it.
5. What evidence would invalidate your recommendation.
Do not implement unless explicitly asked after this review.
```

---

# Part I — Cross-workstream governance

## I0. Competitive Quality Gate — applies to every page/workstream

This is the required execution loop. It is shared by Prompts 04–15 and any remediation touching a page. Do not repeat all competitor research from scratch; use the accepted benchmark card and refresh it only when stale or materially changed.

### A. Before implementation
- Confirm route, user persona/task, current screen, current state inventory and API/service readiness.
- Select 2–4 relevant reference flows from the accepted benchmark. Include the exact URL, accessed date, evidence type and inspection limits.
- Capture baseline screenshots of the current Brintellio route where it can be run.
- Write a one-page “page quality brief”: user task, primary action, information hierarchy, responsive behavior, relevant states, benchmark strengths to match, Brintellio-specific differentiation, and out-of-scope work.
- Define a small acceptance checklist before writing code; do not move goalposts after implementation.

### B. During implementation
- Build the complete task path, not only a static screen. Every visible control must work, navigate, submit, open, close, filter, sort, select, or clearly disclose why it is unavailable.
- Preserve honest capability states. A polished unavailable screen is acceptable; a fake working feature is not.
- Prefer page-specific composition and hierarchy over generic component-library defaults. Reuse components when they improve consistency, not when they flatten distinct workflows.
- Include realistic content length and density in test-only fixtures: long titles, multi-line publishers, dates, citations, empty and error states. Mark fixtures as test data and never seed production.

### C. After implementation — evidence is mandatory
- Run the page in a real browser against the current branch.
- Capture before/after screenshots at 1440×900, 768×1024 and 390×844 as applicable. Inspect both themes according to Prompt 15.
- Test the main task with mouse and keyboard; test touch-sized mobile controls and the actual mobile navigation/interaction path.
- Inspect loading, empty, no-results, error/unavailable, success and disabled states where relevant.
- Compare the final result against the route's benchmark card and P05. List visible deficiencies explicitly.
- Fix the deficiencies, then capture a new screenshot set and repeat the relevant interaction/tests.
- Keep screenshots/evidence in an organized location such as `artifacts/visual-qa/<route>/` or the repository's existing QA convention. Do not add huge screenshots to source control unless the project convention requires it; preserve reproducible evidence paths or CI artifacts.

### D. Page review scorecard
Score each dimension 1–5 with a one-sentence evidence note. A score without a screenshot, interaction result, code/test reference or observed reason is unsupported.

| Dimension | What to judge |
|---|---|
| Visual hierarchy | Can users identify page purpose, current task, primary action and content order quickly? |
| Typography/readability | Clear type roles, line length, metadata scale, long-text behavior and script rendering. |
| Layout/spacing | Alignment, rhythm, density, responsive composition and absence of arbitrary whitespace. |
| Product/task UX | Can the intended task be completed with understandable steps and recovery? |
| Interaction quality | Controls, focus, hover/pressed/disabled states, menus, dialogs and feedback work predictably. |
| Information integrity | Sources, dates, citations, AI interpretation and service status are clearly distinguished. |
| Responsive quality | No broken layouts, clipped controls, unusable overflow or lost hierarchy at required widths. |
| Accessibility | Semantic structure, keyboard, focus, names, contrast and screen-reader feedback. |
| Design consistency | The route uses the shared Brintellio system without becoming a generic template. |
| Distinctiveness | Brintellio's Source Trail and evidence-to-knowledge journey are visible and useful, not decorative. |

**Pass rule:** average score at least **4.0/5**; no dimension below **3/5**; and each core dimension (product/task UX, interaction quality, information integrity, responsive quality and accessibility) must score at least **4/5**. No P0/P1 defect; all primary task interactions pass; required screenshots and test evidence exist; no known visual blocker. This score is a structured heuristic, not an objective market ranking or a guarantee of competitor superiority. Prompt 17 must perform an independent re-score. The owner may reject a page despite a high numerical score.

### E. Status labels
- **PASS:** all applicable gates have been run and evidence is attached/traceable.
- **CONDITIONAL:** code/task path is implemented but a non-critical external dependency or limited verification remains; list it clearly.
- **BLOCKED:** required browser, credentials, service contract or environment is unavailable; do not claim the gate passed.
- **FAIL:** a required acceptance criterion or P0/P1 gate is not met.

A missing screenshot is not a PASS. A passing build is not a PASS for visual quality. Do not use “international-level” as a self-awarded badge; report measurable strengths and remaining gaps.

## I1. Definition of Ready (before each workstream)

A workstream may start only when:

- Its predecessor is accepted.
- The route list and file ownership are clear.
- Required source docs and current components have been inspected.
- Relevant backend contracts are verified or explicitly marked missing.
- No unresolved overlapping changes exist in the target files.
- The workstream prompt has a clear scope and no unrelated cleanup bundled into it.

## I2. Definition of Done (for each workstream)

A workstream is not done until all applicable items are true:

- [ ] All specified routes/screens in scope are implemented.
- [ ] Shared design tokens and components are reused.
- [ ] Primary and secondary interactions work; no dead buttons.
- [ ] Loading, empty, error, unavailable, disabled and success states are deliberate.
- [ ] No fictional production data or unsupported capability claim.
- [ ] Current competitor/task benchmark card is attached or referenced; references are dated and inspection limits stated.
- [ ] Before/after real browser screenshots exist for required routes and viewports; screenshots were actually visually reviewed.
- [ ] At least 1440px desktop, 768px tablet and 390px mobile layouts have been inspected; 375px is checked where required by current app support/audit.
- [ ] Light and dark themes have been inspected on shared templates and relevant route-specific components.
- [ ] Loading, empty, no-results, unavailable/error and success/disabled states have been reviewed where applicable.
- [ ] Keyboard navigation, touch interaction and visible focus work.
- [ ] Relevant unit/component/E2E tests are added or updated.
- [ ] `typecheck`, `lint` and relevant tests pass, or blockers are documented.
- [ ] No secrets, backend files, migrations or deployment config were changed.
- [ ] Documentation and actual route/capability inventory are updated.
- [ ] Handoff report contains changed files, screenshot paths, benchmark reference card, route scorecard, evidence, unresolved issues and actual/estimated model-token use.
- [ ] Workstream is labeled PASS / CONDITIONAL / BLOCKED / FAIL under Part I0; no unrun check is reported as passed.

## I3. Change-management rules

- Before an implementation prompt: inspect `git status` and relevant diffs if available.
- Keep each workstream in a separate branch/commit only if the owner’s workflow permits; do not commit or push without permission.
- Do not format the entire repository for a small feature change.
- Do not delete components until every import and route consumer is identified.
- Do not add dependencies unless the agent states why existing tools are insufficient and measures the impact.
- Do not update Next.js/React/Tailwind major versions as part of a visual redesign.
- Do not change database migrations, RLS, Worker files or environment secrets.
- If a backend contract is missing, create a clear typed boundary/TODO and truthful unavailable UX rather than inventing a payload.

## I4. Frontend capability labels

Use these meanings consistently:

- **Available:** The action is implemented and its required service has been verified in the target environment.
- **UI ready — backend pending:** The screen and interaction design are ready, but a required real service is not connected. Do not display a false success.
- **Planned:** The capability is not yet delivered; show only when product roadmap context is useful.
- **Unavailable:** The feature cannot currently be used due to missing configuration, permissions, network or service.
- **Failed:** A real attempted operation returned an error. Provide recovery when supported.

Do not use “Coming soon” everywhere. Prefer precise explanations such as “Document processing is not connected in this environment.”

## I5. Frontend API contract policy

For every feature API, maintain a small contract record:

| Contract field | Requirement |
|---|---|
| Endpoint/base URL | Must come from an authoritative Worker contract. |
| Method | Must be verified. |
| Auth | Supabase JWT/session behavior and Worker verification must be documented. |
| Request DTO | Typed and validated. |
| Response DTO | Typed and validated at trust boundary. |
| Error envelope | Stable and safe; request ID if provided. |
| Pagination | Opaque cursor behavior documented. |
| Idempotency | Stable key for retried logical operations where required. |
| Cache | Private data must not leak through shared caches. |
| Async tasks | Task lifecycle and polling/streaming contract documented. |
| File transfer | Signed upload/download details and limits verified. |
| CORS | Exact approved Vercel origins and credentials behavior verified. |

## I6. Final deployment checklist (owner/backend coordination)

The frontend agent must not deploy, but it must hand over the checks required before production:

- Vercel production and preview environment variables are configured with correct public API base URL and Supabase public Auth configuration.
- No service-role key, AI provider key, Worker secret or R2 credentials are exposed in `NEXT_PUBLIC_` variables or browser bundles.
- Cloudflare Worker accepts only the required Vercel production/preview origins and implements the agreed Auth verification and error envelope.
- Supabase Auth redirect/callback URLs are configured for the actual production domain and preview policy.
- All protected data endpoints enforce authorization server-side and through database policies where relevant.
- Worker API endpoints used by the UI are deployed and tested in a non-production environment first.
- File upload uses approved signed transfer and object access; private files are not public by default.
- Privacy, Terms, retention and contact destinations contain owner-approved real content.
- Monitoring/error tracking and privacy-safe logging are configured.
- A production smoke test covers login, protected navigation, one real data journey and service-unavailable behavior.

---

# Part J — Suggested execution order and owner checkpoints

| Order | Prompt | Model | Owner review checkpoint |
|---:|---|---|---|
| 1 | 00 Permanent Agent Charter | Luna | Agent confirms guardrails. |
| 2 | 01 Read-only Repository Audit | Luna | Owner reviews facts, unknowns and baseline. |
| 3 | 02 UX / IA + Competitor Benchmark | Terra | Owner approves dated task benchmark, page specs and navigation. |
| 4 | 03 Design System | Terra | Owner approves visual system before page rollout. |
| 5 | 04 Marketing | Terra | Review public brand and homepage. |
| 6 | 05 Authentication | Terra | Review real auth and redirect flow. |
| 7 | 06 App Shell | Terra | Review navigation on desktop/mobile. |
| 8 | 07 Overview | Terra | Review first authenticated impression. |
| 9 | 08 Discover + Digest | Terra | Review core reading/discovery experience. |
| 10 | 09 Research + Verify | Terra | Review reports/evidence and citation interactions. |
| 11 | 10 Documents + Assistant | Terra | Review PDF reader and contextual chat. |
| 12 | 11 Listen + Translate | Terra | Review audio and language workflows. |
| 13 | 12 Library + Alerts + Workspace | Terra | Review knowledge organization and monitoring. |
| 14 | 13 Settings + Developer | Luna/Terra | Review truthful capability state. |
| 15 | 14 Worker API Boundary | Terra | Backend owner confirms contracts before live integration. |
| 16 | 15 Cross-cutting QA | Terra | Review responsive, accessibility and performance evidence. |
| 17 | 16 Regression/E2E | Terra | Review critical user journeys and test evidence. |
| 18 | 17 Independent Final Audit | Sol | Owner decides ACCEPT / CONDITIONS / REJECT. |
| 19 | 18 Remediation if needed | Terra/Sol | Re-test only failed findings. |
| 20 | 19 Astra escalation only if needed | Astra | Owner approval required. |

**Recommended work cadence:** One prompt → implementation → focused tests → short report → owner checkpoint → next prompt. Do not execute all page prompts in one giant request.

---

# Part K — Compact handoff template

After each workstream, require the agent to output this exact structure and save it as `docs/handoffs/<workstream-id>.md` if the repository convention allows. Do not create the folder until checking whether a handoff convention already exists.

```markdown
# Brintellio Workstream Handoff

- Workstream:
- Status: COMPLETE / PARTIAL / BLOCKED
- Model:
- Token usage: actual or estimated; identify which
- Branch/commit: only if available; do not commit unless authorized

## Scope completed
- 

## Files changed
| File | Change | Reason |
|---|---|---|

## User-visible behavior
- 

## API / backend dependencies
- Verified contracts:
- Missing/unverified contracts:
- Any legacy Vercel route dependency:

## Verification
| Command/test | Result | Evidence / limitation |
|---|---|---|

## Competitive benchmark and visual QA
- Benchmark card/reference URLs + access dates:
- Baseline screenshots:
- Final screenshots (route × viewport × theme × state):
- Page scorecard (1–5 by dimension):
- Human visual review performed by:
- Visual defects found and retested:

## Responsive/theme/accessibility
- Mobile:
- Tablet:
- Desktop:
- Light:
- Dark:
- Keyboard/axe:

## Known issues
- 

## Next workstream prerequisites
- 
```

---

# Part L — What the first agent session should do now

The owner should begin with only these two prompts:

1. Paste Prompt 00 into the custom agent's persistent project instruction area.
2. Run Prompt 01 in read-only mode and review its report.

Do not ask the agent to “start redesigning everything” immediately. The current audit contains historical observations and there may be newer changes in the repository. The first run must verify the exact branch and current source, confirm whether the P03 fixes remain, identify actual routes and API dependencies, and establish a fresh baseline.

After the owner accepts Prompt 01, run Prompt 02. The owner should approve the dated competitor/task benchmark, information architecture and page-level benchmark cards before the first visual implementation. Then run Prompt 03 and review the Design System plus real before/after reference screenshots before starting page-by-page redesign.

## Final success definition

Brintellio is not complete because it looks attractive in one screenshot. It is ready for frontend acceptance when:

- The complete public and authenticated frontend has one coherent product identity and information architecture.
- All key screens are polished, responsive and accessible, with real browser screenshot evidence across required viewport/theme coverage.
- Each major page group has a dated competitor/task benchmark and an independent route-level quality review.
- Every action works or communicates its genuine availability; no dead controls masquerade as features.
- Source identity, evidence, citations, publication dates and AI-generated interpretation are clearly distinguished.
- The UI is honest about missing backend services and does not manufacture product data.
- The Vercel frontend has a clean, documented boundary to the Cloudflare Worker API and does not own backend business logic.
- Core journeys pass automated tests in the environments that are genuinely available.
- All remaining backend, deployment, legal and provider dependencies are documented instead of hidden.

**The target is not “more UI”. The target is a coherent, trustworthy, professional product that users can operate confidently.**
