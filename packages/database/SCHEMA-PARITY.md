# DB-01 schema parity

Local verification on 2026-12-13 passed. Compare against [reference-schema.sql](../../docs/database/reference-schema.sql) using `pnpm --filter @ordo/database parity`.

| Catalog object | v0.3 | Migrated | Explanation |
|---|---:|---:|---|
| Application tables, all STRICT | 47 | 47 | Only users differs |
| Better Auth tables | 0 | 7 | Original df7772b migration |
| Explicit indexes | 28 | 34 | Four Auth indexes plus two integration indexes |
| CHECK expressions | 104 | 105 | ACTIVE requires a linked Auth identity |
| Foreign keys, composite counted once | 138 | 140 | Auth user and invitation links |
| Triggers | 85 | 124 | 11 identity/assertion and 28 history/scope/closing additions |

Counts exclude D1 internals, migration bookkeeping and SQLite autoindexes. The original unique username guarantee moves to the Auth login with case-insensitive comparison. Both the Auth model file and migration were compared byte-for-byte with the PoC. See [ADR 0004](../../docs/adr/0004-db-01-identity-and-history.md) for each deviation.

## Verification evidence

* SQLite 3.54.1 loaded the reference and migration chain independently. The parity script compares complete catalog DDL for every reference table, explicit index and trigger after the two expected users substitutions. It pins the Auth migration SHA-256. SQLite integrity_check returned ok and foreign_key_check returned zero rows. The generated Drizzle modules matched the checked-in files.
* workerd applied the four files to empty D1, then separately upgraded a synthetic 0000 database with an existing Auth user. Reapplying via the ledger preserved the user. quick_check returned ok and foreign_key_check returned zero rows on fresh and seeded databases. The D1 binding rejected integrity_check with SQLITE_AUTH, so full integrity_check ran in standalone SQLite only.
* workerd checked all 54 Drizzle column lists, SQL types, nullability, FK target resolution, STRICT count, trigger count, explicit index count and the single-OPEN predicate. Reference tests exercise constraints including cyclic revision ownership, seal behavior, publication overlap, raw event immutability and cross-period locking.
* Typed Drizzle inserts/updates loaded the synthetic seed in a batch. Critical guarded operations used native prepared statements. A zero-row UPDATE alone allowed the batch to commit. An immediate changes() assertion forced rollback. Two racing writers committed once. Ten concurrent IN attempts at the same version produced one event, one session and one audit entry.

The checks cover local persistence behavior. They do not establish remote limits, production upgrade safety, complete authorization across future endpoints or approved operational policies.
