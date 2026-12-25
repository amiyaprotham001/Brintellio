# Brintellio — Architecture Blueprint

> **Historical deployment blueprint, superseded (2026-12-23):** Its Vercel + Cloudflare Worker topology and deployment diagrams are not authoritative. The selected deployment is Cloudflare Workers + OpenNext for the full-stack Next.js app and Azure Linux VM Hono API. See `docs/production/07-deployment-authority-and-release-contract.md`. Product and domain guidance below remains usable only where compatible with that architecture.

**Status:** Platform architecture blueprint; partial implementation is present. **Repository state:** the Next.js frontend includes public pages, authentication, account settings, a protected product shell, personal workspace/project management, and multiple feature interfaces. Many product workflows still lack live provider integrations and are not production capabilities. See [frontend implementation status](docs/FRONTEND_ARCHITECTURE.md) for current details. **Product:** Brintellio — *Think Smart. Know More.* This document is not evidence of a production-ready system. Provider assumptions below remain subject to their stated validation gates.

## 1. Executive architecture

Brintellio is a personal information intelligence platform to discover, understand, research, verify, listen to, translate, monitor, and retain information. Its shared foundation is source-preserving content, evidence, personal knowledge and asynchronous processing—not a chatbot surrounded by unrelated features.

Build a Next.js App Router / React / TypeScript frontend and a Hono TypeScript API Worker in one repository. Use Supabase Auth, PostgreSQL with RLS, private Supabase Storage, Zod, React Hook Form, Tailwind, shadcn/ui and Lucide. Use the Vercel AI SDK only behind Brintellio-owned task/provider interfaces. Use PostgreSQL full-text search first. Supabase Queues and Cron are the initial job foundation, subject to measured plan/runtime/concurrency limits. Avoid adding backend services beyond the existing Worker, microservices, Kubernetes, Redis, GraphQL, a search cluster, or a vector database without a measured need.

### Deployment topology and current status

- **Frontend:** Next.js 15 App Router in the repository root, deployed to Cloudflare Workers through OpenNext.
- **Backend API target:** Hono TypeScript API in `/backend`, selected for an Azure Linux VM; its deployment and authentication contract remain unverified.
- **Data, auth, and storage:** Supabase Postgres with RLS, Supabase Auth, and private Supabase Storage.
- **Browser API calls today:** `src/lib/api/client.ts` uses same-origin credentials by default. The implemented workspace routes validate the Supabase SSR session server-side; local OpenNext build/preview evidence is recorded in `docs/production/08-cloudflare-pages-deployment.md`.
- **Backend authentication gate:** Verify Supabase session transport and independent JWT authorization in the Azure API before production; do not copy session tokens into localStorage or trust browser identity assertions.

**Release boundary: blocked.** The Workers + OpenNext / Azure VM target is approved, and a local Worker build/preview has been proven, but neither establishes production deployment, API integration or isolated staging. Do not enable new product mutations until staging verifies the endpoint, authorization, session lifecycle, CORS and same-origin forwarding/cache policy. Research and Verify submission are closed in the release build; the browser test fixture does not establish an integration.

Dependency direction: presentation → application use cases → domain rules/ports ← infrastructure adapters. Worker route handlers and Next.js Server Actions authenticate, validate, authorize, invoke a use case, and shape stable responses. They do not own complex business logic. Components do not access SQL or provider SDKs. Long-running work is queued; normal short-lived web requests submit jobs and return task IDs.

**Content rule:** preserve real source identity, original URL, publication time when known, retrieval time, and provenance. Model output is interpretation, not evidence. Citations must resolve to retrieved records. Verification communicates evidence status and uncertainty; it does not guarantee truth.

## 2. Assumptions and validation gates

