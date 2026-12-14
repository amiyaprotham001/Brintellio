# Frontend Quality Audit

## Gate

**Visual acceptance: BLOCKED.** Chromium screenshots were captured from the current frontend using the repository's Next development server, mock Supabase session and Playwright request interception. The screenshots are real browser output, not mockups, but they do not cover all required populated, first-use empty, no-results, loading, error, validation and open-interaction states. Only a sample was visually inspected; a complete 100% scale and realistic-browser-size inspection against every P05 direction and route benchmark has not been completed. The requested Part I scoring rubric was not found in the repository or supplied with this request, so page-group scores are **not scored**, not fabricated. No prior baseline screenshot files were found under `docs`; comparison to an actual earlier image is **unverified**. The benchmark cards are in `FRONTEND_UX_SPEC.md` section 10 and the P05 direction is in `PREMIUM_VISUAL_DESIGN_SPEC_P05.md`.

The sample inspected included public features, login, reset password, product overview, Discover, Research, document failure, Translate, Settings, project failure, the search dialog and test-fixture populated Discover, article, document, research and audio journeys. The captures show the Next development-tools badge; it is not part of the production UI. Full-page images must also be viewed at 100%, not only fitted to a screen. The requested comprehensive second pass remains outstanding. Targeted recaptures covered reset password and Settings, search/validation interactions, and the populated core journeys after document text fixes; this does not satisfy the full second-pass gate.

## Capture Matrix

All rows below were captured at **375x844, 390x844, 768x1024 and 1440x900**, in **light and dark**, in the state named in the table. The matrix test asserts the current path, one `main h1`, and no document-level horizontal overflow for these snapshots. It does not prove that controls are unclipped, that all headings are correctly nested, or that every state conforms to the design.

For each row, the exact eight screenshot paths follow this pattern, substituting the row's directory and state and one theme and size from the lists above:

`test-results/visual-quality-captures/<directory>/<state>-<light|dark>-<width>x<height>.png`

Example: `test-results/visual-quality-captures/app--discover/mock-unavailable-dark-390x844.png`. These are local, ignored test artifacts and may be removed by another Playwright run that clears the default output directory. Regenerate with `npx playwright test tests/e2e/visual-quality.spec.ts --output=test-results/visual-quality-run`.

`default` is the initial public/auth state. `mock-unavailable` means all `/api/v1/**` requests are explicitly intercepted with test-only 503 responses; it must not be interpreted as production service status. Product captures use a synthetic test account. Reset-password uses a synthetic signed-in session to render the actual reset route, not the unauthenticated recovery redirect. Dynamic IDs below are synthetic URL identifiers, not real user data.

| Actual route | Screenshot directory | State | Viewports / themes |
|---|---|---|---|
| `/` | `home` | `default` | all four / both |
| `/features` | `features` | `default` | all four / both |
| `/pricing` | `pricing` | `default` | all four / both |
| `/about` | `about` | `default` | all four / both |
| `/contact` | `contact` | `default` | all four / both |
| `/privacy` | `privacy` | `default` | all four / both |
| `/terms` | `terms` | `default` | all four / both |
| `/login` | `login` | `default` | all four / both |
| `/register` | `register` | `default` | all four / both |
| `/forgot-password` | `forgot-password` | `default` | all four / both |
| `/verify-email` | `verify-email` | `default` | all four / both |
| `/reset-password` | `reset-password` | `default` | all four / both |
| `/app` | `app` | `mock-unavailable` | all four / both |
| `/app/discover` | `app--discover` | `mock-unavailable` | all four / both |
| `/app/topics/visual-test-topic` | `app--topics--visual-test-topic` | `mock-unavailable` | all four / both |
| `/app/digest` | `app--digest` | `mock-unavailable` | all four / both |
| `/app/sources` | `app--sources` | `mock-unavailable` | all four / both |
| `/app/articles/visual-test-article` | `app--articles--visual-test-article` | `mock-unavailable` | all four / both |
| `/app/research` | `app--research` | `mock-unavailable` | all four / both |
| `/app/verify` | `app--verify` | `mock-unavailable` | all four / both |
| `/app/documents` | `app--documents` | `mock-unavailable` | all four / both |
| `/app/documents/visual-test-document` | `app--documents--visual-test-document` | `mock-unavailable` | all four / both |
| `/app/assistant` | `app--assistant` | `mock-unavailable` | all four / both |
| `/app/translate` | `app--translate` | `mock-unavailable` | all four / both |
| `/app/listen` | `app--listen` | `mock-unavailable` | all four / both |
| `/app/library` | `app--library` | `mock-unavailable` | all four / both |
| `/app/library/collections/visual-test-collection` | `app--library--collections--visual-test-collection` | `mock-unavailable` | all four / both |
| `/app/notes` | `app--notes` | `mock-unavailable` | all four / both |
| `/app/alerts` | `app--alerts` | `mock-unavailable` | all four / both |
| `/app/settings` | `app--settings` | `mock-unavailable` | all four / both |
| `/app/workspace` | `app--workspace` | `mock-unavailable` | all four / both |
| `/app/workspace/projects/visual-test-project?workspaceId=visual-test-workspace` | `app--workspace--projects--visual-test-project` | `mock-unavailable` | all four / both |
| `/app/developer` | `app--developer` | `mock-unavailable` | all four / both |
| `/app/developer/api-keys` | `app--developer--api-keys` | `mock-unavailable` | all four / both |
| `/app/developer/docs` | `app--developer--docs` | `mock-unavailable` | all four / both |
| `/app/developer/usage` | `app--developer--usage` | `mock-unavailable` | all four / both |
| `/app/developer/webhooks` | `app--developer--webhooks` | `mock-unavailable` | all four / both |

Additional captured interactions, relative to `test-results/visual-quality-captures/interactions/`:

