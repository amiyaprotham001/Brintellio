# Brintellio — System Architecture Blueprint

> **Historical deployment proposal, superseded (2026-12-23):** Vercel hosting and its deployment diagrams below are not current. The selected topology is Cloudflare Workers + OpenNext for the full-stack Next.js app and Azure Linux VM Hono API. See `docs/production/07-deployment-authority-and-release-contract.md`. Product/domain guidance remains subject to the current release gates.

**Status:** Platform architecture proposed; partial frontend implementation is present  
**Product:** Brintellio — *Think Smart. Know More.*  
**Architecture style:** Next.js modular monolith; PostgreSQL-centered; asynchronous workflows for long-running work  
**Audience:** Product, engineering, security, operations, and future implementation agents

> This is a design, not evidence of a production-ready system. The repository includes a Next.js frontend with public pages, authentication, account settings, a protected product shell, and personal workspace/project management; many product workflows still lack live backend/provider integrations. See [`docs/FRONTEND_ARCHITECTURE.md`](../FRONTEND_ARCHITECTURE.md) for current implementation status. Provider capabilities, legal rights, workload limits, and platform constraints must be validated before launch.

## 1. Executive architecture

Brintellio is a personal information intelligence platform that helps users discover, understand, research, verify, listen to, translate, monitor, and retain information. Its defining capability is a reusable, source-preserving information and evidence layer—not a chatbot wrapped around unrelated features.

The initial system is one TypeScript Next.js App Router application and one repository. The application owns web UI, authenticated route handlers, server actions, domain workflows, adapters, scheduled-job entry points, and database access. It is a **modular monolith**, not a monolithic code file: dependencies point from presentation/application interfaces into domain services and infrastructure adapters. Long-running work is queued and executed asynchronously using Supabase Queues/Cron where the chosen Supabase plan and execution limits permit. The web request creates a task, returns its ID, and the UI polls or subscribes for status; it does not hold a request open while a research or document workflow runs.

**Initial baseline**

- Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide.
- Supabase Auth, PostgreSQL, private Storage, RLS; service-role access only in restricted server-side infrastructure.
- Zod at every trust boundary; React Hook Form for client forms.
- Vercel AI SDK behind Brintellio-owned task/provider interfaces. Provider adapters are replaceable; no feature depends directly on a vendor SDK.
- PostgreSQL full-text search (FTS) initially; no vector extension until retrieval requirements prove FTS insufficient.
- Vercel/GitHub deployment, Vitest, React Testing Library, Playwright. Sentry/PostHog are optional and require privacy review.
- No separate backend, Redis, Kubernetes, GraphQL, search cluster, or vector service initially.

**Primary design rule:** canonical source and private user content are distinct. Source-backed outputs preserve source identity, original URL, publication time, retrieval time, and evidence references. A model response is never itself evidence. Verification expresses evidence status and uncertainty; it does not promise truth.

## 2. Scope, assumptions, and unresolved decisions

### Assumptions

1. Initial customer model is an individual account with a personal workspace. Workspace membership tables are included as an extension seam; multi-tenant organizations and collaboration are not assumed at launch.
2. Supabase Auth is the identity provider. All private records are user-owned or workspace-owned and protected by RLS, with server-side checks in addition to RLS.
3. Source ingestion initially uses licensed/authorized RSS and APIs plus user-submitted URLs. No crawling of arbitrary sites is assumed to be legally or technically permitted.
4. Uploaded document processing and research can exceed web request limits, so tasks are asynchronous. The Supabase queue/cron execution mechanism must be tested against actual deployment limits before choosing the final executor.
5. The app stores metadata, extracted text when rights and retention policy permit, summaries, and user-authored content. It does not mirror or republish full copyrighted articles by default.
6. Billing is not defined by the prompt. Subscription tables and entitlements are readiness only until pricing, payment provider, tax, and consumer requirements are decided.
7. Semantic embeddings, pgvector, and user-provided AI credentials are future capabilities, not launch requirements.

### Decisions requiring validation

