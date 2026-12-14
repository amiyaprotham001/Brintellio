# Brintellio Design System

The Evidence Desk is an editorial research workspace: warm paper, ink, mineral teal, restrained surfaces, readable content and visible source provenance. It is a shared foundation, not a new product route or proof of feature readiness. The canonical definitions are `src/app/globals.css` and `tailwind.config.ts`; this document describes those definitions rather than introducing a second token source. Follow `FRONTEND_UX_SPEC.md` for user flows and honest unavailable states.

## Color And Theme

CSS color values are HSL channels and Tailwind exposes semantic names. Light mode uses paper `48 25% 97%`, ink `177 18% 13%` and teal `173 64% 26%`; dark mode uses paper `180 13% 8%`, ink `48 20% 94%` and teal `168 43% 68%`. The `--palette-*` values are implementation aliases; use semantic roles in components rather than hard-coded palette values.

| Role | CSS / Tailwind usage | Purpose |
|---|---|---|
| Canvas | `--background`, `--foreground` / `bg-background`, `text-foreground` | Main paper and ink. |
| Content surface | `--card`, `--card-foreground` / `bg-card`, `text-card-foreground` | Focused content or meaningful groups. |
| Inset | `--surface-inset` / `bg-surface-inset` | Supporting content or control groups; not a decorative nested card. |
| Floating | `--popover`, `--popover-foreground`, `--overlay` | Menus, tooltips, dialogs and drawers. |
| Brand / primary | `--brand`, `--primary` and their foreground, hover, active and soft roles | Primary action and selected navigation. `primary` aliases brand. |
| Secondary / muted / accent | `--secondary`, `--muted`, `--accent` and foreground/state roles | Secondary actions, supporting text and restrained emphasis. |
| Status | `--success`, `--warning`, `--destructive`, `--info`, their foreground and soft roles | Actual outcomes and information, never decorative categories. Pair color with a text label. |
| Borders and focus | `--border`, `--border-subtle`, `--border-strong`, `--input`, `--ring`, `--focus-offset` | Neutral separators, control boundaries and visible keyboard focus. |
| Disabled / document | `--disabled`, `--disabled-foreground`, `--document-page` | Disabled control appearance and document page background. Disabled controls need an adjacent explanation. |

`ThemeProvider` uses `next-themes`, class-based light/dark themes and the system preference by default; the selection is browser-local, not account-synced. Dark mode preserves roles and hierarchy rather than adding a separate design language. Token contrast tests and automated axe checks help catch regressions, but do not by themselves establish WCAG compliance. Check actual text, alpha overlays, states and real content in both themes.

## Typography

The project uses local/system stacks: `--font-editorial` for editorial titles, article text and selected headings; `--font-sans` for UI, labels, forms, metadata and most body text. There is no network font loading. The Bengali language rule preserves a suitable fallback stack, line height and normal letter spacing. Font availability depends on the device.

| Utility | Role | Size / leading |
|---|---|---|
| `type-display` | Public display heading | `--type-display` clamp 2.375-3.75rem / `--leading-display` |
| `type-title` | Page title | `--type-title` clamp 1.875-2.5rem / display leading |
| `type-heading` | Editorial section heading | `--type-heading` clamp 1.375-1.875rem / heading leading |
| `type-subheading` | Compact section/group title | `--type-subheading` clamp 1.125-1.375rem / heading leading |
| `type-reading`, `type-article` | Long-form sans / editorial text | `--type-reading` clamp 1-1.125rem / reading leading |
| `type-body`, `type-ui` | Body and compact controls | 1rem / body leading; 0.875rem / compact leading |
| `type-caption`, `type-metadata`, `type-citation`, `type-table` | Supporting, source and dense data | 0.8125rem caption/metadata; 0.875rem citation; 0.9375rem table |

Use one page `h1`, semantic heading order and concise labels. `reading-column` and `max-w-reading` use the existing 68ch reading measure. Source metadata should distinguish publication from retrieval dates and identify missing values without inventing them. Citations must resolve only to actual authorized returned source records.

## Spacing, Radius, Elevation And Motion

- Keep Tailwind's spacing scale and use named rhythm roles: `inline` 0.5rem, `content` 1rem, `stack` 1.5rem, `section` 2-3rem, `page` 2-3rem and responsive `gutter` 1-2rem. `page-container` uses the 80rem maximum content width.
- `rounded-sm` is a compact control/inset, `rounded-md` a control, `rounded-lg` a standard surface, and `rounded-xl`/`rounded-2xl` a larger focused surface. Reserve `rounded-full` for compact statuses or genuinely circular controls. Existing radius tokens remain available for compatibility.
- Default `Card` is flat and bordered; `inset` uses the inset surface; `raised` adds `shadow-soft`. `shadow-popover` and `shadow-dialog` are for floating surfaces. Avoid elevation and nested boxes on every row.
- Motion uses `--motion-fast` 120ms, `--motion-normal` 180ms, `--motion-slow` 240ms and `--motion-ease`. Use subtle state transitions; the stylesheet collapses animation/transition duration for reduced-motion preferences. Forced-colors focus receives a visible system outline.

## Shared Patterns