- Launch is individual ownership first; create a private personal workspace per account. Membership structures are an extension seam, not a claim of initial collaboration.
- Initial ingestion is licensed/authorized RSS/API data and user-submitted URLs. Arbitrary crawling is not assumed lawful or reliable.
- Full copyrighted article text is not redistributed or retained by default. Validate licenses, source terms, retention and jurisdiction before ingestion.
- Billing, pricing, payment provider, usage limits and tax policy are undecided. Subscription tables are readiness only.
- AI, web search, academic, TTS and email providers have not been selected. Validate capability, retention, pricing, limits and contracts; do not assume feature parity.
- Benchmark Supabase Queue/Cron execution limits. If duration, retry, throughput or visibility are inadequate, add a dedicated worker only for those workloads.
- Embeddings/pgvector, user-owned provider keys, team collaboration, public APIs and webhooks are future decisions.
- Account export/deletion, content rights, analytics consent and privacy policy need product/legal validation.

## 3. System boundaries

1. **Presentation:** App Router pages/layouts, server components, limited interactive client islands, reusable accessible UI.
2. **Application:** use cases, orchestration, auth, authorization, contracts, rate limits and stable API DTOs.
3. **Domain:** discovery, article, research, document, verification, knowledge, audio, alert, search, workspace and usage rules; vendor-agnostic ports.
4. **Data access:** typed Supabase server clients, focused query/repository modules, migrations, RLS and transaction boundaries.
5. **Infrastructure:** AI/news/search/academic/TTS/email adapters, storage, queue execution, observability and rate limiting.

Use server components for initial authorized reads; client components only for forms, playback, uploads, editors and interactive state. RLS is a second boundary, not a replacement for application authorization. Service-role credentials are server-only and narrowly confined. Middleware may provide coarse routing but is never the only authorization mechanism.

### High-level system

```mermaid
flowchart LR
  B[Browser] --> N[Next.js frontend on Vercel]
  B --> W[Cloudflare Worker API in worker/]
  N --> AU[Supabase Auth]
  W --> AU
  W --> APP[Application use cases / domain]
  APP --> DB[(Supabase PostgreSQL + RLS)]
  APP --> ST[Private Supabase Storage]
  APP --> Q[Supabase Queue / outbox]
  APP --> AI[AI provider adapters]
  APP --> EXT[RSS, news, web search, academic, TTS, email]
  CRON[Supabase Cron / scheduler] --> Q
  Q --> JOB[Bounded job executor]
  JOB --> DB
  JOB --> ST
  JOB --> AI
  JOB --> EXT
  N --> OBS[Logs, traces, error/performance monitoring]
  W --> OBS
  JOB --> OBS
```

### Frontend/backend request path

```mermaid
flowchart TB
  UI[App Router UI] --> API[API client; Worker authentication TBD]
  API --> WORKER[Cloudflare Worker route]
  UI --> ACTION[Next.js Server Action for UI-coupled flows]
  WORKER --> GATE[Session, Zod, rate limit, authorization]
  ACTION --> GATE
  GATE --> UC[Application use case]
  UC --> DOM[Domain policy / ports]
  DOM --> REPO[Repository / query]
  DOM --> AD[Provider adapter]
  REPO --> PG[(Postgres with RLS)]
  AD --> VENDOR[External vendor]
```

### Authentication/authorization flow

The browser-to-Worker path below is an architectural target, not a verified integration. Its session transport and verification contract remain undecided.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Next.js on Vercel
  participant W as Cloudflare Worker
  participant S as Supabase Auth
  participant U as Use case
  participant D as Postgres RLS
  B->>A: Page request with secure session cookie
  A->>S: Validate/refresh session server-side
  S-->>A: User subject or unauthenticated
  B->>W: API request; session transport TBD
  W->>W: Validate request, origin/CSRF where applicable, rate limit
  Note over W,S: Authentication verification contract TBD
  W->>U: User ID + validated command
  U->>U: Check ownership or workspace role
  U->>D: User-scoped data access
  D-->>U: Rows permitted by RLS
  U-->>W: Domain result
  W-->>B: Stable response, no internal error details
