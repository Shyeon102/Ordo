# Development roadmap — 2026-12-13

## Before field visit
1. Integrate v0.2 baseline (this package).
2. Run PoCs independently in worktrees: auth, D1, Web Push, Excel. Preserve working network PoC. Cloud deployment/resources require approval.
3. Database Schema Design: field types, constraints, indexes, migration, atomicity, revisions; use logical model and keep unresolved policies configurable.
4. API Contract Design: versioned routes, Zod request/response schemas, permission/store scope, errors, idempotency, pagination, optimistic concurrency. Start UX flow design in parallel, not dependent on final Excel template.
5. UX/UI: employee mobile IN/OUT, schedule, availability, correction, notifications; manager schedule, employee admin, attendance review, policy, closing; office review and export; owner permissions.
6. Begin implementation in synthetic dev/test environments: foundation IAM/org/workforce, scheduling and attendance, calculations and closing, notifications/export. Auth deployed benchmark reported; production plan and integration security still gated.

## Field visit (approximately one week later; timing user-provided, not scheduled)
- All four stores: Wi-Fi vs cellular, iOS/Android, IPv4/IPv6, Private Relay/VPN, shared/dynamic IP, reconnect, direct API denial. Record only necessary network data privately.
- Inspect actual Excel formulas/format, rounding, month/contract boundaries and meal deductions, absence vs missing punches. Obtain synthetic or redacted examples only.
- Manager feedback: schedule editing, publication, recurring windows, colors, correction workflow, closing, grace periods; confirm C/D templates.
- Record results and adjust only affected modules, requirements and tests. No production cutover before field tests, privacy/legal review, backup restore and approved security tests.

## Agent workflow
One task per worktree/session; commit checkpoints and PROGRESS.md. Shared contracts/migrations coordinated. Run typecheck, unit/integration tests and build, document actual results. Never assume queued tests passed. No production deployments or real data without approval.

## v0.3 checkpoint
Physical reference SQL, constraints, indexes, transactions and local tests prepared. Execute DB-01 handoff next; API contract design may start from the logical schema in parallel, with shared changes reviewed. Network/auth/db/excel PoCs reported; Web Push pending.


## 2026-12-14 · v0.4.1

[Foundation 작업 순서](foundation.md)와 [검증 결과](../../PROGRESS.md)를 우선한다. API-00 공통 계층과 DB-01의 로컬 검증을 마쳤다. DB-01 통합 이후 WEB-00을 진행하고 API-01에서 합성 계정의 첫 로그인 흐름을 연결한다. 기존 로드맵의 단계는 초기 계획이다.
