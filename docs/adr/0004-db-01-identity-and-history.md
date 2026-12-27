# ADR 0004 — DB-01 identity, history and D1 writes

Accepted for local development, 2026-12-13. See the [disposable D1 test record](../database/tests/remote-d1-2026-12-16.md) for subsequent verification and remaining limits.

## Sources and ownership

The product repository supplies v0.3. The Authentication PoC at df7772b supplies the seven Better Auth models, exact 0000 migration and SQLite adapter map. Database PoC fc9a461 supplies the D1 batch and race test patterns. The Excel PoC's snapshot reader informed the single-statement grant check. Its bearer-token scheme, contract formula and minute-based accounting are outside this package.

## Differences from reference-schema.sql

* 0000 retains Better Auth IDs and model names. The application does not issue passwords in a second table. Only Better Auth account.password stores the credential hash. Its credential accountId equals userId. Login uses user.username, normalized on redemption, with a supplementary unique NOCASE index preserving the reference collision rule. An additional partial unique index and triggers protect credential identity. The PoC rate limiter, verification, invitation, session and MFA storage stay intact.
* 0001 omits connection-level PRAGMA foreign_keys. D1 enforces foreign keys and SQLite callers must enable them. All application tables remain STRICT. In users, replace username and its uniqueness constraint with a unique nullable invitation_id FK, add an FK on unique auth_user_id and require a link for ACTIVE. Invited identities may have no login. Display name is an application label. users.status governs Ordo access. A Better Auth ban independently vetoes access. Library roles never grant store permissions.
* 0002 requires invitation linkage on activation, guards session creation, prevents account reassignment, and revokes sessions on disablement, employee termination and ban changes. Bans invalidate previously read organization versions. Invitation issuance and administration remain privileged API responsibilities. The database adapter alone is insufficient for route security. Disable public signup, email-based paths, impersonation and session cookie caching. Retain rate limits, origin checks and MFA controls.
* In 0002 a successful assertion deletes itself with an AFTER INSERT trigger. No global assertion cleanup is needed. The version precondition and each required single-row change fail inside a native D1 batch through CHECK(ok=1). The changes() assertion must immediately follow the relevant DML. It observes the top-level change count even with triggers in local workerd. Remote parity is required.
* 0003 adds insert conflict guards. In local SQLite, INSERT OR REPLACE overwrote an audit row despite the reference DELETE trigger. Protect primary, alternate and partial unique keys on all 20 tables with delete guards. Writers must avoid REPLACE, including UPDATE OR REPLACE. These protections cover application writes, not arbitrary privileged SQL. Additional triggers check same-organization shift/exception relationships, protect exception ownership and require a recorded reason to reopen a closing.
* SQL migrations own DDL, including STRICT, triggers, collation and partial indexes. Drizzle maps the application tables from the migrated SQLite catalog. Keep the Auth module identical to the PoC. Extra identity indexes and triggers live only in migrations. Never use schema push to replace this catalog.

## Consequences

Synthetic upgrades begin at the Auth schema. Existing installations must be checked for case collisions, duplicate credentials, unlinked users and existing sessions before any cutover. There is no approved live migration or automatic linking by username. Existing data must never be silently merged.

The organization counter serializes participating mutations. Any independent writer bypassing it can invalidate validation reads. On conflict reload from the primary, reauthorize and revalidate before a bounded safe retry. No service should expose the raw statement builders to clients. Pending OD-01 through OD-15 remain open. The report.read key denotes the tested operation only and grants nobody a default permission.
