# Accessibility QA

## Current Checks

Playwright runs axe-core 4.14.1 against WCAG 2.0 A/AA, WCAG 2.1 A/AA, WCAG 2.2 AA, and axe best-practice rules. The automated route suite lists 12 public/authentication URLs and 27 authenticated product URLs in light and dark themes (26 unique product pathnames; the Research task URL is an additional query-state case). Separate audits cover populated Discover, article, document/chat, research, translation, assistant, audio, and workspace interfaces at 375px and 1366px viewports. The configured browser suite is currently blocked before execution on Node 26; this describes the suite, not a current passing result.

The keyboard checks exercise the authentication skip link, form-error announcements, workspace search opening and Escape/focus restoration, theme-menu arrow/Escape handling, and mobile-navigation Escape/focus restoration. A text-resizing check scales root text to 200% at 320px, 375px, 640px, 768px, and 1280px and checks for horizontal overflow or clipped header controls.

The shared table primitive has a unit check for a named scroll region, keyboard focus, caption, and scoped column header (`src/components/ui/foundation.test.tsx`). Modal and menu scans are scoped to the active dialog/menu surface because Radix hides modal background content from assistive technology while it is open; the underlying page is separately audited in its normal state. No axe rules are disabled.

Run the browser checks with:

```powershell
npx playwright test tests/e2e/accessibility.spec.ts --reporter=line
npx playwright test tests/e2e/product-responsive.spec.ts --reporter=line
```

## Fixes In This Pass

- Added a keyboard-visible skip link to authentication routes and a focusable main target.
- Added page headings to article and document retrieval error states.
- Named the application sidebar landmark and kept compact breadcrumbs from overlapping header controls.
- Made document-chat history keyboard-scrollable.
- Increased mobile header target spacing, kept header icon targets at 44px under text scaling, and allowed dashboard section actions to wrap.
- Kept the compact search control's visible shortcut hint consistent with its accessible name.

## Limitations

- This is an automated and keyboard-only browser assessment, not a WCAG conformance certification. axe cannot assess all reading-order, cognitive, or usability concerns.
- Keyboard interactions were exercised in Chromium. Manual screen-reader testing with NVDA, JAWS, VoiceOver, and TalkBack, plus cross-browser checks in Firefox and Safari, remain outstanding.
- The route sweep uses synthetic authentication and the local frontend does not provide all backend services. Some API-backed pages therefore expose their loading/error/empty states in that sweep; populated-state checks use fixtures for representative workflows, not every service response or malformed payload.
- PDF canvas reading order, real document text extraction, audio playback and transcripts/captions supplied by external services, and live data-table contents require validation with representative backend data and assistive technology.
- Reduced-motion preference is enabled during automated scans to avoid auditing intermediate animation frames. The stylesheet has reduced-motion rules, but motion comfort and forced-colors/high-contrast modes still need human review.
