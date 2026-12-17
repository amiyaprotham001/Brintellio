# Polar Billing Integration

**Status:** Fail-closed backend implementation added; provider activation and live production verification remain blocked. Official Polar setup and integration skills were reviewed on 2026-12-16. Polar CLI OAuth verified organization `brintellio` (`33350112-7284-4c2f-ab98-5119c33b8c9b`) and USD currency. The organization status is still `created`; checkout payments, subscription renewals and payouts are disabled. The product list and webhook-endpoint list are empty. The owner selected dashboard-managed recurring subscriptions; no product name/price/interval was approved or created. This document does not claim an active integration or approval of commercial settings.

## Owner-Approved Decisions and Missing Inputs

The available owner decision register (`docs/backend/09-approved-requirements.md`) establishes Polar as the intended provider, Free/Pro BYOK policy, and no Free-plan ads for paid users. It does **not** contain the final plan matrix, Polar product IDs/prices, tax and currency choices, paid-payment grace policy, refund policy, plan-change/proration rules, or approval to create provider resources. `docs/backend/08-missing-owner-inputs.md` explicitly records Polar plan/entitlement/webhook facts as missing. Do not create product mappings, checkout options, or subscription entitlements until the owner-approved matrix and commercial settings are supplied.

## Verified Polar Behavior

- Server-created Checkout Sessions accept product IDs and `external_customer_id`; Polar documents using the application's customer ID as that external ID. The checkout URL is temporary (24 hours) and should be created for each purchase attempt.
- A return to `success_url` is **not** proof of payment. Fulfillment/access must come from verified webhooks or a fresh Polar customer-state read.
- Webhook validation uses the exact raw request body and the endpoint secret. Current Polar docs show Standard Webhooks headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`, and `webhook-api-version`) and a timestamp tolerance of five minutes. The implementation uses the versioned Polar SDK validator; the server pins `2026-10`.
- Polar retries failed webhook deliveries, can redeliver the same event ID, does not guarantee event ordering, and disables an endpoint after repeated consecutive failures. Persist/deduplicate by `webhook-id`, acknowledge unknown event types safely, and enqueue bounded work only after signature validation and durable event persistence.
- `customer.state_changed` contains the current active subscriptions, granted benefits, and meters. Polar recommends this event/state for access control. The implementation maps product IDs through the environment-specific database mapping; it does not use browser state, checkout return, or Polar meters to grant access. A scheduled cancellation stays active until Polar removes/revokes it.
- Subscription lifecycle includes active, past-due, canceled, paused, and revoked states. A failed renewal enters `past_due`; default retry behavior can continue for several weeks, then revoke access. Polar's default benefit-revocation grace period is zero but can be configured. Brintellio's treatment of past-due access/grace is an owner decision, not inferred from Polar's default.
- Upgrades/downgrades change a recurring product and have explicit proration behaviors. `2026-10` documents `invoice`, `prorate`, `next_period`, and preview-only `reset`; `auto` (upgrade now, downgrade next period) is documented for `2027-01`. Do not depend on a version-specific behavior without pinning the webhook/API version and the owner-approved policy.
- Refunds are separate objects; the API amount is net of tax and Polar computes the tax portion. Refunds do not automatically terminate a subscription or revoke subscription benefits. A refund therefore cannot, by itself, be treated as proof that a paid plan ended.
- Polar's hosted Customer Portal supports payment-method updates, invoices, and subscription cancellation. Custom customer sessions are server-created, customer-scoped, and short-lived; organization tokens must never be sent to the browser.
- Official subscription and refund list APIs are paginated (up to 100 results per page in the current reference). They can support reconciliation, but periodic comparison and discrepancy handling remain Brintellio responsibilities.

## Target Integration Contract

1. Associate a Brintellio account using its verified internal user ID as Polar `external_customer_id`; never accept this ID from a caller as authority. Avoid depending on or exposing Polar IDs as application identities.
2. Create checkout sessions only server-side for a product ID present in the owner-approved, environment-specific mapping. Allowlist return URLs. Treat the browser return only as a UI hint to refresh billing state.
3. Add a public webhook endpoint excluded from user-session authentication middleware. Validate the raw body before parsing or acting, pin the endpoint API version, and persist an idempotent event record before returning 2xx. Invalid signatures return 403. Unknown versioned events are acknowledged without granting access. Keep payload retention minimal and protect personal/billing data.
4. Synchronize subscription snapshots from verified customer-state events and reconcile by external customer ID. Apply event timestamps/current provider state so older or reordered events cannot roll back newer state. Entitlements are resolved by Brintellio's own approved product-to-plan mapping, not from a browser value or Polar display name.
5. Represent cancellation-at-period-end, immediate revoke, past-due, pause, recovery, refund, and dispute as separate states. Entitlement transitions must follow approved policy and provider state; do not revoke early on a scheduled cancellation or preserve access beyond an owner-approved grace rule.
6. Route upgrade/downgrade, cancellation and refund actions through authenticated server operations or the scoped hosted Customer Portal. Record provider request/result IDs for auditing; never log access tokens or webhook secrets. Refund actions require explicit authorization, amount/currency validation, and a durable idempotency/reconciliation strategy.
7. Reconcile local subscriptions/refunds against Polar's paginated APIs and customer-state endpoint. Record a bounded run watermark, handle API rate limits, compare IDs/statuses/period timestamps, and alert/queue discrepancies for safe repair. Reconciliation must not silently infer payment from a checkout session or overwrite newer state with stale data.

## Implemented Surface

- `backend/src/billing/polar.ts` uses the official `@polar-sh/sdk` pinned to the `2026-10` API, including checkout/customer sessions, customer-state reads, subscription update/cancel, refunds, and bounded paginated order/refund listing.
- `kilo.json` configures the project-scoped Polar production MCP endpoint. Reload Kilo to expose those MCP tools; this session used the official Polar CLI OAuth flow instead. No provider or deployment access token is stored in this repository.
- `backend/src/billing/routes.ts` exposes authenticated state, checkout, customer portal, plan change, scheduled cancellation, consent, and ad-placement endpoints; the public Polar webhook route verifies signature before event processing. Refund execution and reconciliation endpoints require a separate operator bearer key.
- `backend/src/billing/service.ts` associates Polar accounts with the verified internal UUID (`external_customer_id`), synchronizes provider state, and reconciles one selected customer plus that customer's orders/refunds. Reconciliation is bounded at 2,000 objects of each kind per request; it is operator-triggered, not a background schedule.
- `supabase/migrations/20261216150000_billing_entitlements_credits_ads.sql` adds the event inbox, external product mapping, account state, order/refund records, idempotent refund requests, RLS, and security-definer RPCs. No plan/product rows are seeded.
- Invalid webhook signatures return 403, oversized webhook bodies return 413, unsupported API versions return 400, and duplicate event IDs do not reapply state. Unknown SDK event types are acknowledged with 204 and no entitlement effect; they are not stored until their schema is explicitly supported.
- Past-due state removes paid entitlement immediately (fail-closed); scheduled cancellation remains active if Polar still reports the subscription. No grace period or refund policy is invented.
- `/api/v1/admin/billing/refunds` records an idempotent local refund intent before one Polar request. An ambiguous provider response is held as `unknown`; duplicate requests do not call Polar again. Reconcile provider refund events/status before attempting any new refund. Polar refund does not automatically revoke subscription benefits.

## Release Gates

- Owner supplies the final plan list, enabled Polar product/price IDs by environment, billing cadence/currency/tax settings, and the database `free_plan_id`/subscription proration settings. Without those rows checkout and paid entitlements fail closed.
- Owner supplies and approves past-due, downgrade, refund and credit-reversal policy. The service currently denies paid access on `past_due` and defaults cancellation to end-of-period; no grace or refund rules are populated.
- Verify the authenticated organization is `brintellio` (`33350112-7284-4c2f-ab98-5119c33b8c9b`), confirm production acceptance and default currency, and obtain owner-approved subscription name/price/cadence before creating a product. Create a production API token and webhook endpoint secret in the provider's secret manager; use only required API scopes. OAuth and provider-account inspection are still pending.
- Configure production `POLAR_BILLING_ENABLED=true`, `POLAR_ENVIRONMENT=production`, approved `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `PUBLIC_APP_URL`, Supabase server credentials, `billing_platform_settings.polar_enabled=true`, and approved mapping rows before use. Refund calls remain disabled until `POLAR_REFUNDS_ENABLED=true` and a dedicated 32+ character `BILLING_ADMIN_API_KEY` is installed.
- Reconciliation is operator-triggered through the admin endpoint. Configure a trusted scheduler/operator to invoke it, monitor webhook failures and Polar retries, review ambiguous refund intents, and add deployment-level rate limiting/WAF rules before activation.
- Run an end-to-end test in Polar sandbox before accepting production payments where the organization can provide a sandbox catalog. Production remains disabled by default; no live product, endpoint, or payment was created or touched.

