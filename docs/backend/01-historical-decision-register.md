# Historical Decision Register

**Audit date:** 2026-12-15  
**Purpose:** Reconcile repository history and project documents with the latest owner charter.  
**Status:** HISTORICAL REGISTER. The 2026-12-15 charter summarized below is superseded for deployment by the 2026-12-23 owner instruction. Current deployment authority: `docs/production/07-deployment-authority-and-release-contract.md`.

## Authority Rule

This register originally treated the Permanent Master Engineering Charter, Version 2.0, as the latest controlling record. That authority statement is historical. Owner approval dated 2026-12-23 selects Cloudflare Workers + OpenNext frontend and Azure Linux VM backend; it supersedes the charter's App Service B1, preserve-host, and earlier Pages static-export decisions. Other product/data/security decisions remain applicable unless separately superseded.

## Historical Timeline

| Evidence | What it says | Current interpretation |
|---|---|---|
| `docs/architecture/README.md:5,14-24,75-89`, historic single-monolith proposal in initial architecture history (`9f75610`) | One Next.js modular monolith, Supabase Auth/Postgres/private Storage, Vercel deployment; no separate backend initially. | Historical architecture proposal; conflicts with latest required `/backend` application and Azure B1 target. |
| `ARCHITECTURE.md:9,13-19,48-69`, introduced/updated in history including `5bbab5c` | Existing root Next frontend on Vercel and proposed Hono TypeScript Cloudflare Worker backend; deployment/authentication remain unverified, release explicitly blocked. | Superseded. Do not create Worker, change frontend deployment, or migrate existing routes based on this proposal. |
| `docs/FRONTEND_AZURE_INTEGRATION.md:5,16,22,57-66` | Calls Cloudflare Pages + Azure the target, but states no API base URL, OpenAPI contract or linked backend exists. It warns Pages static export cannot keep the current Next server actions/middleware/dynamic routes unchanged. | The Pages target is superseded by Workers + OpenNext; the API-contract gaps remain relevant to the Azure VM backend. |
| `docs/research/Brintellio_Frontend_Prompt_Master_BN_v2.md:9,42-50,260-271,1094-1125` | Frontend on Vercel, backend on Cloudflare Workers, R2 candidate; that prompt prohibits backend code and calls these execution-owner decisions. | Superseded by newer Charter. Document is untracked in this checkout, so it is not a tracked Git decision. Preserve its frontend-only product requirements when relevant, not its topology. |
| Owner charter (conversation, historical for deployment) | Same repo; frontend source at root; backend at `/backend`; Azure App Service Basic B1; Supabase Auth/Postgres canonical; Supabase Storage initial option; Cloudinary candidate only for suitable media; no default Blob/Mongo; platform AI keys default, Free no personal keys, Pro optional BYOK; Polar intended, Monetag eligible Free only; paid users see no Free ads; no billable resources absent approval. | App Service B1 and preserve-host choices are superseded by the 2026-12-23 Workers + OpenNext frontend and Azure VM backend approval. Other listed product/service constraints remain unless separately superseded. |
| `docs/research/AI_AND_PROCESSING.md:3,14-35,72-84` and `docs/research/DATA_MODEL.md:3,177-189` | Provider-neutral AI, quotas, ownership, private data and RLS are proposals; providers/model selection and schema deployment are not claimed. | Compatible design guidance, not final contract or production evidence. Align BYOK proposal with latest Pro-only policy; implement no secrets until approval and encryption controls. |

## Confirmed Product Direction

- The core is a source-preserving information/research system, not an AI chat product: source identity, provenance, publication and retrieval timestamps, evidence, uncertainty, interpretation, and personal knowledge stay distinct (`ARCHITECTURE.md:7,22-23`; `docs/research/AI_AND_PROCESSING.md:7-12,112-120,151-155`).
- Information flows from authorized sources and user-provided material into evidence and understanding, with private user knowledge linked without asserting that AI output is source evidence.
- Preserve every approved product area. Historical MVP/future labels are candidate groupings only; no feature may be silently dropped or treated as live because a page exists.
- Source shortlist, provider registry, AI/model list, commercial terms, quotas, and data rights are research candidates pending current official-documentation and legal review.

## Contradictions and Drift

