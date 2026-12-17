# Security Remediation Register

Audit reference: `docs/backend/56-security-audit.md`  
Privacy reference: `docs/backend/57-privacy-and-retention.md`  
Review date: 2026-12-17

| ID | Severity | Issue | Status | Required action / verification |
|---|---|---|---|---|
| SEC-01 | High | No account deletion workflow; direct Auth deletion can strand private objects and leave job/ledger records | Open; release gate | Obtain owner/privacy approval of deletion and financial retention semantics. Implement staged, idempotent deletion and local integration tests for Storage, derivatives, jobs, and retained/de-identified records. |
| SEC-02 | Medium | Uploaded but unfinalized private objects have no reconciliation/deletion consumer | Open; before enabling uploads | Add stale-pending reconciliation and registered idempotent delete worker. Test stale assets both with and without Storage objects in PGlite. |
| SEC-03 | Medium | Authenticated `create_storage_asset` RPC has byte quota but no row-count/rate admission limit | Open; conditional on migration/quota deployment | Add database-side pending/asset/job count caps and cleanup; test repeated 1-byte reservations and recovery locally. |
| SEC-04 | Medium | No shared short-window API or AI concurrency limits in repository | Open; ingress state unknown, AI gated | Add approved edge limits and shared per-actor/workspace burst/concurrency budgets. Test multiple local app instances with mocked verifier/provider. |
| SEC-05 | Medium | No age-based purge for user-derived content or AI recovery result JSON | Open; privacy policy decision required | Approve per-data-class retention, implement bounded purge and backup/vendor rules, and test expired/non-expired rows plus idempotency locally. |
| SEC-06 | Low | PDF signature prefix check accepts truncated content as preliminary MIME match | Open pre-enable gate | Add format-aware validation, isolated bounded parsers, and malformed fixture tests before registering processing handlers. |
| SEC-07 | Low | Prompt-injection defense relies partly on model instruction | Conditional; AI executor not wired | Keep authorization outside model, structurally isolate source data, and run approved adversarial staging evaluation before enabling a provider. |
| SEC-08 | Informational | Dependency advisory status not queried | Unverified | Attach approved SCA/advisory scan for both lockfiles; no dependency upgrades were performed. |
| FIX-01 | Medium (remediated locally) | Upload route buffered bytes before validating capability and had no read deadline | Fixed in `backend/src/storage/routes.ts` and `backend/src/storage/service.ts` | Added grant/asset/expected-size preflight before body consumption and a 60-second bounded reader timeout. `backend/tests/unit/storage.test.ts` verifies invalid grant and size mismatch do not read the body, and stalled streams are cancelled. |

## Release Decision

**NOT PASS.** SEC-01 High is unresolved. SEC-02 through SEC-05 are additional open medium-severity issues. Storage processing, AI/BYOK, and public registration must remain gated until their relevant conditions and controls are verified. This register does not authorize hosted migration, production changes, dependency upgrades, or activation of paid providers.