- Supabase Queue/Database Webhooks/Cron versus a Vercel-compatible scheduled dispatcher and bounded job runner. Measure runtime, retry, concurrency, queue visibility, and plan limits. If inadequate, introduce a dedicated worker only for the workload that needs it.
- Article text retention, document retention, extraction vendors, news/API licensing, and user rights. Establish a content policy and deletion workflow before ingesting third-party content at scale.
- Which initial AI, web search, academic metadata, email, and TTS providers are selected. Verify model/tool capabilities, data retention, geographic processing, rate limits, pricing, and contractual terms; this blueprint does not assert they all exist uniformly.
- Whether Supabase Auth supports the required account deletion and export experience within desired SLAs; add orchestration around provider APIs as needed.
- Which events can be sent to product analytics without collecting sensitive content. Default is no prompts, document text, or private search queries in analytics.

## 3. System boundaries and layers

### In scope

- Public marketing and legal pages; authenticated personal information workspace.
- Identity, preferences, resource discovery, source-backed AI workflows, private library, document processing, alerts, usage measurement, and operational administration boundaries.
- External adapters, queue/job lifecycle, safety controls, observability, migrations, testing, and deployment.

### Explicit non-goals for the first release

- Separate frontend and API services; microservices; user-facing public developer API; organization billing; guaranteed factual truth; unrestricted crawler; real-time collaborative editing; bespoke search/vector infrastructure; provider-specific feature exposure in the UI.

### Layer ownership and dependency direction

1. **Presentation (`app`, `components`, `features/*/ui`)**: render server/client components, collect input, present status. No direct SQL, provider SDK use, secrets, or authorization decisions based solely on UI state.
2. **Application (`app/api`, server actions, `application/*`)**: authenticate, parse Zod contracts, authorize, call use cases, shape stable API results. Thin orchestration only.
3. **Domain (`domain/*`)**: entities/value rules, use cases, workflow policies, scoring/evidence state, interfaces/ports. No Next.js or vendor SDK dependency.
4. **Data access (`infrastructure/db`, `repositories`)**: typed queries, transaction boundaries, RLS-aware access, migrations. Repositories are used where they provide meaningful isolation; do not wrap every trivial query in ceremony.
5. **Integration (`infrastructure/providers`, `jobs`, `storage`, `search`)**: Supabase, AI/search/news/academic/TTS/email adapters and queue execution. Normalize provider errors and capabilities at this boundary.

Request path: UI → route/action → authentication + authorization → use case → repository/provider port → adapter → response. Async path: use case persists task + outbox/queue message atomically where possible → dispatcher/worker claims job → executes idempotent steps → persists progress/result → UI refreshes status.

## 4. System diagrams

### 4.1 High-level system architecture

```mermaid
flowchart LR
  U[Browser] --> V[Vercel Next.js App]
  V --> AUTH[Supabase Auth]
  V --> APP[Application and Domain Modules]
  APP --> DB[(Supabase PostgreSQL + RLS)]
  APP --> ST[(Private Supabase Storage)]
  APP --> AI[AI Provider Adapters]
  APP --> EXT[Search, RSS, News, Academic, TTS, Email]
  APP --> Q[Supabase Queues / Job Outbox]
  CRON[Supabase Cron / Scheduled Dispatcher] --> Q
  Q --> RUN[Bounded Job Executor]
  RUN --> DB
  RUN --> ST
  RUN --> AI
  RUN --> EXT
  V --> OBS[Logs / Error and Performance Monitoring]
  RUN --> OBS
```

### 4.2 Frontend/backend architecture

```mermaid
flowchart TB
  subgraph NextApp[Single Next.js application]
    PUB[Public routes] --> UI[Server-rendered route layouts]
    UI --> CLIENT[Client islands: forms, playback, live progress]
    UI --> ACTIONS[Server Actions]
    CLIENT --> API[Versioned Route Handlers]
    ACTIONS --> USE[Application use cases]
    API --> AUTHZ[Auth, validation, rate limits, authorization]
    AUTHZ --> USE
    USE --> DOMAIN[Domain modules and ports]
    DOMAIN --> REPOS[Repositories]
    DOMAIN --> ADAPTERS[Integration adapters]
    REPOS --> SUPA[Supabase server client]
    ADAPTERS --> EXT[External providers]
  end
  SUPA --> PG[(PostgreSQL / RLS)]
```

