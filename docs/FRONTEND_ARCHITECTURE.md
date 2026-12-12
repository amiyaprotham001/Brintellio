# Brintellio Frontend Architecture

## Status and scope

This document defines the frontend target for the existing Next.js modular monolith. It complements the canonical route map and integration rules in [ARCHITECTURE.md, section 4](../ARCHITECTURE.md#4-frontend-architecture); planned routes and features are not evidence of implementation. No separate frontend, service, or framework is required.

The app includes Supabase SSR email/password authentication routes for sign-in, registration, email verification, password recovery, and password update, plus authenticated profile/password settings. They require `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and server-only `APP_BASE_URL`; no project credentials are committed. The protected `/app` layout verifies the Supabase user session for navigation access. Personal workspace and project CRUD are implemented through owner-scoped API routes and require the included database migration to be applied; every data operation still performs its own authorization. Broader research, discovery, document, listening, verification, and AI workflows do not yet have their live services. Existing dashboard examples are development fixtures, not live content. The global application header calls the documented `GET /api/v1/search` contract; its handler is not implemented, so the UI reports service errors and does not use dashboard fixtures as results. The Overview uses fictional fixture data only in non-production builds with a persistent warning; production shows section-level empty states until the authorized dashboard read is implemented.

## Routes and layouts

Route groups organize layouts without changing URLs. Create routes only when their workflows are implemented.

```text
src/app/
  layout.tsx                    # existing root providers, metadata, globals
  (marketing)/                  # public landing and approved informational pages
  (auth)/                       # public sign-in, sign-up, recovery, auth callback
  (product)/app/                # protected product layout and feature routes
    layout.tsx                  # existing shell with session verification
    page.tsx                    # existing /app overview
    loading.tsx, error.tsx      # existing segment boundaries
  api/v1/                       # planned handlers only for actual HTTP contracts
```

The root layout owns shared theme, tooltip, and toast providers. Marketing and auth layouts should share public branding without the product shell. The product layout should validate the session for navigation UX and reuse the existing responsive shell and page header. A layout redirect is not authorization: every protected read and mutation must independently verify access. Add root error and not-found boundaries when those flows are implemented.

## Feature and component boundaries

- `src/app` composes routes and layouts; it should not own complex business rules.
- `src/features/<feature>` owns feature-specific UI, types, and validation schemas. Keep modules shallow and create them only for real workflows.
- Reuse `src/components/ui` for domain-neutral primitives and status states, `src/components/shell` for navigation and page structure, and `src/components/providers` for shared providers. Keep current CSS tokens in `src/app/globals.css` and Tailwind configuration.
- Reuse the audio context and player when a real audio source is available; do not expose placeholder controls as functional features. Shared components must not depend on feature business logic.
- Server-only application queries and use cases own orchestration; domain rules and infrastructure adapters are added where a concrete workflow needs them. UI components do not access private tables, provider SDKs, or privileged credentials.

## Global application utilities

The protected shell shares the breadcrumb, search command, profile menu, theme selector, notification entry, and contextual action-menu pattern across product routes. Profile identity comes from the verified Supabase session; sign-out revokes that session, and authenticated profile display-name/password updates are implemented. Appearance persists in the current browser only; it is not an account-synced preference. Language/region, account-wide notifications, privacy controls, MFA/session management, connected AI providers, usage/subscription, export, and account deletion remain unavailable until their backing services exist. The root `Toaster` and `notifySuccess`/`notifyError` helpers are the shared transient feedback channel, while errors and unavailable services remain visible inline. Use the shared Radix-based `Dialog` for modal interactions and `DropdownMenu` for keyboard-operable actions. `Ctrl+K` / `Cmd+K` opens global search; Escape closes its dialog. The notification API contract exists in `MODULES_AND_API.md`, but no notification handlers or data are live yet.

## Rendering, data, and state

Use Server Components for routes, layouts, and initial authorized reads. Call server-only application queries directly rather than fetching the application's own HTTP handlers. Keep Client Components close to browser interactions such as forms, menus, playback, and task progress; pass only serializable, non-sensitive data across the boundary.

Server data remains authoritative; scope private caching to the authenticated user or avoid shared caching, and revalidate affected paths or tags after mutations. Put shareable filters, sorting, and pagination in validated URL parameters. Use local React state for transient interactions and the existing narrowly scoped context for playback; `next-themes` owns theme preferences. Add TanStack Query only for a demonstrated client caching, polling, or optimistic-update need. Do not add Zustand by default or duplicate server data into a global store.

## Authentication and API boundaries

Supabase Auth is integrated with server and browser clients using `@supabase/ssr` and `@supabase/supabase-js`. It uses cookie-based sessions, server-side identity verification, and the Next.js session-refresh mechanism appropriate to the installed version. Public auth routes handle sign-in, registration, recovery, and callback; the protected layout redirects unauthenticated users safely. Validate any return destination to avoid open redirects.

Route handlers and Server Actions independently authenticate, validate input, authorize ownership or workspace access, and call shared application use cases. RLS is an additional database boundary, not a replacement for server authorization. Browser Supabase access is limited to a concrete supported need such as auth or a scoped upload; private application data stays behind authorized server operations. Service-role keys and provider secrets remain server-only; expose only deliberately public configuration.

Use Server Actions for small UI-coupled mutations and versioned route handlers only for genuine browser-driven or external HTTP contracts. Validate trust-boundary inputs with Zod; use React Hook Form for interactive multi-field forms when needed. Return stable, safe error responses, not raw provider errors. Long-running workflows submit a task and display authorized progress; endpoints, providers, and contracts must exist before the UI claims the capability.

## Feedback and quality

Each real workflow needs accessible loading, empty, error, and success states, responsive layouts, keyboard operation, and visible focus. Use route `loading.tsx`, targeted Suspense, segment `error.tsx` with recovery, and appropriate not-found handling. Form errors belong beside fields; toasts supplement rather than replace persistent feedback. Async workflows distinguish queued, running, completed, and failed states, with retry or cancellation only when supported. Never present fixtures as real user or production data.

Use Vitest and React Testing Library for component and unit coverage, and Playwright for auth, protected navigation, responsive shell, and core journeys when those workflows are built. Test authorization and RLS separately with isolated data. Lint, typecheck, and test scripts are available; Playwright requires its browser executable to be installed separately.

## Delivery scope

**MVP candidates:** public entry and approved legal information; account registration, sign-in, recovery and sign-out; a protected personal workspace; source-backed discovery and research; a private saved-resource library. The exact MVP workflows and source/provider contracts require product and backend validation. Render only capabilities that exist and have real integrations.

**Future candidates:** document processing, listening and audio generation, evidence verification, alerts and monitoring, translation, assistant, usage and billing, collaboration, and semantic search. Their presence in the wider route blueprint is not a commitment to ship them in the MVP.
