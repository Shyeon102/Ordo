# Atomic write protocol — D1 reference

Source evidence: user-reported db-poc commit fc9a461, 19/19 workerd tests, 320 concurrent IN requests, native/typed batch rollback. Zero-row UPDATE does not abort; Drizzle 0.45.4 parameterized raw batch failed. Use bound native D1 statements for critical batches and verified typed Drizzle operations elsewhere. Never concatenate untrusted SQL.

## Guarded write protocol (candidate, must test remotely)

All domain writes that can affect authorization, schedules, attendance, policies, periods, or closing share an organization version. Initial version row is created by organization insert trigger. Read version **before** reading state for validation; use consistent primary reads. All relevant writers must participate. A stale validation read cannot commit if another writer bumps version. The coarse org-wide counter is intentional for the initial four-store deployment; measure contention and retry rates. Authentication account-state writes must participate through the integration adapter where relevant; never treat cached session claims as authorization truth.

Example sequence in one D1 native batch (parameterized placeholders; not literal production code):

```sql
INSERT INTO transaction_assertions(id,ok)
VALUES (?,COALESCE((SELECT version=? FROM organization_write_versions WHERE organization_id=?),0));
-- Additional state assertions with COALESCE((SELECT ...),0) or EXISTS(...).
-- Mutation statements, audit and durable notification rows.
UPDATE organization_write_versions SET version=version+1 WHERE organization_id=?;
DELETE FROM transaction_assertions WHERE id=?;
```

Use unique assertion IDs. CHECK(ok=1) failure causes a statement error; require the batch to roll back entirely. No assertion rows should persist after success. Missing version row fails closed. Validate this exact pattern in D1, including injected errors, stale versions, missing rows and simultaneous mutations. Local tests only exercise SQLite transactions with explicit rollback. Never assume a post-commit row-count check can undo changes. On conflict, reload state, revalidate permissions and preconditions, retry only bounded safe operations; otherwise return 409. An idempotency lookup must re-check identity and permission before returning prior response. Same key + different canonical request hash -> conflict. TTL must cover client retry window; actual TTL pending design.

## Operations

| Operation | Guard / atomic work |
|---|---|
| New IN | Assert active user, employee, membership, store and validated network. If prior OPEN exists, require explicit expected prior ID/revision confirmation; assert it still matches. Transition to INCOMPLETE, add exception, new immutable IN, new OPEN, all relevant period links, audit, notification and idempotent result. No synthesized OUT. |
| OUT | Assert expected OPEN ID/revision and same store; insert raw OUT, update effective time/session revision, ensure all old/new periods unlocked, calculate or mark pending, add audit/idempotency. Missing-IN OUT workflow remains OD-07; do not fabricate. |
| Correct | Assert pending request/version, scope and non-self approval policy, period locks, original/effective times. Append correction, update session revision, append calculation versions and replace period links as appropriate, resolve exception, update request, audit and notify atomically. |
| Availability | Validate complete windows and effective intervals; replace parent/children atomically, audit, report conflicts with published schedule without modifying it. |
| Publish | Guard org version and expected draft pointers, validate full resulting published schedule including unchanged days and other stores. Insert publication and items (include CANCELLED revisions); clear affected published pointers first for swaps, set replacement pointers and clear drafts, seal publication, audit and notify. No intermediate state visible outside successful batch. Changes of start-local-date/store are cancel + new shift. |
| Submit closing | Guard all affected sessions, period links, pending calculations/exceptions, authorized submitter, OPEN state and agreed operational rules; insert revision, calculation allocations and aggregate snapshots, reconcile, seal, point closing at revision and set SUBMITTED. |
| Approve/return/reopen | Assert current revision/state and permission. Approve without edits; return/reopen records reason and releases locks by OPEN state. Never mutate sealed children. Re-submission creates new revision. |
| Consolidated report | Assert every in-scope month/store has current approved sealed revision. Store their IDs; freeze employee names, totals, contract reference inputs and formula version once per employee. Reconcile sources and seal. Export only sealed report ID with current authorization; prior report can be explicitly marked historical after reopen; never silently mix revised/old months. |
| Push | Claim outbox item with lease/token, re-check account/subscription/preference, send outside transaction, update conditionally with token. At-least-once, not exactly-once delivery. Persist in-app notice independently. |

External network calls never inside database batch. Keep expensive pure computation outside guarded write, then verify unchanged version before commit. Large report/publication batches need measured D1 statement/parameter limits; if too large, use staged draft generation with atomic seal/pointer switch and explicit cleanup, never split a visible transaction without a safe protocol.
