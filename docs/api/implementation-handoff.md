# Orca handoff — API-00 / API-01

The v0.4 API contract is a design candidate. Do not replace DB-01's ongoing worktree with the archive. Copy docs/api and ADR changes via a separate branch, then review and merge. Existing database schema and migrations are owned by DB-01. Do not run production deployment or actual employee data/push sends without approval.

## API-00: contract and HTTP foundation (can start while DB-01 runs)
1. Read AGENTS.md, product requirements + OD-01–15, docs/database/transactions.md, docs/api/conventions.md, workflows.md, errors.md, endpoints.md, openapi.json. Inspect actual auth-poc migration/routes and db-poc source; align session cookie name, login/logout contract, invite/reset token semantics and version type. No parallel auth store. Resolve the intentionally marked OpenAPI auth cookie placeholder. No public bootstrap.
2. Create `packages/contracts/src/{common,identity,organization,workforce,scheduling,attendance,calculation,closing,system}`. Define Zod DTOs and inferred TS types; strict request validation, explicit nullable and optional fields. Generate or reconcile OpenAPI output and check parity; no duplicate handwritten competing DTOs. Add typed error code catalog and client error parser. Use proposed OpenAPI routes, not 107 empty route stubs returning success. Register only implemented endpoints, otherwise explicit not implemented / 404, documented status. Keep API architecture independent of actual database tables.
3. In apps/api establish Hono middleware order: request ID, safe logging, no-store, content type/body bounds, Origin/CSRF, authenticated session adapter, scoped authorization, validation, service call, safe error mapping. No public data through SPA fallback. In apps/web establish typed API client, cookies, error parsing, ETag and idempotency handling; no private API caching. Synthetic contract fixtures for UX and tests. Do not implement production business defaults from examples.
4. Add contract tests for success/error schema, route parameter validation, no unauthorized resource leakage, stale/absent precondition, unknown fields, idempotency. Test auth mapping against actual adapter. Confirm DB-01 parity and document required schema changes via ADR; no unilateral migration changes.
5. Commit, report actual typecheck/tests/build, known gaps and endpoint status. Keep PROGRESS.md. Mark authentication placeholder resolved only after verification.

## API-01 and subsequent vertical slices
| Task | Module | Dependency |
|---|---|---|
| API-01 | IAM/ORG + workforce, `/me`, invite/activation | DB-01, API-00, auth-poc |
| API-02 | availability + templates + scheduling | API-01, guarded write adapter |
| API-03 | attendance + exceptions + correction | API-01, API-02 published read, DB guarded write |
| API-04 | work policies + calculation + hours | API-03, approved or explicit test-only policy |
| API-05 | closing + reports/export | API-04, policy decisions before final output |
| API-06 | notifications/inbox + push/outbox | API-00/01; event producer contracts coordinated; device gate |

API-02 and API-03 may start with shared typed interfaces and synthetic fixtures before full upstream implementation, but merge/integration follow dependency order. API-06 inbox/outbox can run parallel; actual push receipt currently unresolved. Cross-module atomic writes use service transaction boundary, not chained HTTP requests. Shared contract owner coordinates changes; no agent duplicates a service or edits a shared migration independently.

## Minimum API acceptance plan (not executed)
- AC-01–05: unauthenticated, inactive and cross-tenant/store attempts; dual role; template deny; invite expiry/replay; session revocation and first-login CSRF.
- AC-06–11/28: seven-day availability, disjoint windows, overrides, unset policy, concurrent overlapping shifts, stale publication ETag, deletion/republication, no draft leak, cross-midnight/DST.
- AC-12–14/29: network check advisory vs direct mutation, same-key replay, different-key double tap, previous-session confirmation race, failed batch rollback incl exception/audit/outbox, wrong store, missing IN, timeout recovery, raw event immutability.
- AC-15–22: actual elapsed time independent of shift, pending policy, correction with/without original event, non-self, coworker read scope, contract versioning, no hidden data, recalculation/period links and zero deduction.
- AC-23/24/30: submit vs concurrent correction, stale revision, distinct reviewer, return/reopen and old snapshot immutable, source completeness, current access on old exports, store-only no contract reference, Excel totals match snapshot.
- AC-25/26/31: notification persists with push off/failure, account switch/revocation, invalid endpoint, retry dedupe, 3 languages, no real phone send in tests. Actual device receipt required separately.
- AC-27: approved disposable remote D1 guard/rollback tests, intended load + CPU, EU/privacy/recovery gates. No live operation before explicit production approval.

## Exit criteria
Reviewed contract + actual schema mapping, version/permission decisions documented, tests run and results recorded, no fabricated production policy or auth route. API-00 is not proof that domain endpoints exist. Later endpoints may change after field feedback; update contracts and tests together, coordinate breaking changes.