| Route / state | Exact screenshot files |
|---|---|
| `/app`, search dialog open, synthetic session, mocked services | `shell-search-light-375x844.png`, `shell-search-dark-375x844.png`, `shell-search-light-1440x900.png`, `shell-search-dark-1440x900.png` |
| `/login`, empty-submit validation | `login-validation-light-375x844.png`, `login-validation-dark-375x844.png`, `login-validation-light-1440x900.png`, `login-validation-dark-1440x900.png` |
| `/app`, search dialog, 200% root text size | `shell-search-light-320-text-200.png` (320x900) |

The 320px image is an extra stress case, not proof of a documented product minimum. A real PDF fixture, populated reports, audio controls, long names, modal interactions and multiple empty/error states were exercised by browser tests, but screenshots of all those states were not retained for this audit. Browser zoom as distinct from root text enlargement has not been comprehensively measured.

The following **test-fixture-only** populated states were also captured in both themes at all four matrix viewport sizes. Their exact path pattern is `test-results/visual-quality-captures/fixtures/<state>-<light|dark>-<width>x<height>.png`:

| Route | Screenshot state |
|---|---|
| `/app/discover` | `discover-populated` |
| `/app/articles/responsive-article` | `article-populated` |
| `/app/documents/responsive-document` | `document-reader-populated`, `document-context-open` |
| `/app/research` | `research-report-open` |
| `/app/listen` | `listen-player-open` |

These fixtures include deliberately long synthetic names and source text to test wrapping. They are not production records. The Listen capture is a viewport image; the other fixture captures are full-page images. Regenerate them with `npx playwright test tests/e2e/product-responsive.spec.ts --output=test-results/fixture-capture-run --grep "capture test-fixture core journeys"`.

## Confirmed Fixes And Remaining Issues

| Severity | Finding / root cause | Status and evidence |
|---|---|---|
| High | Opaque IDs containing encoded `/` were forwarded from route params and then encoded again by API clients. | Fixed route-segment decoding for article, topic, document, collection and project pages. Real-browser editorial, search and project deep-link regressions pass, including encoded slash and literal-percent article IDs. |
| High | Audio cards' visible labels `Play from start` and `Add to queue` were not contiguous in their accessible names. | Fixed names to include the visible text followed by the title. The populated audio WCAG axe check passes at mobile and desktop. |
| Medium | Mobile inputs forced a fixed 16px font even when the root text size was enlarged. | Fixed with a 16px minimum and relative scaling; Playwright verifies at least 32px at 200% root text size on a 375px viewport. |
| Medium | Long unbroken document page references and names overflowed their badge and chat-context containers despite page-level overflow checks passing. | Fixed internal flex-item sizing and text wrapping; five viewport classes pass element-level overflow assertions. Populated document screenshots were recaptured and inspected after the fix. |
| Medium | Password confirmation used a controlled dialog with no trigger ref; closing it did not restore focus, and closing clears its fields so the submit button is disabled. | Focus now returns to the new-password field; keyboard Escape tests pass at 375px and 1440px. |
| Medium | The broad axe suite's per-navigation init script reset the dark run to light. | Fixed theme setup and added explicit theme assertions. Both actual themes passed the broad public/auth and product axe checks. |
| Medium | Load-more cursor reconstruction fetches preceding pages again (`src/lib/url-state.ts`); repeated incremental loading can cause quadratic request counts. | Not fixed in this pass. Safe caching requires per-feature invalidation, history restoration and private-data isolation; impact not measured. |
| Medium | Required visual evidence, manual benchmark comparison, complete state coverage and full second pass are missing. | **BLOCKED.** Capture each applicable state with deterministic test-only fixtures, inspect every capture at 100% and realistic size, record route-by-route benchmark findings, fix confirmed defects and repeat captures. |
| Unverified | Source inspection indicates the controlled assistant attachment dialog and the closing audio player may lose focus. | No dedicated real-browser reproduction or fix was completed; verify keyboard focus before classifying either as a confirmed defect. |

The responsive browser tests were also updated to open the mobile document-context panel and cancel project editing before opening deletion. Shell test setup now waits for hydration in a mocked unavailable state; these are test corrections, not backend changes. The screenshot test's initial reset-password run followed the intended unauthenticated redirect; the authenticated route was recaptured successfully.

## Accessibility And Performance Evidence

The broad public/auth and authenticated product axe scans passed in actual light and dark themes after the test correction. Populated feature axe checks, keyboard navigation, focus restoration for search/navigation and the Settings password dialog, long-title reflow, a synthetic PDF, and 200% root-text scenarios passed in the available targeted browser tests. Automated checks do not establish complete WCAG compliance, all contrast conditions, every focus trap, every live announcement, all PDF accessibility, or browser zoom behavior. Unreviewed states remain unverified.

`npm run build` passed after the frontend fixes. Next reported **103 kB** shared first-load JS, **208 kB** for `/app`, **203 kB** for `/app/settings`, **157 kB** for `/app/documents/[documentId]`, and **96.7 kB** middleware. These are Next build estimates, not measured browser transfer sizes. PDF.js is dynamically imported in `src/components/documents/pdf-document-view.tsx`. Lighthouse, Core Web Vitals, runtime render timings, layout shifts, real network waterfalls and module-level bundle attribution were **not measured**. No performance score is claimed.

`npm test` passed 650 tests; lint, production build and post-build typecheck passed. The final non-screenshot Playwright suite passed **83 tests**, including axe checks. The initial 37-route screenshot run reported 36 passed / 1 failed due to the reset-password test-session issue; that route passed on recapture. The initial interaction capture had a hydration timing failure and passed on recapture. The populated test-fixture capture test also passed after the document fix. These reruns do not replace the missing complete visual review.