- `PageHeader` in `src/components/shell/page-header.tsx` supplies a semantic page `h1`, optional understated metadata eyebrow/description and wrapping action area. Eyebrows are orientation, not service status; use normal case and muted text. `section-header` is a responsive layout utility for other section headings; callers provide the appropriate heading element and level.
- `page-container` and `reading-column` provide outer and reading widths. `editorial-list` adds neutral top/bottom rules and separators between direct children; apply it to semantic lists or other appropriate containers, with row padding on the child. Use it for feeds, sources and history rather than a card per item.
- `source-trail` is a wrapping metadata layout. `StoryDates` uses it with a semantic description list and separate publication/retrieval labels. `citation-link` is an underlined, wrapping link style; it does not validate or create citations.
- `EmptyState` distinguishes a confirmed empty response; `UnavailableState` requires a caller-supplied explanation and is not an empty result. `ErrorState` announces a failure with `role="alert"`. Each offers existing `default` and opt-in `compact` layout variants. Use persistent status/error text for critical feedback; a toast alone is not sufficient.
- Decorative `Skeleton` is hidden from assistive technology. Place it in a separately named loading/status container, and do not imply real records or values while loading.

## Primitives And States

All primitives remain in `src/components/ui/`; keep existing Radix behavior for focus management, selection, modal isolation and keyboard interaction. Extend these components instead of building a parallel library.

| Primitive | Available variants / guidance |
|---|---|
| `Button` | `default`, `secondary`, `outline`, `ghost`, `destructive`, `link`; `default`, `sm`, `lg`, `icon` sizes. Use `aria-pressed` for toggle buttons; the pressed ring is an additional non-color cue. Icon-only buttons need their own accessible name; use a tooltip when the icon's meaning is not obvious. `asChild` is for an enabled link/element, not a disabled link. |
| `Input`, `Textarea`, `NativeSelect`, Radix `Select` | Existing control sizes where provided; visible label, hint and associated field error. Set `aria-invalid` for invalid values; don't rely on red alone. Native select remains available when preferable. |
| `Checkbox`, `Switch` | Radix controls expose checked state and keyboard interaction. Use text labels, explain disabled controls, and set `aria-invalid` with an associated message when invalid. Checkbox uses check/minus markers; switch retains thumb-position distinction. |
| `Tabs` | Radix list/trigger/content; active tab uses a border as well as color, keyboard focus has a ring. Label each tab list and keep panels meaningful. |
| `Badge` | `default`, `secondary`, `outline`, `destructive`, `success`, `warning`, `info`; include explicit status text and use semantic variants only for real states. |
| `Card` | `default`, `inset`, `raised`; use only for meaningful groups or focused workspaces. |
| `Dialog`, `Drawer`, `DropdownMenu`, `Tooltip` | Radix overlays with existing focus/keyboard semantics and floating surface tokens. `DialogContent` has a close button by default; use `showClose={false}` only when providing an accessible `DialogClose` elsewhere in the dialog, as in global search. Avoid overlapping close controls with form actions. Provide an accessible title/description and label icon-only triggers; a tooltip supplements, never replaces, the accessible name. |
| `Table`, `Separator`, `Skeleton` | Tables support a labelled, keyboard-focusable scroll region, caption and semantic headers. Separators are decorative by default. Skeletons are decorative only. |
| `Form`, `FormSuccess`, `EmptyState`, `UnavailableState`, `ErrorState` | Associate form labels, hints and errors; only announce a real confirmed success. Unavailable and error are not empty results. `FormSuccess` is a polite status and `ErrorState` is an alert. |

Hover and active styles should remain short and subtle. Focus must remain visible, including in forced colors. Selected, checked, invalid and disabled states must also be communicated structurally or in text; caller-supplied validation, permission and disabled explanations remain necessary. Avoid automatically applying a tooltip to every button: it can obscure content or duplicate accessible names.

## Verification And Adoption

Use the existing token, typography, component and Playwright tests. Test real rendered controls in both themes, at mobile and desktop sizes, with 200% text scaling and keyboard interaction; use automated axe results as one input, not a substitute for manual assistive-technology and contrast review. Global search's inset focus ring must remain visible against the floating surface; its submit and close controls must not overlap. Do not label a route or endpoint as live solely because it exists: report actual response status instead. Apply these shared patterns incrementally by route family; avoid broad visual or behavior changes at unrelated call sites. Do not introduce sample user data, service claims or a production showcase route.

### QA Snapshot (2026-12-13)

The Chromium run used a local development server and mock Supabase session, not a deployed service. Screenshots and results cover representative states only; they are not a claim that all components, routes or WCAG criteria have been validated.

| Area | Evidence | Remaining work |
|---|---|---|
| Themes and responsive | Login, overview shell and focused search at 375 x 900 and 1440 x 900 in light and dark; screenshots captured. | Tablet, other routes and browsers not checked. |
| Typography and reflow | Login was checked for horizontal overflow with root font size 200% in both themes and widths. Search controls were checked inside the dialog at 320px and 200% root font size. | Other controls and actual browser zoom not checked; Bengali/mixed-script rendering not visually tested. |
| Status colors | Color-token unit tests check configured HSL pairs; invalid login has text messages and `aria-invalid`. | Token math is not proof of contrast for every actual surface or status. |
| Focus | Login input and search input keyboard focus checked in Chromium; search focus ring and separated dialog actions inspected in screenshots. | No manual screen-reader or forced-colors pass. |
| Hover, pressed, selected | Shared component tests cover keyboard selection and presence of pressed/selected styling. | Pointer hover, active and every variant not visually reviewed. |
| Disabled and invalid | Shared component tests cover disabled controls; login validation and associated visible errors tested in Chromium. | Not every disabled reason or field variant checked in browser. |
| Dialogs and automated accessibility | Search dialog and login main region passed targeted axe checks; existing shell test exercises tooltips, menus, Escape and focus restoration. | Automated checks are not full accessibility or assistive-technology verification. |

Temporary before/after paths are reported in the workstream response. They may be removed by the operating system; recapture for future page-level acceptance.