```

### Deployment flow

```mermaid
flowchart LR
  DEV[Developer] --> PR[GitHub PR]
  PR --> CI[Typecheck, lint, tests, build, audit]
  CI --> PRE[Vercel Preview + non-production Supabase]
  CI --> WP[Cloudflare Worker preview via Wrangler]
  PR --> MAIN[Protected main]
  MAIN --> PROD[Vercel Production]
  MAIN --> WPROD[Cloudflare Worker production via Wrangler]
  PROD --> PS[Production Supabase: Auth, DB, Storage, jobs]
  CI --> MIG[Reviewed migrations]
  MIG --> PRE
  MIG --> PROD
  PROD --> MON[Monitoring and alerts]
```

## 4. Frontend architecture

This section separates implemented App Router paths from future targets. A route's presence is not evidence that its backend operation is live; consult [frontend implementation status](docs/FRONTEND_ARCHITECTURE.md). Route groups organize layouts and do not appear in URLs. This is the canonical route inventory; other frontend documents link here instead of maintaining competing lists.

### Implemented page routes

| App Router location | URL | Scope |
|---|---|---|
| `src/app/(public)/page.tsx` | `/` | Public landing page |
| `src/app/(public)/[section]/page.tsx` | `/features`, `/pricing`, `/about`, `/contact`, `/privacy`, `/terms` | Validated public information sections |
| `src/app/(auth)/login/page.tsx` | `/login` | Sign-in form |
| `src/app/(auth)/register/page.tsx` | `/register` | Registration status; public registration is closed |
| `src/app/(auth)/verify-email/page.tsx` | `/verify-email` | Verification help |
| `src/app/(auth)/forgot-password/page.tsx` | `/forgot-password` | Recovery request |
| `src/app/(auth)/reset-password/page.tsx` | `/reset-password` | Password reset |
| `src/app/(auth)/auth/callback/route.ts` | `/auth/callback` | Auth callback handler, not a page |
| `src/app/(product)/app/page.tsx` | `/app` | Protected overview |
| `src/app/(product)/app/alerts/page.tsx` | `/app/alerts` | Alerts status page |
| `src/app/(product)/app/articles/[articleId]/page.tsx` | `/app/articles/[articleId]` | Article detail |
| `src/app/(product)/app/assistant/page.tsx` | `/app/assistant` | Assistant status/workspace |
| `src/app/(product)/app/developer/page.tsx` | `/app/developer` | Developer status |
| `src/app/(product)/app/developer/api-keys/page.tsx` | `/app/developer/api-keys` | API-key status |
| `src/app/(product)/app/developer/docs/page.tsx` | `/app/developer/docs` | Developer documentation status |
| `src/app/(product)/app/developer/usage/page.tsx` | `/app/developer/usage` | Usage status |
| `src/app/(product)/app/developer/webhooks/page.tsx` | `/app/developer/webhooks` | Webhook status |
| `src/app/(product)/app/digest/page.tsx` | `/app/digest` | Digest |
| `src/app/(product)/app/discover/page.tsx` | `/app/discover` | Discovery |
| `src/app/(product)/app/documents/page.tsx` | `/app/documents` | Documents |
| `src/app/(product)/app/documents/[documentId]/page.tsx` | `/app/documents/[documentId]` | Document detail |
| `src/app/(product)/app/library/page.tsx` | `/app/library` | Library |
| `src/app/(product)/app/library/collections/[collectionId]/page.tsx` | `/app/library/collections/[collectionId]` | Collection detail |
| `src/app/(product)/app/listen/page.tsx` | `/app/listen` | Listen status/player |
| `src/app/(product)/app/notes/page.tsx` | `/app/notes` | Notes status |
| `src/app/(product)/app/research/page.tsx` | `/app/research?taskId=...` | Research; selected task is query state, not a separate route |
| `src/app/(product)/app/settings/page.tsx` | `/app/settings` | Account settings; tabs use query state |
| `src/app/(product)/app/sources/page.tsx` | `/app/sources` | Sources |
| `src/app/(product)/app/topics/[topicId]/page.tsx` | `/app/topics/[topicId]` | Topic detail |
| `src/app/(product)/app/translate/page.tsx` | `/app/translate` | Translation status/workspace |
| `src/app/(product)/app/verify/page.tsx` | `/app/verify` | Verification status/workspace |
| `src/app/(product)/app/workspace/page.tsx` | `/app/workspace` | Workspace |
| `src/app/(product)/app/workspace/projects/[projectId]/page.tsx` | `/app/workspace/projects/[projectId]` | Project detail |

### Planned or unadopted route targets

These URLs are not current routes and must not be linked as implemented destinations. `/security` remains a possible informational route only after approved content exists; `/app/usage` is not the implemented developer status page at `/app/developer/usage`. A path-based `/app/research/[taskId]` is not adopted: selected tasks remain at `/app/research?taskId=...`. Registration uses `/register`, not `/signup`.

Versioned request handlers live outside route groups under `src/app/api/v1/`; only the workspace/project handlers are implemented. The product shell uses a persistent sidebar on wide screens and compact navigation on small screens. Do not show workspace switching until multiple workspaces are supported.

### Illustrative source structure (not a route inventory)

This structural example is separate from the implemented URL inventory above. The parenthesized route groups show the current `(public)`, `(auth)`, and `(product)` organization; `<feature>` and `<resourceId>` are future implementation patterns, not current routes.

```text
src/
  app/
    (public)/
      layout.tsx
      page.tsx
      [section]/page.tsx            # implemented validated public sections
    (auth)/
      layout.tsx
      login/page.tsx
      register/page.tsx
      forgot-password/page.tsx
      reset-password/page.tsx
      auth/callback/route.ts
    (product)/
      app/layout.tsx
      app/loading.tsx
      app/error.tsx
      app/page.tsx
      app/<feature>/page.tsx
      app/<feature>/[resourceId]/page.tsx
    api/v1/<resource>/route.ts      # only when an HTTP endpoint is needed
    layout.tsx
    error.tsx
    global-error.tsx
    not-found.tsx
  components/
    ui/                             # accessible, domain-neutral primitives
    shell/                          # product navigation, header, responsive drawer
    shared/                         # cross-feature status, citations, empty states
  features/
    <feature>/                      # components, schemas, types; add files as needed
  application/                      # feature use cases, authorized queries, DTOs
  domain/                           # pure business rules only where they exist
  infrastructure/
    db/
      supabase/                     # typed server/browser clients and composition
      queries/                      # focused data access
      repositories/                 # only where an adapter boundary is useful
    providers/                      # selected server-only external adapters
    storage/                        # private object lifecycle and signed access
    jobs/                           # bounded async processing when introduced
    search/                         # PostgreSQL FTS adapter
    observability/
    rate-limit/
  lib/
    env.ts                          # validated public/server environment split
    errors.ts                       # safe error mapping
    utils.ts                        # small, genuinely shared helpers only
  app/globals.css
