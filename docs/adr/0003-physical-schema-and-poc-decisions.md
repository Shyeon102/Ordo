# ADR 0003 — Physical schema baseline and PoC decisions

Date: 2026-12-13. Status: accepted technology direction; reference SQL candidate; production conditional.

Use Hono, Better Auth, scrypt at verified parameters, D1 + Drizzle with native prepared statements where needed, XlsxFlow 1.2.1 candidate pinned for pilot (license/maintenance review pending). Auth and DB PoCs support development adoption; CPU/recovery/scale gates remain. Workers Paid is recommended for production, not purchased or approved by this package. Web Push remains conditional. No separate export server now.

Physical choices: UUIDv7 app-owned IDs, INTEGER epoch ms, seconds for elapsed durations, minutes for clock and policy; exclusive effective end dates. Composite tenant FKs; strict typing candidate; unique partial OPEN index; immutable history; draft/published pointers; sealed closing/report versions; explicit period links and calculation lineage; global org write version with assertion rows for atomic guarded writes; durable notification outbox. Auth library tables not re-created without source. These are engineering choices under delegated design authority, subject to workerd/D1 validation; do not silently treat pending operational rules as fixed.

SQL is reference only. Local SQLite tests passed; see docs/database/tests/results.txt. Real Drizzle implementation and deployed parity not yet performed. No cloud resources were touched.
