# DB-01 • Database foundation

> Archived from bb733d0. See the [subsequent remote checks](tests/remote-d1-2026-12-16.md) and [current status](../../PROGRESS.md).

**CONDITIONAL GO** for continued application development on 2026-12-13. Remote validation is required before merge or pilot under the DB-01 handoff.

## Scope and implementation

This worktree began at d59b05c. It was advanced to the local documentation baseline 6f9b8e6 and the v0.3 draft was copied from the sibling Ordo worktree in f8b4bf1. No changes were made to the source worktree or any PoC. No deployments, remote database operations or cloud resource creation occurred.

| Milestone | Implementation |
|---|---|
| 8ef50e4, 3e3e771 | pnpm workspace, pinned Better Auth adapter and schema, modular Drizzle mappings, SQL migrations and catalog checks |
| f90820f | Native guarded batches, invitation redemption and session revocation |
| 61e5b1d | Synthetic four-store seed including owner, office, four managers, two multi-store employees, availability, shift revisions, attendance and approved lineage |
| 7986e59, 7814eea | 14 reference scenarios, history conflict protection, resource scope and concurrent clock-ins |
| 0f65687, 1b86fe7 | Availability coverage, publication swaps/cancellations, closing reconciliation, report access, Auth regression harness and parity checks |

Persistence coverage includes IAM-01–10, ORG, ELM-01–06, CTR, AVL-01–07, SCH-01–07, SHT, ATT-01–06, EXC, WRE, MCL-01–03, EXP-01–03, NTF and audit history. This tracks schema and database behavior. API, user interface and field acceptance remain separate work.

## Local results

Node 26.14.0, pnpm 12.26.0, TypeScript 7.0.2, Vitest 4.1.12, Drizzle 0.45.4, Better Auth 1.7.30. See [run instructions](../../packages/database/README.md).

| Check | Actual result |
|---|---|
| Frozen install | Passed |
| Workspace typecheck and build | Passed, ESM and declarations emitted |
| Built package and seed entry point imports | Passed |
| pnpm test | 30/30 passed in 5 workerd files, including all 14 ports |
| Python reference tests | 14/14 passed |
| Auth PoC compatibility run | 19/19 passed in 5 files with temporary synthetic principal linkage. Package tests independently exercise actual invitation activation and sign-in |
| Migration and mapping parity | Passed, 54 tables, 34 explicit indexes and 124 triggers. [Report](../../packages/database/SCHEMA-PARITY.md) and [ADR](../adr/0004-db-01-identity-and-history.md) |

## Remaining risks and next gates

1. Obtain approval for a disposable remote D1 environment. Reproduce migration and upgrade, changes() assertions, zero-row and late-error rollback, races, seals, lock behavior, large publication batches, CPU, latency, contention and restore. Prior PoC measurements apply only to their own schemas.
2. Require all domain writers to participate in organization versioning. The API must reauthorize active principals and scopes, validate networks, enforce idempotent replay, and include audit, notifications and all affected periods in each transaction. Test complete endpoint security, session handling, invitation issuance and recovery before pilot. No production credential migration was attempted.
3. Keep OD-01 through OD-15 open. In particular, verify month and day allocation, missing punches, deduction and rounding rules, self-approval, absent availability, grant templates, export reconciliation and retention. Snapshot checks depend on complete supplied period mappings and allocations. An approved source subset alone cannot prove that a report includes every required store.
4. The pinned PoC workerd pool emits a deprecation warning. Evaluate the successor Cloudflare Vitest plugin with the same regression suite before switching. No Excel dependency or production formula was introduced.
