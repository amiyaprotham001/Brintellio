# Plan Entitlements

**Status:** Data-driven server-side enforcement implemented; plan activation remains blocked on the canonical owner-approved matrix. No plans, feature limits, model allowlists, workspace/storage limits, prices, or credit allocations are seeded or inferred here.

## Authority and Known Decisions

`docs/backend/08-missing-owner-inputs.md` identifies the canonical product/service catalogue and approved phase map as missing and separately calls out Polar plan/entitlement facts as unresolved. The existing requirements register (`docs/backend/09-approved-requirements.md`) records these owner decisions only:

- Free users cannot register personal AI credentials; Pro users may optionally use BYOK.
- Monetag is intended only for eligible Free users; paid users must never receive Free-plan advertising.
- Polar is the intended billing provider.

Those constraints are not a complete plan matrix. They do not approve the final plan set or define feature/model access, quantities, pricing, credit allocations, workspace counts, storage limits, or downgrade/grace semantics. Earlier `ai_user_entitlements` schema checks (`free`, `paid`, `pro`) and `get_ai_plan()` fallback are not an owner-approved product catalogue and must not become the billing authority.

## Required Owner Matrix

Before writing plan seeds or enabling product behavior, obtain a versioned decision for every final plan. The owner should fill every applicable cell; `null` or omitted must not be interpreted as unlimited access.

| Field | Required decision |
|---|---|
| Stable plan ID, display name, lifecycle, and effective dates | Final approved plan list and migration/sunset treatment |
| Polar mapping | Environment-specific Polar product/price IDs, recurring cadence, currency, tax presentation, and allowed checkout visibility |
| Feature access | Explicit allow/deny by feature; unavailable values fail closed |
| Model access | Explicit approved model IDs/capabilities and whether platform or BYOK mode is permitted |
| Usage limits | Unit and window for each enforceable limit, including concurrency/rate where applicable; no implicit unlimited |
| Credits | Unit, grant amount, cadence, expiration, rollover, refund/chargeback, and non-transferability policy |
| BYOK | Key eligibility and approved security/key-custody conditions; Free denial is server-side |
| Advertising | Free eligibility definition, consent conditions, and paid-plan suppression |
| Workspace | Maximum workspaces/members/seats and ownership semantics |
| Storage | Quota unit, reserved vs. used accounting, file constraints, retention/deletion treatment |
| Subscription transitions | Past-due grace, scheduled cancellation, pause, immediate revoke, upgrade/downgrade timing and proration |
| Refund/downgrade | Entitlement and application-credit treatment; do not infer this from Polar events alone |

## Implemented Server-Side Enforcement

- `billing_plan_catalog`, feature/model rules, limits, Polar product mappings, and account billing state are stored in PostgreSQL. All tables/RPCs are denied to `anon` and `authenticated`; backend/service-role code resolves access. No seed rows or prices/quantities are included.
- `backend/src/billing/entitlements.ts` centralizes feature decisions. BYOK is now checked against the server-side `byok` feature rule in both `ByokService` and `AiGateway`; model selection requires an explicit `billing_plan_models` allow rule. Missing/unknown/expired state denies access.
- AI requests reserve a configured permission-specific usage limit before model execution and settle it afterwards. The limit must be configured with unit `request` and a supported window (`daily`, `monthly`, `billing_period`, or `lifetime`); missing limits deny AI work. These application checks are independent of Polar meters and the existing AI provider-cost budget.
- Workspace storage is checked by a database trigger against the effective plan's `storage.bytes` workspace rule with unit `byte`, in addition to the existing atomic file reservation. The current `personal_workspaces.owner_id` uniqueness constraint structurally allows one personal workspace per user; multi-workspace membership/seats are not an existing product surface and are not silently added here.
- Monetag eligibility additionally requires an explicitly `is_free` plan, `ads_eligible=true`, Free account status, recorded consent, both feature flags, and an enabled exact-route placement. A paid/active subscription cannot be made ad-eligible by a plan-row mistake: `is_paid` and `is_free` are mutually exclusive, and SQL excludes non-Free account status.
- Downgrade effects on over-limit documents/workspaces are not automatic. Storage overage blocks new uploads while preserving existing data; no data deletion is triggered by plan change.

## Activation Gate

The matrix is still needed before granting ordinary application capabilities. Required rows include every final plan, exact feature/model rules, each usage key/unit/window/limit, workspace/member rules, storage bytes, BYOK, advertising, Polar product mapping, credit allocations, and lifecycle/refund policy. The system intentionally has no `free`, `pro`, or `paid` seed plan; the legacy AI table's plan values remain non-authoritative.

## Existing Schema Caution

The current repository includes `public.ai_user_entitlements` in `supabase/migrations/20261215180000_ai_gateway_and_usage.sql`. That table has a plan string check and a lookup function, but the migration contains no approved feature matrix, product mapping, storage/workspace limits, or Polar synchronization. It must not be treated as the centralized entitlement service. Any future migration should explicitly reconcile this table and existing AI budget data without silently granting plans or resetting users.

## Tests Required After Matrix Approval

- Feature access is denied when absent/unknown and allowed only by current server-side plan rules.
- Model access and BYOK eligibility enforce Free denial and approved Pro eligibility; caller-supplied plan/provider cannot bypass checks.
- Polar product mapping, trial, past-due, scheduled cancellation, revoke, refund, upgrade and downgrade resolve to the owner-approved plan at the correct time.
- Usage, workspace/member, and storage limits reject boundary overshoot under concurrent requests without double allocation.
- Paid users are not ad eligible; Free ads require both approved eligibility and consent.
- Rule-version changes invalidate stale access and are audited; unknown or expired state fails closed for gated actions.

Integration tests use clearly named synthetic fixture plans only inside isolated PGlite databases; they do not seed production. They verify BYOK allow/deny rules, missing-feature denial, product-state mapping, plan usage limits, storage-plan overage denial, and Free-only ad eligibility. No production plan-matrix rows or allocation values are present.
