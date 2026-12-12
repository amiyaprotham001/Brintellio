# P05 Brintellio Premium Visual Design Specification

Status: system-level visual direction and implementation priorities. This document defines the design target; it does not redesign or implement any individual feature page.

## Direction

### Brintellio: The Evidence Desk

Brintellio should feel like a modern editorial research desk: a calm working surface where a reader can tell what is a source, what is an interpretation, and what is still uncertain. The identity comes from disciplined typography, warm paper and ink, measured mineral teal, and source-aware information hierarchy, not from a generic AI dashboard, decorative gradients, or simulated glass.

The experience should communicate three things at a glance:

1. **Orientation:** where I am and what I can do next.
2. **Evidence:** what a statement is based on and where it came from.
3. **Status:** whether content is real, generated, pending, unavailable, or uncertain.

### Brintellio signature: the Source Trail

Use a restrained “Source Trail” as the recurring brand device: editorial titles paired with a quiet provenance line (publisher, date, retrieval time, or task state), organized by thin rules and occasional teal markers. It should help orient and verify content, not decorate empty space. The brand monogram should be a stable wordmark companion, not an animated badge. Avoid illustrative circuit/brain motifs, glowing gradients, and generic “AI sparkle” decoration as the primary identity.

## Current Implementation Review

The existing implementation has a solid foundation worth preserving:

- `src/app/globals.css` already establishes a warm ivory canvas, deep teal ink, restrained peach accent, dark theme, semantic status colors, serif editorial and sans-serif UI stacks, content/reading widths, focus rings, and reduced-motion behavior.
- `tailwind.config.ts` exposes typography, color, radius, shadow, and motion tokens.
- `src/components/shell/application-shell.tsx` has a collapsible desktop rail, mobile navigation dialog, breadcrumb, global search, notifications, theme and account controls.
- `src/components/shell/page-header.tsx` provides a consistent title, description, and action hierarchy.
- `src/components/ui/` uses shared Radix-based primitives with visible focus and disabled treatments.
- `src/components/articles/article-reader.tsx` and `src/components/research/research-report.tsx` already demonstrate useful editorial reading widths, provenance, citations, source hierarchy, and limitations.

The refinement is therefore consolidation, not a visual reset:

- Token definitions exist, but page and feature code often repeats direct Tailwind combinations, one-off text sizes, spacing, and colors rather than using a small documented hierarchy.
- Repeated `rounded-lg border bg-card` patterns make filters, content rows, summaries, alerts, empty states, and major panels look equally important. Some screens also nest boxed sections inside cards. `src/components/ui/card.tsx` always adds `shadow-soft`, although most feature panels use manual borders and no shadow.
- Radius usage spans `rounded-sm`, `md`, `lg`, `xl`, full pills, and raw values. Component defaults and page composition are not always aligned.
- Editorial typography is a strength, but the visual hierarchy can become a sequence of similarly styled serif headings and uppercase teal eyebrows. Metadata and section labels need a more consistent, quieter role.
- The public header uses backdrop blur and translucency, while the signed-in application header is opaque. Choose a consistent, mostly solid surface language; reserve transparency for a specific functional reason.
- The public brand mark has a hover rotation while the application mark is static. Keep one stable brand behavior and use the monogram consistently.
- Some feature surfaces use hard-coded emerald/amber shades instead of the semantic success/warning tokens. Semantic status must remain theme-aware and consistent.
- The application navigation structure and active-page treatment are clear, but visual treatment should distinguish route access from actual service readiness. Do not style unavailable services as live just because their page route exists.
- Existing designs are component-rich but often box-heavy. Discover/Digest content should read like an attributed information stream; reports should read like documents; controls should be grouped only when grouping improves scanning.

## Visual System

### 1. Visual Hierarchy

Use a consistent four-level reading order:

1. **Page identity:** one restrained section label, a clear serif page title, and a short sans-serif description. Place the primary action at the title edge on wide screens and below it on narrow screens.
2. **Current task:** the active filter, current question, selected resource, or actionable status. Give it the strongest non-title emphasis.
3. **Content:** titles and meaningful first-line text lead; source, date, type, and state follow in a compact metadata line.
4. **Utility:** hints, secondary actions, provenance detail, and limitations remain readable but visually quieter.

