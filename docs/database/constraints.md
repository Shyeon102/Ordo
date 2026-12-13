# Integrity and implementation responsibilities

Status: candidate, not production-certified. Preserve requirement IDs in product documents.

| Domain | SQL reference | Application / integration gate |
|---|---|---|
| IAM/ORG | Scoped composite FKs, uniqueness, enums | Default deny, active account/employee/store, template + overrides and scope, actual Better Auth ID mapping and revocation; no privilege escalation; validate CIDR and ambiguous networks. |
| ELM/CTR | Unique store membership, non-overlapping validity intervals, immutable values | Global termination and session revocation; one effective contract version; unknown reference is NULL, not zero. No store-specific contract. |
| AVL | Unique date override, non-overlapping windows, windows require PARTIAL | Atomic parent + children replacement; PARTIAL requires at least one window, other types zero; verify local date/DST and full interval coverage. Missing availability default remains OD-10. |
| SCH | Revision ownership FK, template store match, immutable revisions, published overlap trigger | Check membership, active staff, availability and effective draft conflicts across stores; CAS on publication; preserve old published revision until commit. Publication seal and items must match current pointers; tombstones on deletion. |
| ATT | Unique OPEN per employee, raw event immutability, event/store/employee/type checks | Idempotency hash and replay, validate network server-side, confirmation must identify prior session and revision; never turn a duplicate click into a new shift; use guarded batch for all writes. No fabricated OUT. |
| EXC | Request/exception/session scope checks, immutable corrections | Verify exception/shift ownership and lifecycle, reject competing approvals, avoid self-approval until OD-08 resolved; absence resolution separate from work. |
| WRE | Policy intervals, immutable calculations, nonnegative net, policy/session scope | Pure deterministic function; daily deductions by store/date, policy selection and revision validation; rounding, allocation and minimum thresholds unresolved. |
| MCL | Period links, locks for existing linked sessions, sealed snapshot inserts, immutable prior rows | Populate all affected period links in same transaction; validate old/new periods even for new events and exceptions without sessions; validate snapshot completeness/lineage; authorized two-stage transition and reopening. |
| EXP | Immutable sealed report and approved source version links | Check all requested store access again, complete approved store set, recompute reconciliation once; read frozen references and store rows, never live contract or employee data. |
| NTF | Unique recipient dedupe key, unique endpoint, outbox dedupe | Subscription ownership/account switching, global preference at delivery, reauthorize resource; retry lease, redact sensitive details. |

## Limits of the SQL draft
- Composite FKs enforce organization membership but do not themselves authorize an actor. Some same-organization resource relationships and transitions still require the explicit service checks above. No production code may bypass the service write protocol.
- `work_session_periods` maps sessions to affected monthly periods, not a decision on how to split midnight/month-crossing durations. `monthly_closing_calculation_items` records allocated amounts and calculation lineage after the policy is chosen. Missing-both and pending correction requests require explicit period checks independent of session mapping. SQL locks alone do not guarantee complete allocation.
- Seals must be created only after all children and aggregates are validated in the same batch. SQL alone does not establish snapshot completeness or permissions. Reopening does not unseal old revisions.
- History triggers prohibit ordinary UPDATE/DELETE, not lawful retention deletion forever. A restricted, separately approved maintenance migration and retention/anonymization design are required before production (OD-06). Avoid copying secrets or unnecessary personal fields into audit records.
- Effective-date policy and contract values are append-only, with one-time closing of an open interval. Historical correction/backdated replacement requires explicit versioning design, not silent edits.
- SQLite STRICT, trigger syntax, cyclic FK creation and migration tooling must pass actual D1/workerd tests. No claim of remote validation for this specific schema.
