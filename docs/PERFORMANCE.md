# Frontend Performance Notes

## Measured Build Baseline

Measured with `npm run build` on Next.js 15.5.29 using its route `Size` and `First Load JS` report. Values are rounded to the nearest kB.

| Route | Before | After | Change |
| --- | ---: | ---: | ---: |
| Shared by all routes | 103 kB | 103 kB | 0 kB |
| `/` | 116 kB | 116 kB | 0 kB |
| `/features` (`/[section]`) | 159 kB | 159 kB | 0 kB |
| `/login` | 159 kB | 159 kB | 0 kB |
| `/app` | 215 kB | 214 kB | -1 kB |
| `/app/alerts` | 186 kB | 185 kB | -1 kB |
| `/app/settings` | 205 kB | 203 kB | -2 kB |
| `/app/translate` | 179 kB | 178 kB | -1 kB |
| `/app/documents` | 167 kB | 167 kB | 0 kB |

The small product-route changes followed moving `TooltipProvider` from the root layout to the authenticated product layout. Only the product shell uses Radix tooltips. Public/auth route sizes and the shared first-load chunk did not measurably change; this is a narrow client-scope improvement, not a broad bundle reduction. A trial relocation of Sonner's toaster yielded no additional build-size reduction and was reverted.

## Findings

- `PdfDocumentView` already uses a dynamic `import("pdfjs-dist")`; PDF.js is deferred until the PDF viewer loads instead of being pulled into every route.
- No raster image assets or downloaded web fonts were found. CSS uses local/system font stacks, avoiding external font requests and font-swap layout shifts.
- `fetchApi` forces `cache: "no-store"`; private/user-specific responses are not placed in a shared cache. Dashboard widgets make distinct endpoint requests; there is no local aggregate endpoint, so they were not artificially consolidated.
- Route UI is already split by the App Router, and most page modules remain Server Components with client components for interactive/data-backed features. The globally shared search, audio shell, and theme controls have active application-wide use; splitting them further was not justified by the build report.
- PDF canvas dimensions are capped and render tasks, observers, polling timers, and request signals are cleaned up or cancelled by their owning effects. Active-task polling stops when no longer needed.
- Product routes remain dynamically rendered and validate the Supabase user on the server. API requests remain uncached for privacy.
- React/React DOM are deduplicated in the installed dependency tree; no duplicate heavy runtime package was identified in the inspected dependency graph.

## Tooling And Limits

The built-in Next.js route-size report was available. Lighthouse, `@next/bundle-analyzer`, and `webpack-bundle-analyzer` are not installed, so no Lighthouse/Web Vitals score or module-level treemap is claimed. No new analysis infrastructure was added. Build-size output is a route-level estimate, not a browser-measured transfer size; a production Lighthouse run with authenticated representative data remains outstanding.