| Decision area | Contradictory evidence | Resolution / open issue |
|---|---|---|
| Hosting topology | Vercel monolith; Vercel + Worker; Pages + Azure handoff; App Service B1; VM proposal. | 2026-12-23 owner approval selects Workers + OpenNext and Azure Linux VM. Local Worker build/preview passed; supported runtime, VM SKU/region, and all live deployment settings remain gated. |
| Backend repository boundary | Older docs prohibit a separate backend or Worker (`docs/architecture/README.md:23-24`, BN v2 prompt); latest charter says same repo, `/backend`. | Current charter wins; there is presently no `/backend`. |
| Object storage | Earlier architecture/BN v2 mention private Supabase Storage and/or proposed R2; Azure handoff says no R2 integration or verified provider (`docs/FRONTEND_AZURE_INTEGRATION.md:12-15`); latest charter sets Supabase Storage initial option, Cloudinary for suitable media only, Blob not default. | Supabase Storage is initial option subject to policy implementation; Cloudinary is scoped candidate. No R2/Blob default or document bucket verified. |
| AI credentials | Architecture/history call user keys future/undecided (`ARCHITECTURE.md:33`, `docs/architecture/README.md:38`); charter specifies platform keys by default, Free cannot add personal keys, Pro optional BYOK. | Current plan entitlement locked, implementation/security details unresolved. No provider, key-encryption service or model rate evidence confirmed. |
| Billing and ads | Older blueprint says billing/provider/prices undecided (`ARCHITECTURE.md:30`, `docs/architecture/README.md:37`); current charter specifies Polar intended and Monetag only for eligible Free users, paid users ad-free. | Provider intent is now locked, but contracts, webhook design, eligibility, entitlements, ad placement and current provider terms remain unverified. |
| Data layer | Supabase-only proposals vs earlier references to D1/R2 or Azure; latest charter says Supabase PostgreSQL canonical and MongoDB optional only with demonstrated need. | Use Supabase Postgres as system of record; no MongoDB/default Blob. Azure B1 hosts backend, not canonical database by implication. |
| Feature phasing | `docs/FRONTEND_CAPABILITY_AUDIT_P04.md:17-20,62` assigns some areas MVP/future candidates while Overview/Digest and advanced settings lack phase; prompt master has its own phased execution. Latest charter keeps all approved areas in scope. | No authoritative product phase matrix found. Use dependency priority only as a recommendation, not scope removal or owner approval. |
| Research candidate status | `docs/research/Brintellio_Data_Source_Report_Refined.md:13-17,25-43` puts Europe PMC later; `docs/research/Brintellio_Provider_Registry.json:68-86` marks Europe PMC `recommended_core`. Same research package notes incomplete fresh live/legal verification. | Contradiction remains. None of the candidates is enabled or legally approved based on this research alone. |
| Prompt Master A5/A6 | Older UX/benchmark docs say A5/A6 missing; current BN v2 prompt has A5/A6 headings at lines 136 and 158. | Likely different source-document/version assumptions; original standalone inputs are missing. Do not claim access to them. |
| Deep-link defect | P03 defect report originally reports lost destination (`docs/FRONTEND_DEFECT_REGISTER_P03.md:25-34`) and later marks locally resolved (`:172`); UX text contains an older conflicting note, while current middleware/layout preserve path (`src/lib/supabase/middleware.ts:10-20`, `src/app/(product)/app/layout.tsx:33-35`). | Current implementation and unit/e2e contract are more recent evidence; live authenticated return remains unverified. |

## Git-History Findings

- Local and public `main` both resolve to commit `59c125a54ea5223a7ad76e956816e2af92702dbe`; do not overwrite local research or deleted-file state to obtain parity.
- `git log --oneline --all --decorate -- ARCHITECTURE.md docs/FRONTEND_AZURE_INTEGRATION.md docs/FRONTEND_DEFECT_REGISTER_P03.md` shows history including initial baseline, the Worker-oriented architecture and later readiness/regression work. It establishes chronology, not owner approval.
- Current `docs/research/` documents are untracked, while root `docs/AI_AND_PROCESSING.md`, `DATA_MODEL.md`, `FRONTEND_API_INTEGRATION_MAP.md`, and `FRONTEND_READINESS_MATRIX.md` are tracked deletions. This report does not restore, stage or remove either state.

## Current Recheck of Historical Defects

P03-003 (missing product feature services) persists. P03-006 (approved legal text) and P03-007 (contact delivery) persist. Source now supports resolution of P03-001, P03-004, P03-005, P03-008, P03-009, P03-010, P03-011 and P03-012; code evidence is indexed in `00-repository-forensic-audit.md`. P03-002 local configuration was reported resolved previously, but current auth integration remains unverified because the ignored values were not read and no live journey was run. Other open documented concerns include cursor-page re-fetch/request amplification (`docs/FRONTEND_QUALITY_AUDIT.md:93`), blocked full visual acceptance (`:5-7,94`), and unverified assistant/audio focus concerns (`:95`).

## Unresolved Decisions

1. Canonical owner-approved service/feature catalogue, launch phase and dependency acceptance for every product area.
2. Approved backend/frontend API contract and exact same-origin or cross-origin topology consistent with Azure B1 and existing frontend deployment.
3. Supabase session/JWT transport to the new backend, issuer/audience/key rotation, CORS/CSRF, preview and environment policies.
4. Initial AI providers/models by task, official model capabilities and current rates; usage ledger, quotas, token limits, caching, data retention and fallback policies.
5. Pro BYOK encryption/key lifecycle and permission boundary; confirm no Free BYOK route or interface.
6. Polar product/prices/tax/entitlement/webhook facts; Monetag eligibility, format, consent/privacy, serving and paid-user exclusion rules.
7. Per-feature storage assignment, private bucket policies, upload/download contracts, retention/deletion and suitability of Cloudinary for non-private media only.
8. Source allowlist, official API/API terms, quotas, commercial-use licenses, attribution and full-text retention rights; resolve Europe PMC phase mismatch.
9. Approved privacy/terms text, retention windows, jurisdiction, processors, contact delivery target, export/deletion commitments.
10. Whether provider-research statements marked `last_verified_date` represent documentary review, actual endpoint calls or legal acceptance. Do not upgrade status without evidence.

## Missing Inputs

See `08-missing-owner-inputs.md` for the expected/missing file register and decisions required. In particular, the generic/English Frontend Prompt Master, canonical service catalogue, authoritative API contract, legal copy and approved source/provider allowlist were not found as accessible, authoritative project documents.
