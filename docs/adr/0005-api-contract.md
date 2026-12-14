# ADR 0005 — Application API contract and integration boundary

Date: 2026-12-13. Status: proposed implementation baseline (v0.4); DB-01 local checks complete, remote verification pending.

Use Hono REST `/api/v1` for application operations; map actual Better Auth native routes under `/api/auth/*`. Share Zod DTOs/types and OpenAPI parity, never expose DB rows or credentials. Error codes stable and translated in client. All private APIs no-store. Authorize active identity, capability and store scope on each request, including replay/download; employee and admin scopes separate. Conservative all-target-scope rule for employee-global mutations and non-self review pending field/owner policy.

Use resource/range ETags + internal guarded organization writes; 428 missing, 412 stale, 409 state conflict. Designated mutations require idempotency key. No fabricated clock times, forced checkout, draft exposure or edits to sealed snapshots. Use existing reference SQL without changes in this package; reconcile actual auth/schema mapping with DB owner before generation or integration. All unresolved OD policies explicitly blocked from production or represented as pending. OpenAPI is a structural candidate, not implemented endpoints.

Web Push PoC selected WebCrypto/VAPID for pilot; actual phone notification currently not received despite inbox record. Keep in-app notification/outbox independent. No native application or Firebase SDK introduced. Production device, security, plan/load and field gates remain. No billing action or cloud deployment authorized by this ADR.

## 2026-12-14 local implementation update

The integrated draft reserves ADR 0004 for DB-01. The owner selected username entry at redemption, deferred administrator MFA and recovery codes beyond MVP, and included inclusive availability ranges and pre-publication server checks. See [the decision record](../design/MVP_REVISION.md).

Use DB-01 activation constraints for the invitation facade. The shared invite flow proposes the same username entry for invited admin-only accounts. Previously registered accounts retain their login. A null username represents an unactivated identity. Never synthesize a login when creating employment records.

Use one range mutation and the matching collection ETag for all selected days. A successful read-only publication check returns an opaque proof tied to the validated actor, tenant, store, range and version. Require it on publication so a direct API caller must pass the same preflight. The service must authenticate the proof and repeat checks in the guarded write. A stale proof triggers a fresh read and check. No additional migration is assumed. The routes and proof are contract proposals awaiting API-02 implementation and concurrency tests.
