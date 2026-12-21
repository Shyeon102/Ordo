# @ordo/database

Ordo's D1 persistence package. Commands below run from the repository root with Node 26, pnpm 12.26.0 and Python 3 with SQLite 3.37 or newer.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm --filter @ordo/database parity
python3 docs/database/tests/test_reference_schema.py
```

The build emits ESM and declarations to dist. Tests use an isolated, reset local workerd D1 binding. They apply all migrations with Cloudflare's migration reader. No Cloudflare account or credentials are needed. To load a disposable migrated local binding, import `seed` from `@ordo/database/seed` and call `await seed(env.DB)`. The fixture uses short deterministic IDs, reserved network ranges, invalid email domains and no credentials. A repeated load rejects atomically.

For an optional compatibility run, supply the installed api-auth directory at df7772b.

```sh
python3 packages/database/scripts/auth-suite.py /path/to/ordo-auth-poc/api-auth
```

This runs the legacy HTTP tests in a temporary copy using the package migration chain and replaces only the database fixture/configuration. The legacy API lacks Ordo provisioning, so that fixture links synthetic principals automatically. Never install that test trigger in application migrations.

## Integration contract

* Apply SQL files in numeric order through a migration ledger. Use the native D1 migration parser, preserving full trigger bodies. After reviewing new SQL, run `python3 packages/database/scripts/schema.py`, inspect generated changes, update parity expectations and rerun checks. The generator targets the v0.3 STRICT table layout and one-line CHECK expressions.
* Import typed tables and `createAuthAdapter` from `@ordo/database`. Pass a D1 binding to the adapter. Only a server may issue invitations and call `activateInvitation`. Rate-limit redemption before expensive hashing. Use an authenticated session and recheck current permissions and store scope at each operation.
* Call `readVersion` before primary reads for validation. Supply that version to `guardedWrite` together with bound native statements, audit and outbox writes. Include `requireChange(db)` immediately after each conditional mutation expecting one row. Never use parameterized Drizzle raw batch statements. The typed seed batch and native guarded batches are separate code paths.
* `availabilityCoverage` evaluates one already resolved local-day range. UNSET and INVALID require caller handling. `publishDrafts` takes validated drafts and a new publication in the same guarded batch. Validate full scope, local dates, active membership and availability before calling it.
* `assertClosingTotals` checks linked completed sessions, current calculation revisions and aggregate equality before sealing. Callers must establish complete period links, allocation policy and expected population. `currentReport` reads a sealed report by authenticated Auth ID and checks live access to every source. Report creation must separately validate the requested store set and reconcile source totals.
* All new domain IDs should be UUIDv7. Preserve library IDs. Use epoch milliseconds for instants, Europe/Paris calendar dates, local minutes and elapsed seconds.

See the [parity report](SCHEMA-PARITY.md), [ADR](../../docs/adr/0004-db-01-identity-and-history.md) and [verification record](../../PROGRESS.md).