## Required Automated Tests

- Invalid/missing/tampered signature returns 403 and produces no billing or entitlement mutation.
- Replayed `webhook-id` is idempotent; same event cannot duplicate synchronization, credit posting, or refund processing.
- Paid access is not granted by success URL, checkout-created/succeeded status alone, unverified body, or unpaid order.
- Failed payment/past-due, recovery, scheduled cancellation, cancellation reversal, final revocation, pause/resume, refund success/failure/partial refund, and disputes follow approved status policy.
- Upgrade/downgrade maps only approved product IDs and applies only the owner-selected proration behavior; duplicate/out-of-order events cannot regress state.
- Customer association is internal-user scoped; a caller cannot choose another customer's external ID or subscription.
- Customer portal session is scoped to the authenticated account and the organization token is never returned.
- Reconciliation handles pagination, missing/late/reordered events, provider API errors, duplicate rows, and safe discrepancy reporting.

## Official Sources Reviewed

- [Polar Checkout Sessions](https://polar.sh/docs/features/checkout/session)
- [Polar webhooks setup](https://polar.sh/docs/integrate/webhooks/endpoints)
- [Polar webhook delivery, signature validation, retries, and deduplication](https://polar.sh/docs/integrate/webhooks/delivery)
- [Polar webhook events and lifecycle ordering](https://polar.sh/docs/integrate/webhooks/events)
- [Polar customer state](https://polar.sh/docs/integrate/customer-state)
- [Polar subscription management](https://polar.sh/docs/features/subscriptions/manage)
- [Polar failed payments](https://polar.sh/docs/features/subscriptions/failed-payments)
- [Polar proration](https://polar.sh/docs/features/subscriptions/proration)
- [Polar refunds](https://polar.sh/docs/features/refunds)
- [Polar Customer Portal](https://polar.sh/docs/features/customer-portal/introduction)
- [Polar subscription list API](https://polar.sh/docs/api-reference/current/subscriptions/list-subscriptions)
- [Polar refund list API](https://polar.sh/docs/api-reference/current/refunds/list-refunds)
- [Polar customer state API](https://polar.sh/docs/api-reference/current/customers/get-customer-state-by-external-id)

Provider documentation is mutable. Recheck versions, event schemas, signature-secret generation mode, product configuration, and legal/tax terms before activation.