Use the existing editorial serif for page titles, reading titles, report findings, and occasional section headings. Use the existing sans stack for body/UI, forms, navigation, statuses, citations, and metadata. Do not put long descriptions in all-caps or use all-caps eyebrows as a substitute for hierarchy. Keep one eyebrow per page at most.

Adopt the existing type tokens as the intended scale: `display`, `title`, `heading`, `subheading`, `reading`, `body`, `ui`, `caption`, and `metadata`. Prefer token classes over ad hoc sizes when applying the system in a future implementation pass. Preserve comfortable editorial reading measures around 65-75 characters per line and use compact measures for metadata.

### 2. Page Composition

- Keep the current shared page container and responsive gutters as the default app canvas.
- Use a composed page header, then content begins close enough to maintain context. Avoid large blank hero areas on work pages.
- Use a single dominant content column for reading, report, and long-form evidence. Use a secondary rail only for controls or supporting context that remains useful while scanning.
- Use multi-column layouts for related controls or compact overview summaries, not to turn every resource into a dashboard tile.
- Group filter controls in a compact toolbar/form. At narrow widths, wrap or stack labels and actions; do not shrink labels or force horizontal scrolling for basic forms.
- Separate major page regions with whitespace and thin rules. Reserve a large surface for a true focused task (for example, a document viewer or active conversation), not for a heading plus empty space.
- Establish one vertical rhythm: compact within a control group, moderate between content items, generous between distinct page sections. Reduce repeated top margins where a parent already provides section spacing.

### 3. Navigation Style

- Preserve the practical left navigation rail on desktop and dialog/drawer navigation on mobile. It is a useful product structure and should not be replaced by a generic top-nav dashboard.
- Keep a small number of meaningful groups with concise labels, clear active route, stable icon placement, and enough spacing to scan quickly. Collapsed navigation must retain accessible names and tooltips.
- Give the current destination a restrained teal tint plus a distinct edge or weight change; do not rely on color alone. Hover changes should be subtle and consistent.
- Keep global search, notifications, theme, and account utilities visually quieter than page actions. Search should remain easy to locate and keyboard-first.
- Separate **route available** from **service available**. Where capability status is known, use a consistent “Planned”, “Unavailable”, or “Connected” treatment in navigation or the destination header. Do not show unavailable items as fully operational through color, checkmarks, or success badges. Keep a reachable route's own explanation visible when that route is intentionally retained.
- Use the same brand mark, wordmark spacing, and subtitle behavior in public and authenticated shells. Avoid animated logo rotation.

### 4. Information Density

- Prefer a calm, medium-density “reading desk”: enough items visible to compare, but no compressed text or wall of dashboard widgets.
- Use compact metadata rows and aligned values to reduce repeated prose. Keep source, publisher, date, and state visible without making every fact its own badge.
- Use tables only for genuinely comparative structured data; make them responsive with clear row labels and controlled horizontal overflow where unavoidable.
- Use vertical lists with separators for feeds, source indexes, activity, and citation lists. Use grids for a small set of independent objects that benefit from comparison.
- Show progressive disclosure for secondary context, long excerpts, and advanced filters. Do not hide the primary source or key status behind a disclosure.
- Keep forms task-oriented: labels remain visible, related options are grouped, and advanced controls are visually secondary rather than expanded by default.

### 5. Surfaces and Color

Use three stable surface roles:

- **Canvas:** warm, low-contrast paper tone in light mode; deep neutral teal-charcoal in dark mode.
- **Content surface:** near-white/light elevated paper or a small dark-mode luminance step. Use for a real grouping, focused workspace, or actionable form.
- **Inset surface:** a subtle muted tone for metadata panels, code/previews, nested control groups, and conversation transcript regions.

Reserve **floating surface** styling for dialogs, menus, tooltips, and the mobile navigation sheet. It is an overlay role, not a page-card style.

Color rules:

