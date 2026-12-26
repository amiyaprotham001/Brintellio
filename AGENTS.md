# Project Instructions

## Owner Hosting Direction (2026-12-25)

- The requested production topology is a Cloudflare Pages frontend and a cloud-hosted Azure Linux VM backend. The main development PC must never be treated as a production runtime; builds/tests may run locally, but deployment and application traffic belong to cloud services/CI.
- The current full-stack Next.js app uses request-time SSR/RSC, middleware, Server Actions, cookie-backed auth, and dynamic Route Handlers. The current Pages static-export path cannot run those behaviors. Do not deploy a lossy static export or silently switch the requested frontend back to Workers. First produce a Pages-compatible architecture that preserves the required product/auth behavior; if that requires dropping behavior or materially changing auth/data flows, stop for owner approval.
- The repository currently contains an OpenNext Worker implementation, not a verified Pages deployment. Treat Pages compatibility, supported Node 24 Linux builds, authenticated E2E, preview, rollback, and live integrations as release gates.
- Do not target or mutate an Azure VM until its role (staging vs production), owner, DNS/TLS, network exposure, secrets, backup/recovery, and rollback are positively verified. Previously inventoried VM network rules included globally open SSH/2202; do not deploy to it as-is.
- Keep provider credentials in the cloud backend secret store only. Never ask the owner to paste keys into chat or commit them. AI must remain disabled until the real secret is provisioned and model capabilities, limits, pricing, usage accounting, and data terms are verified.
- No production release is complete until CI-built immutable artifacts pass cloud staging, real authenticated browser-to-API flows, database/RLS and migration checks, monitoring, and rollback verification. Never claim production readiness based only on local tests/builds.

See `docs/production/14-cloud-only-hosting-direction.md` for the recorded decision and current blockers.
