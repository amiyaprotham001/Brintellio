# Missing Owner Inputs and External Evidence

> **Deployment decisions updated (2026-12-23):** Cloudflare Workers + OpenNext frontend and Azure Linux VM backend are selected. This supersedes the App Service B1 and earlier Pages static-export targets; concrete VM SKU/region/cost, Worker bindings, endpoints, and production settings remain missing/approval-gated.

**Audit date:** 2026-12-16  
**Status:** Historical evidence reconciled against the current checkout and production Polar account. “Missing” means not found as an accessible authoritative file/evidence source in this checkout, not necessarily absent from the owner's possession.

## Expected Project Documents

| Expected input | Workspace finding | Impact |
|---|---|---|
| Permanent Master Engineering Charter v2 as a tracked repository document | **MISSING as a file.** The complete charter is present in the current conversation only. | Current prompt controls. Keep an owner-approved canonical copy only if/when the owner asks; this audit does not create one. |
| Frontend Prompt Master (generic/English original) | **MISSING.** No matching standalone file was found. | Cannot claim to have read the original language/version. |
| Frontend Prompt Master BN v2 | Present at `docs/research/Brintellio_Frontend_Prompt_Master_BN_v2.md`, but untracked under current Git state. | Historical frontend requirements available; its Vercel/Workers/R2 decisions are superseded by latest charter. |
| Canonical product/service catalogue and owner-approved phase map | **MISSING.** `docs/FRONTEND_BASELINE_P01.md:23,49` and `docs/FRONTEND_CAPABILITY_AUDIT_P04.md:11,20,62` also report the absence/phase gaps. | Cannot infer active launch order, product entitlements or remove/omit a product area. Overview/Digest and some settings lack a historical phase. |
| Backend `/backend` implementation and deployment | Backend API, OpenAPI generation, migrations and tests now exist. **B1 deployment configuration, live endpoint and CI gate remain missing.** | Local code is not evidence of a deployed/operational API. |
| Versioned API/OpenAPI contract and backend pointer | Generated OpenAPI 3.1 and the same-origin BFF exist. **Production API base URL and deployed backend remain unverified.** | Contracts can be inspected locally; no end-to-end production path is verified. |
| Supabase schema/production migration status report | Multiple local migrations now exist. **No live migration run or production migration ledger was inspected.** | Do not claim migrations, RLS, storage buckets, or RPCs are installed in a hosted project. |
| Storage provider and per-feature data responsibility matrix | Private Supabase Storage routes and migrations exist. **No live bucket verification or queue consumer/processing handlers exist.** | Upload processing must remain disabled until an actual worker is implemented and validated. |
| AI provider/model selection and verified rates | AI gateway/accounting code exists, but the model registry is empty and no provider executor/model/rate is approved. | AI correctly fails closed; no model availability, cost, or task completion can be claimed. |
| Current official source-provider contract/rights allowlist | **MISSING as an approved source allowlist.** Research candidate report and JSON exist but do not substitute for official current contract and legal review. | Keep unverified sources disabled; distinguish metadata, excerpt and full text; do not scrape, retain or republish without rights. |
| Owner/legal approved Privacy, Terms, retention, jurisdiction, processors and account deletion facts | **MISSING.** Existing pages show draft/status; `docs/FRONTEND_DEFECT_REGISTER_P03.md:80-89`, `docs/research/FRONTEND_READINESS_MATRIX.md:69-78`. | Public registration is closed; don't claim effective legal policy or data lifecycle commitments. |
| Contact delivery destination and abuse/retention policy | **MISSING.** Contact UI states values are not sent (`src/components/marketing/contact-form.tsx:44-46,88-92`). | No real contact submission may be claimed. |
| Test-only Azure/DB/provider accounts and safe preview environment | Polar production OAuth verifies organization `brintellio` (`33350112-7284-4c2f-ab98-5119c33b8c9b`) and USD presentment currency. Polar reports status `created`; checkout payments, subscription renewals and payouts are disabled, and no products exist. No sandbox organization, Supabase project, or Azure app was verified. | Polar cannot yet accept payments. No product or webhook endpoint was created; no hosted migration, API, auth/RLS, or provider flow was tested. |

## Owner Decisions Now Available (Conversation)

Do **not** misclassify the following as unknown: same repository; root frontend source; Cloudflare Workers + OpenNext target; backend at `/backend` on Azure Linux VM; Supabase Auth primary and Supabase PostgreSQL canonical; Supabase Storage initial option; Cloudinary candidate for suitable media, not private documents; no default Azure Blob or MongoDB; platform AI keys default; Free disallowed from BYOK; Pro may optionally BYOK; Polar intended; Monetag eligible Free only and no Free ads to paid users; all approved product areas remain in scope; no paid provisioning/deployment without explicit approval. Worker release settings and VM resource details remain unresolved.

The owner subsequently requested production completion, chose dashboard-managed recurring subscriptions, and authorized using the existing Polar production organization. These decisions still do not specify subscription name/price/interval, plan limits, AI/storage processing providers, deployment target identity, or secret values. They do not establish that cloud resources or provider capabilities are ready.

## Additional Unverified Research Claims

- `docs/research/Brintellio_Provider_Registry.json` contains a candidate registry with `last_verified_date` fields, but verification levels vary (`limited_live_check_rate_limited`, `documentation_reviewed`, `feed_url_checked`, `not_verified`). The file itself does not constitute fresh end-to-end validation or legal approval.
- `docs/research/Brintellio_Data_Source_Report_Refined.md` and JSON disagree on Europe PMC phase (prose later addition vs `recommended_core`). Reconcile before allowlisting.
- Public API quotas, commercial-use rights, item-level licenses, full-text entitlements, attribution and retention terms must be confirmed from each provider's current official documents before activation.
- The charter requests verifying Kilo model availability/rates. This audit did not query model catalogs or claim real model names/rates/token spend. Actual coding-agent token usage is not exposed by available runtime tools; no estimate is represented as measured usage.

## Next Owner Inputs by Decision Priority

1. Confirm the owner-approved feature/service catalogue and first acceptance slice while preserving the full product scope.
2. Provide/approve backend API contract, environment topology, Supabase session verification contract and safe test environment. Avoid guessing these details in code.
3. Approve data ownership and migration process for Postgres, private storage and async job execution within Azure B1 constraints; no billable service creation is implied.
4. Approve official AI/source providers and written commercial/privacy/retention conditions, including per-task model/rate evidence and safe quotas.
5. Approve Polar plans/entitlements and Monetag eligibility/consent/paid-ad exclusion rules from current official documentation.
6. Supply reviewed legal/data lifecycle facts and contact target before account registration or user content collection is enabled.

Continue only with code-safe work and verifiable provider operations. Keep features fail-closed until the listed owner inputs, credentials, hosted resources, and acceptance tests are complete.