- Keep deep teal as the primary action and active-navigation color; keep warm ivory and ink as the core identity. Use the existing dark theme rather than introducing another palette.
- Use the existing semantic `success`, `warning`, `destructive`, and `info` tokens only to communicate state. Do not use those hues decoratively or replace token colors with one-off green/amber values.
- Keep the peach accent for occasional secondary emphasis, not every highlighted panel.
- Do not add feature-specific random colors, rainbow category chips, gradient backgrounds, or glow effects. A service status must remain understandable in grayscale and with assistive technology.
- Check foreground/background contrast in both themes, including disabled, hover, selected, and semantic status states.

### 6. Cards, Borders, and Separators

- A card means “these things belong together” or “this object can be acted on independently.” It is not the default wrapper for every section.
- Prefer an editorial list with a top/bottom rule for repetitive feed items, evidence, sources, and history. Use one surface for a filter group or focused task, then separators inside it rather than cards inside cards.
- Use an outlined surface without shadow by default. Reserve soft elevation for a genuinely raised interactive object, such as an anchored player or popover. Dialogs may use the existing stronger overlay shadow.
- Keep borders thin and neutral. Use a stronger border only for active, invalid, or selected state. Use whitespace before adding another border.
- Avoid empty oversized cards. Empty and unavailable states should be compact, inline, and proportional to their surrounding content; use a larger centered state only when it is the page's primary content.
- Standardize radius roles: small for controls/compact inset regions, medium for standard content panels, large for a focused workspace or dialog, and pill only for compact statuses/tags. Map these roles to the existing radius tokens and remove arbitrary new radii in a later token pass.

### 7. Icon Style

- Continue using the existing Lucide outline icon set. Keep stroke weight, optical size, and alignment consistent (typically 16-18px for controls and 18-20px for navigation/section cues).
- Use icons to accelerate recognition, not as decoration. Pair meaningful/novel icons with a text label. Icon-only controls require a visible tooltip/name and accessible label.
- Use one semantic icon per status when useful, but do not show an icon beside every heading or list item.
- Keep icons monochrome by default; use semantic color only when it carries state meaning.

### 8. Interactive Feedback

- Use color/underline/background changes for hover and a clear teal focus ring for keyboard focus. Never remove focus indication for aesthetic reasons.
- Keep button hierarchy consistent: one primary action per region, secondary actions outlined or quiet, destructive actions visually distinct and confirmed where appropriate.
- Use visible pressed/selected state for toggles, tabs, navigation, and filter chips. Do not signal state by color alone.
- Use short transitions for color, underline, and disclosure only. Avoid motion that shifts layout or competes with reading; honor reduced motion.
- Pair async controls with nearby loading, success, and error feedback. Preserve stable layout while loading; do not substitute decorative spinners or shimmer for a meaningful state.
- Disabled controls need legible contrast and, when relevant, an adjacent reason. Do not style unavailable as disabled without explaining the dependency.
- Keep destructive confirmation, field validation, and service failure visually distinct from neutral informational feedback.

### 9. Content Presentation

- Treat source material as editorial content, not generic cards. Headline first; publisher/source, publication time, retrieval time, and resource type as a compact source trail beneath it.
- Keep publication date distinct from retrieval date. Use a short, consistent date style and omit unknown values rather than filling visual space with invented metadata.
- Label AI-generated interpretation as such, visually distinct from quoted/source-provided text. Avoid making an AI result look more authoritative than its evidence.
- Use typography, indentation, and citations to distinguish findings, source excerpts, interpretation, uncertainty, and limitations. Use rules or a quiet side marker rather than colored panels for every distinction.
- Keep long text readable with sufficient line-height, paragraph spacing, clear heading levels, and a constrained reading width. Preserve source links near the relevant claim.
- Empty, unavailable, and error content should be plain and specific. Avoid promotional filler, fictional-looking sample records, or empty metric cards.

### 10. Consistency and Responsive Behavior

- Light and dark themes share the same hierarchy, surface roles, semantic meaning, and focus treatment. Dark mode is not a separate visual redesign.
- Use the same page header, primary/secondary action hierarchy, control heights, status labels, separators, and content spacing across routes.
- At mobile sizes, collapse the rail into the existing navigation dialog, stack page actions, keep controls touch-sized, and let metadata wrap without clipping. Avoid a desktop card grid simply collapsed into a long run of oversized cards.
- At tablet/desktop sizes, use added width for reading/content plus a secondary rail when useful, not for stretching lines of prose or padding every section.
- The interface must remain usable at 375px, 768px, and 1440px widths; test zoom/text reflow and long titles, long source names, and translated text.

