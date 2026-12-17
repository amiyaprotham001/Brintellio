# Application Credit Ledger

**Status:** Atomic application-credit ledger implemented; usable grants/balances remain disabled until the owner approves units and allocations. No plan grant, price, or spendable balance is seeded.

## Important Separation

The existing `ai_usage_budgets` and `ai_usage_reservations` in `supabase/migrations/20261215180000_ai_gateway_and_usage.sql` track estimated/actual platform provider cost in integer USD micros and constrain backend provider spend. They are not purchased application credits, user-visible plan allowances, or a reusable credit ledger. Keep provider cost accounting separate from application usage units.

Polar meters and meter balances are also not Brintellio authorization. Polar's official customer-state documentation explicitly notes that Polar does not block application usage. Every request must pass Brintellio's own atomic quota/credit checks before costly work begins.

## Owner Inputs Required

- Unit definition (for example, one credit per an explicitly named operation) and exact cost/consumption formula by feature/model.
- Which approved plans receive included credits, amounts, cadence, grant date, and period/time-zone boundary.
- Whether purchased/top-up credits exist; if so, approved price, currency, minimum/maximum, tax treatment, and Polar product/meter mapping.
- Expiry, rollover, refund, chargeback, cancellation, downgrade, account deletion, transfer, and workspace-sharing rules.
- Reservation timeout/lease policy, how ambiguous provider outcomes are resolved, and support/admin adjustment authorization.
- Whether credits may ever be negative or overdrafted. Safe default is no overdraft and no service execution without a successful reservation.

## Implemented Ledger Invariants

- `credit_ledger_entries` is append-only; update/delete triggers reject mutation and direct client/service-role DML is revoked. Ledger operations run through security-definer RPCs; `credit_accounts` is a derived projection.
- Grants, reservations, settlements/releases, reversals, and projection reconciliation use signed integer units and idempotency keys unique per account/scope/unit. Provider-cost USD micros and Polar meters are separate systems.
- Reservation locks the account balance in one transaction. Concurrent requests cannot spend the same units twice. Settlement cannot exceed the reservation, releases unused units, and is terminal/idempotent; release-versus-settle races serialize on the reservation row.
- Reversal writes a compensating entry, is bounded by the original eligible grant/settlement, and cannot make available/spent balances negative. Provider refund events are idempotently recorded separately; Polar cash refunds do not automatically mint/reverse application credits without an approved mapping/policy.
- Reconciliation recomputes available/reserved/spent projections from ledger/reservation rows and repairs projections only; it never mints credits.
- Ledger entries retain only account UUID, unit, operation/reference IDs, and integer deltas; do not put user content, payment credentials, or raw webhook payloads in `source_ref`. Account-deletion retention/pseudonymization duration still requires owner/legal approval; the append-only ledger intentionally has no cascading user FK.

## Transactional Operations

1. **Grant:** `grant_usage_credits` atomically creates the account projection and adds a positive grant entry. It has no public route and must only be invoked by trusted server code after a verified, owner-approved grant rule.
2. **Reserve:** `reserve_usage_credits` checks owner/workspace scope, locks the account, rejects insufficient balance, appends a negative reservation entry, and returns the reservation ID.
3. **Settle/release:** `settle_usage_credits` records actual consumption and releases unused units; `release_usage_credits` restores all reserved units after a failed operation.
4. **Refund/reversal:** `reverse_usage_credits` writes an idempotent compensating entry tied to the original grant or settlement, within its remaining reversible amount.
5. **Reconcile:** `reconcile_usage_credit_account` rebuilds available/reserved/spent projections without minting balances. Admin-triggered Polar reconciliation remains separate from application-credit reconciliation.

## Test Matrix Required

- Two or more concurrent reservations competing for the last credits: at most one succeeds; balances never go negative.
- Same idempotency key concurrently submitted and retried after timeout: one reservation/posting only.
- Settlement duplicate, release/settlement race, expired lease, worker crash, ambiguous provider result, and over-reservation final usage.
- Duplicate Polar refund event, partial then full refund, failed/canceled refund, duplicate internal reversal, and reversal above eligible amount.
- Reconciliation repairs neither missing payment proof nor invalid plan grants; discrepancies are durable and reviewable.
- Provider usage meter exhausted or inconsistent: application ledger still prevents overspend.

PGlite integration tests cover concurrent double-spend attempts, idempotent grant/reserve/settle/release/reversal, negative/over-reservation rejection, append-only enforcement, and projection reconciliation. No plan credit grant values exist, so `reserve_usage_credits` correctly returns insufficient balance until trusted server code posts an approved grant. Do not substitute Polar metered credits, AI cost micros, or invented monthly quotas.