### 4.3 Authentication and authorization flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js route/action
  participant S as Supabase Auth
  participant D as Domain use case
  participant P as Postgres RLS
  B->>N: Request with secure session cookie
  N->>S: Validate/refresh session using server client
  S-->>N: Authenticated subject or unauthenticated
  N->>N: Zod parse, CSRF/origin checks where relevant, rate limit
  N->>D: User ID + validated command
  D->>D: Check resource ownership/workspace role
  D->>P: Query with user-scoped client (RLS is second boundary)
  P-->>D: Authorized rows only
  D-->>N: Domain result
  N-->>B: Stable response, no internal details
```

### 4.4 Deployment architecture

```mermaid
flowchart LR
  DEV[Developer] --> GH[GitHub PR]
  GH --> CI[Typecheck, lint, tests, build, dependency audit]
  CI --> PRE[Vercel Preview + isolated non-prod Supabase]
  GH --> MAIN[Protected main branch]
  MAIN --> PROD[Vercel Production]
  PROD --> PS[Production Supabase: Auth, Postgres, Storage, Queue, Cron]
  CI --> MIG[Reviewed migration artifact]
  MIG --> PRE
  MIG --> PROD
  PROD --> MON[Monitoring and alerting]
```

## 5. Frontend architecture

The canonical frontend route groups, folder structure, state ownership, server/client boundaries, auth checks, integration strategy, error/loading behavior, and test layout are maintained in [`ARCHITECTURE.md`, section 4](../../ARCHITECTURE.md#4-frontend-architecture). That section is authoritative; do not maintain a second route or component tree here.

The frontend follows these invariants:

- Route groups separate marketing, authentication, and `/app` product layouts without adding URL segments. Add route files only as workflows are implemented.
- Server Components load initial authorized data through server-only application queries. Client Components are small interactive islands; they never receive privileged clients or secrets.
- Every route handler, Server Action, query, and mutation authenticates and authorizes independently. Layout redirects and middleware/proxy session refresh are not security boundaries.
- Server Actions and versioned route handlers delegate to shared validated use cases. Use direct server calls for Server Component reads rather than self-fetching internal HTTP routes.
- Server-rendered data is the default. URL parameters own shareable filters; component state owns ephemeral UI. TanStack Query is conditional; Zustand is not part of the initial stack.
- Async work uses explicit progress/failure states. Route loading/error boundaries and accessible in-context feedback are required; toasts are supplemental.
- Design tokens, responsive navigation, keyboard access, focus visibility, contrast, reduced motion, and WCAG 2.2 AA verification are shared foundation requirements.

The route and feature map describes the target architecture, not a checklist of completed workflows. Several frontend pages and account/workspace flows are implemented, while many feature services and Supabase/provider integrations remain unavailable. This architecture does not authorize mock production data or claim that planned integrations are active; consult [`docs/FRONTEND_ARCHITECTURE.md`](../FRONTEND_ARCHITECTURE.md) for implementation status.

## 6. Cross-cutting product rules

- **Canonical source record:** preserve source ID, normalized/canonical URL, publisher, title, source publication time (nullable and never fabricated), retrieval time, language, rights/retention policy, and provenance. Keep ingestion time distinct from publication time.
- **Content confidence:** distinguish retrieved verbatim text, extracted text, model-generated interpretation, and user input in data contracts and UI. Every citation is a reference to an existing retrieved source, article version, document page/chunk, or research-source record.
- **No truth guarantee:** verification outcomes are `supported`, `contradicted`, `mixed`, `insufficient_evidence`, or `unverified`, with evidence and limitations. Never convert a model confidence score into a fact.
- **Privacy boundary:** personal workspace is private by default. Personal knowledge retrieval filters by current user and authorized workspace before ranking. Cross-user filtering must happen in the query/RLS layer, not after retrieval.
- **Retention:** define retention by class (source metadata, licensed text, user uploads, derived content, logs, usage, deleted accounts). Deletion propagates to storage, extraction/chunks, search indexes, derived caches, and