tests/
  unit/
  integration/
  e2e/
supabase/
  config.toml
  migrations/
  seed.sql                          # deterministic local/test fixtures only
  tests/                            # database/RLS tests
public/                             # non-private static assets
package.json
<package-manager-lockfile>
next.config.ts
tsconfig.json
vitest.config.ts
playwright.config.ts
```

Keep feature modules shallow. Route `page.tsx` files compose screens and load initial data; feature folders own feature UI and schemas; shared components contain no feature business logic. Avoid creating empty modules or generic service/repository layers without a real use case. Direction is `app/features → application → domain`; `infrastructure` implements server-side ports. Components never import SQL clients, service-role credentials, or vendor SDKs.

### Server/client and integration boundaries

- Default to Server Components. They call server-only application queries for authorized initial reads; do not make an HTTP request from a Server Component to this same application's route handler.
- Use Client Components only for browser interaction: forms with client validation, editors, audio controls, upload progress, keyboard interaction, optimistic updates, and async task polling. Keep client boundaries close to the interactive component.
- Route handlers are HTTP adapters: parse/validate with Zod, derive the session actor, authorize, call the same application use case as other entry points, and return a stable DTO/error contract. Use them for polling, browser-driven async workflows, upload hand-offs, or a genuine external HTTP contract.
- Use Server Actions for small UI-coupled mutations. They call the same validated use case as route handlers when applicable; they are not a bypass for authentication, authorization, validation, or rate limits.
- Never have a client component call Supabase tables directly for private application data. Keep database access, provider SDKs, and privileged operations in server-only modules. A browser Supabase client is permitted only for a concrete need such as a supported auth interaction, scoped direct upload, or realtime subscription, with publishable credentials and RLS/policy enforcement.
- Keep the Supabase service-role key and all provider secrets server-only. Validate environment variables at the server boundary; only explicitly safe values may use `NEXT_PUBLIC_`.
- Cookie/session refresh may use the Next.js middleware/proxy mechanism supported by the pinned Next.js version. It is a refresh/routing aid, never the sole authorization boundary. Layouts may redirect unauthenticated users for UX; every route handler, Server Action, query, and mutation independently verifies identity and resource/workspace access.
- Long-running work is submitted as a bounded async task and returns a task ID. The client reads authorized status through the versioned handler; it must not hold a page request open for research, document processing, or audio generation.

### State architecture

- **Server state:** Server Components and application queries are the default for initial data. Mutations revalidate only affected paths/tags. Add TanStack Query when a client-owned workflow demonstrably needs cache coordination, optimistic updates, or polling; do not duplicate ordinary server-rendered data into a client cache.
- **URL state:** Put shareable/searchable filters, sort order, and pagination in validated search parameters.
- **Local UI state:** Use component state/reducers for ephemeral open/closed, selection, draft, and playback controls. Keep form state in the form component.
- **Global UI state:** Prefer layout-owned state or narrowly scoped React context for shell concerns such as navigation drawer/theme. Do not add Zustand initially; introduce a global store only if durable client-only state must be coordinated across unrelated trees and simpler ownership is insufficient.
- **Forms:** Use native/server forms for simple submissions. Use React Hook Form with Zod for interactive or multi-field validation. Always validate and authorize again on the server.

### Loading, errors, and accessibility

Use route-segment `loading.tsx` and targeted Suspense boundaries for layout-stable skeletons. Use route `error.tsx` boundaries with retry/reset and a root `global-error.tsx`; use `not-found.tsx` for missing or intentionally hidden resources. Forms show field errors beside fields and safe submission errors in context. Async screens distinguish queued, running, partial, completed, cancelled, and failed states with accessible status announcements and a safe retry/cancel action where supported. Toasts are supplemental, never the only feedback. Preserve empty states and recovery actions without presenting mock data as live results.

Target WCAG 2.2 AA: semantic landmarks and heading order, keyboard operation, visible focus, labeled controls/errors, contrast, reduced motion, accessible dialogs/menus, and transcripts/captions where media requires them. Test responsive navigation, tables/readers, upload, and audio controls at mobile, tablet, and desktop widths. Shared CSS-variable tokens cover semantic colors/status/focus, typography, spacing, radius, and elevation; dark mode is enabled only with verified contrast.

### Testing structure

- Colocate focused component tests as `*.test.tsx`; use Vitest, React Testing Library, and `user-event` for behavior and accessibility semantics.
- `tests/unit/` covers pure domain rules, schemas, formatters, and error mapping without network calls.
- `tests/integration/` covers application use cases, route handlers, Supabase queries, and RLS with isolated/synthetic data and provider mocks.
- `tests/e2e/` uses Playwright for auth, protected routes, responsive shell, primary user journeys, and error/loading flows against an isolated environment.
- Keep database policy tests under `supabase/tests/`. Add automated axe checks where practical; they supplement, not replace, keyboard and assistive-technology review.
- CI gates typecheck, lint, unit/component tests, migration/RLS integration tests, production build, and selected E2E tests. No check is considered available until its tooling is installed and configured.

### Dependency recommendations

- Core: Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui primitives, and Lucide icons.
- Backend boundary: `@supabase/ssr` and `@supabase/supabase-js`; keep admin/service-role use server-only.
- Validation/forms: Zod everywhere at trust boundaries; React Hook Form and `@hookform/resolvers` for interactive forms.
- State/data: no global state package initially. TanStack Query is conditional on real client caching/polling needs. Do not add Zustand initially.
- Tests: Vitest, React Testing Library, `@testing-library/user-event`, and Playwright. Add an axe integration only if maintained within the test setup.
- Add no AI, analytics, theme, or UI framework dependency until its corresponding feature and privacy/configuration requirements are selected. Pin versions and commit one package-manager lockfile when implementation begins.

## 5. Cross-cutting information rules

- Distinguish publication date (nullable), retrieval/ingestion date, user-created time and processing time. Never relabel ingestion time as publication time.
- Normalize URLs without destroying meaningful paths; retain canonical URL plus original. Exact duplicates and story clusters are separate concepts; do not merge solely by similar titles.
- Store text only under explicit rights/retention rules. Prefer metadata, licensed excerpts, user-uploaded content and derived summaries with provenance. Link to the publisher.
- Every citation resolves to a concrete source, article version, report source, document page/chunk, or user-provided item. No fabricated URLs/citations.
- Evidence status is `supported`, `contradicted`, `mixed`, `insufficient_evidence`, or `unverified`; disclose age, bias and gaps. Model confidence is not fact.
- Filter by owner/workspace in the query/RLS layer before ranking. Never search a broad private corpus and filter afterward.
- Deletion propagates to objects, extracted pages/chunks, embeddings if later introduced, derivatives, search references, queued work and caches. Retention/legal hold rules must be explicit.

## 6. Related architecture documents

- `docs/architecture/README.md`: document index, system invariants and diagram navigation.
- `docs/DATA_MODEL.md`: normalized schema, relationships, constraints, RLS, indexes, migration and retention.
- `docs/MODULES_AND_API.md`: module contracts, ownership, failure paths and route specification.
- `docs/AI_AND_PROCESSING.md`: provider abstraction, ingestion, research, documents, search and jobs.
- `docs/SECURITY_AND_OPERATIONS.md`: threat model, auth, cost controls, deployment, observability, testing and roadmap.

## 7. Architecture decision records

| ADR | Decision | Alternatives / rationale | Reconsider when |
|---|---|---|---|
| 001 | Next.js frontend with a Cloudflare Worker API in one repository | Separate frontend/API deployables match the current hosting boundaries; avoid additional services until independent scaling or ownership needs are evidenced. | Independent deploy/scaling, isolation or ownership requirements emerge. |
| 002 | Supabase Auth/Postgres/Storage | Integrated managed relational foundation with RLS; avoids multiple data stores. | Workload, compliance or service limits cannot be met. |
| 003 | PostgreSQL FTS first | Lowest operational cost and sufficient initial lexical search. | Measured relevance/scale/semantic requirements exceed FTS. |
| 004 | Async jobs; Supabase Queue/Cron initially | Long jobs cannot depend on web request lifetime; keep initial operations simple. | Platform limits fail measured SLAs or concurrency. |
| 005 | AI provider/task abstraction | Prevent vendor lock-in and feature logic coupling; capability checks required. | Revisit only to simplify after actual provider usage, not to bypass adapter boundaries. |
| 006 | Personal ownership first | Reduces access-control/product complexity while preserving workspace seam. | Team collaboration/customer demand and permission model are specified. |
| 007 | No embeddings/vector DB initially | FTS and metadata filters avoid premature cost and retrieval risks. | Evaluation shows material user value from semantic/hybrid recall. |
| 008 | No arbitrary crawling | Respect SSRF, terms, copyright and reliability constraints; start authorized sources. | Legal permission and robust crawl governance are established. |

## 8. Risks and architecture review

Key risks: rights to ingest/store text; SSRF via URL submission; prompt injection from source/document text; incorrect citations; provider retention/cost; queue limits; duplicate story errors; private retrieval leakage; file bombs/unsupported formats; deletion across derivatives; notification abuse; inaccurate publication dates. Mitigations and acceptance gates are specified in companion documents.

Before launch, validate provider contracts/capabilities, licensing, SSRF controls, RLS tests, queue recovery, deletion/export, accessibility, cost ceilings, source traceability, backups/restores, and incident response. No feature is production-ready merely because it is described here.