## Implementation Priorities

The following sequence is a future system-level rollout. P05 itself changes specification only; individual feature-page redesigns are explicitly out of scope.

### Priority 0: Lock the visual language

- Confirm “The Evidence Desk” direction and the Source Trail as the Brintellio identity.
- Audit existing light/dark color values for contrast and decide the semantic mapping before changing hues.
- Publish canonical type, spacing, surface, border, radius, shadow, and motion roles from the existing tokens. Resolve token duplication rather than adding a parallel design system.
- Define status appearances for available, planned, unavailable, loading, success, warning, and error states; align route/service readiness signals.

### Priority 1: Normalize shared shell and primitives

- Align public and authenticated brand treatment and header surface behavior.
- Normalize `PageHeader`, typography utility use, navigation active/availability states, button hierarchy, input/select height, status badges, and focus feedback.
- Change the generic card default to a deliberate flat/elevated variant model so ordinary content is not automatically shadowed.
- Standardize radius roles and semantic status token usage. Keep existing primitives and accessibility behavior where they already serve the system.

### Priority 2: Establish content and surface patterns

- Define reusable patterns for editorial lists, source trails, reading columns, comparison tables, compact filter bars, status messages, citations, empty states, and evidence/interpretation distinctions.
- Replace nested/redundant boxes with whitespace and separators at the pattern level. Preserve cards only for independent objects or focused interactive workspaces.
- Consolidate metadata formatting and semantic status rendering; avoid new one-off colors, text sizes, and surface treatments.

### Priority 3: Roll the system across route families

- Apply shared patterns by family (reading/research, feeds/library, task/form workspaces, settings/developer) in separate implementation work.
- Review at mobile, tablet, and desktop sizes and in light/dark themes. Verify long-content and empty/unavailable/error states, not only ideal populated data.
- Avoid redesigning all routes simultaneously; migrate incrementally and compare shared elements as each family is updated.

### Priority 4: Quality gate and ongoing governance

- Add visual review coverage for shared shell, page header, cards/lists, forms, overlays, and status states at agreed viewport/theme combinations.
- Check keyboard navigation, visible focus, reduced motion, contrast, text resizing, and responsive reflow as design acceptance criteria.
- Require new components to reference existing semantic tokens and a documented surface/type role. New visual values require a system-level reason, not a feature-local preference.

## Acceptance Criteria

- The interface is recognizably Brintellio through editorial typography, warm-paper/ink contrast, mineral teal, and source-aware hierarchy without relying on decorative graphics.
- Navigation and page hierarchy remain understandable at a glance; actual service readiness is not confused with mere route availability.
- Lists and reading surfaces feel calm and information-dense; cards indicate meaningful grouping and are not the default wrapper for all content.
- Borders, shadows, radii, semantic colors, and icon weights follow shared roles.
- Sources, AI interpretations, dates, uncertainty, and unavailable states remain visually distinct and accurate.
- Light/dark, mobile/desktop, keyboard focus, reduced motion, and long-content behavior remain accessible and coherent.
- No individual feature page is redesigned as part of the P05 specification step.

## Reference Files Reviewed

- `src/app/globals.css`
- `tailwind.config.ts`
- `src/components/shell/application-shell.tsx`
- `src/components/shell/application-navigation.ts`
- `src/components/shell/public-header.tsx`
- `src/components/shell/page-header.tsx`
- `src/components/shell/global-search.tsx`
- `src/components/ui/button.tsx`
- `src/components/ui/card.tsx`
- `src/components/ui/input.tsx`
- `src/components/ui/badge.tsx`
- `src/components/articles/article-reader.tsx`
- `src/components/research/research-report.tsx`
- `src/components/discover/discover-feed.tsx`
- `src/components/digest/digest-feed.tsx`
- `src/components/documents/documents-dashboard.tsx`
- `docs/FRONTEND_CAPABILITY_AUDIT_P04.md`

## Completion

P05 visual direction, system-wide design rules, current implementation review, and implementation priorities are specified. No feature page or visual implementation was changed.
