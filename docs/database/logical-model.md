# Logical data model v0.2

See adjacent ERD PDF for the 36 core table candidates; this is not a physical schema. Additional tables below are proposed, not a fixed count.

| Module | Entities and relations |
|---|---|
| Identity | User belongs to Organization; optional EmployeeProfile and AdminProfile each unique per user. Admin has one template, per-key ALLOW/DENY overrides, and multiple store assignments or all-stores. Auth library manages account/session/verification; invitation and reset tokens are single-use. |
| Organization | Organization 1:N Store; Store 1:N StoreNetwork. Store: id, organization_id, name, optional legal_entity_name/address, status, timestamps. No LegalEntity, store timezone or configurable business-day start. |
| Workforce | EmployeeProfile: id, user_id, employment_status, color, hired_at, terminated_at, timestamps. EmployeeStoreAssignment links employee and store N:M; ContractHours belongs to employee, weekly_minutes, effective dates, optional monthly limit (proposal). No store contract allocation. |
| Scheduling | RecurringAvailability(employee, weekday, type, effective interval) and child windows; AvailabilityOverride(employee,date,type,note,actor) and child windows. ShiftTemplate(store,name optional,start/end local time,color,status,timestamps); no offset or sort_order. ScheduleTemplate and items capture employee/weekday/times. Shift(employee,store,optional template,start_at,end_at,note,creator). SchedulePublication(store,range,actor,time). |
| Attendance | AttendanceEvent(employee,store,type,occurred_at,network_id) immutable during retention. WorkSession(employee,store,optional shift/event references,effective start/end,status). AttendanceException(employee,store,optional session/shift,type,status). CorrectionRequest(employee,store,optional exception/session,requested times,reason,status,review details). |
| Calculation | WorkPolicy(store,meal deduction settings,effective dates,creator); WorkingTimeCalculation(session,policy version,gross/deduction/net seconds,calculated_at). |
| Closing | MonthlyClosing(store,year,month,status,submit/approve actor/time); MonthlyClosingSnapshot(closing,employee,gross/deduction/net seconds). Consolidated employee totals and contract baseline snapshots proposed. |
| System | Notification(user,type,payload,resource reference,read_at,created_at); PushSubscription(user,endpoint,keys,timestamps); AuditLog(org,actor,optional store,action,entity reference,before/after,reason,time). No secrets in audit. |

## Physical schema design backlog
- String IDs and stable ID sorting; choose generator. UTC instants, local dates/times in Europe/Paris; elapsed duration in integer seconds, contract/policy durations in integer minutes.
- Enforce same-organization FK relationships and unique employee/store and admin/store links. Unique override per admin/key, unique template/key. Non-overlapping effective date ranges and availability windows. Check enums and nonnegative durations.
- Proposed draft/published revision model: immutable published versions and explicit deletion handling, atomic publication across chosen interval. Validate overlap across stores and relevant published/draft states; do not expose draft changes.
- Proposed unique partial index for one OPEN work session per employee, idempotency key for mutations, atomic transition from prior OPEN to INCOMPLETE and new OPEN. Missing-both can exist without session; add explicit absence resolution so no fabricated events.
- Policy revisions, correction history and calculation versions; daily deduction allocation deterministic and capped at gross time. Month boundary, rounding, grace periods remain open.
- Proposed unique store/year/month closing identity, versioned immutable submission/approval snapshots; reject edits to locked periods, return/reopen with reason. Consolidated snapshot references approved store versions and employee contract versions once per employee.
- Notification persistence independent of push; evaluate outbox/retry and deduplication. Push subscription lifecycle and authorization checks on linked resources.
- D1 integration tests for concurrency, batch rollback, migration and restore. Do not assume interactive transactions or backup capability until validated.
