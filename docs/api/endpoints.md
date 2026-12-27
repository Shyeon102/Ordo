# API endpoint catalog — v0.4 draft

All routes relative to `/api/v1`. Auth native routes are separately mapped from the actual auth PoC. Request/response DTO details and status codes: `openapi.json`. All operations also apply `conventions.md` and `workflows.md`. Requirement tags include policy dependencies; they are not test or implementation results.

## Infrastructure

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /health` | public | OBS-01 MNT-01 | - → health status | — |

## Identity

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /me` | active self | IAM-01 IAM-07 IAM-09 | - → Me | — |
| `PATCH /me/preferences` | active self | NTF-04 | ProfileInput → Me | — |
| `GET /permission-catalog` | super admin | IAM-02 IAM-03 | - → PermissionCatalog | — |
| `GET /permission-templates` | super admin | IAM-02 IAM-05 | - → Template[] | — |
| `POST /permission-templates` | super admin | IAM-02 | TemplateInput → Template | Idempotency-Key |
| `GET /permission-templates/{templateId}` | super admin | IAM-02 | - → Template | — |
| `PUT /permission-templates/{templateId}` | super admin | IAM-02 IAM-05 | TemplateReplace → Template | If-Match |
| `GET /users/{userId}/admin` | super admin | IAM-02 IAM-04 | - → Admin | — |
| `PUT /users/{userId}/admin` | super admin | IAM-01 IAM-03 IAM-04 IAM-05 | AdminInput → Admin | If-Match |
| `POST /users/{userId}/admin` | super admin | IAM-01 IAM-02 | AdminInput → Admin | Idempotency-Key |
| `POST /admin-users` | super admin | IAM-01 IAM-02 IAM-06 | AdminUserCreate → Admin | Idempotency-Key |
| `GET /admin-users` | super admin | IAM-02 IAM-04 | - → AdminUser[] | — |
| `POST /users/{userId}/invitations` | super admin or employee.invite + all target scopes | ELM-01 ELM-02 | - → LinkIssued | — |
| `POST /invitations/redeem` | public one-time token | IAM-07 ELM-02 | RedeemInvite → Ack | — |
| `POST /users/{userId}/password-resets` | super admin or employee.reset_password + all target scopes; never reset privileged target without owner | IAM-08 | - → LinkIssued | — |
| `POST /password-resets/confirm` | public one-time token | IAM-08 | ResetConfirm → Ack | — |
| `PUT /users/{userId}/status` | super admin | IAM-01 IAM-10 ELM-03 | AccountStatusInput → Ack | If-Match |
| `GET /users/{userId}` | super admin | IAM-01 IAM-10 | - → UserIdentity | — |

## Organization

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /stores` | active self: memberships or admin store.read scope | ORG-01 | - → Store[] | — |
| `POST /stores` | super admin | ORG-02 | StoreInput → Store | Idempotency-Key |
| `GET /stores/{storeId}` | membership or store.read in scope | ORG-01 | - → Store | — |
| `PUT /stores/{storeId}` | store.update in scope; owner only for deactivation until policy approved | ORG-02 | StoreReplace → Store | If-Match |
| `GET /stores/{storeId}/networks` | store.network.manage in scope | ORG-03 | - → Network[] | — |
| `POST /stores/{storeId}/networks` | store.network.manage in scope | ORG-03 | NetworkInput → Network | Idempotency-Key |
| `GET /stores/{storeId}/networks/{networkId}` | store.network.manage in scope | ORG-03 | - → Network | — |
| `PUT /stores/{storeId}/networks/{networkId}` | store.network.manage in scope | ORG-03 | NetworkReplace → Network | If-Match |

## Workforce

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /employees` | employee.read + authorized store intersection | ELM-01 ELM-06 | - → Employee[] | — |
| `POST /employees` | employee.create + all requested stores | ELM-01 ELM-02 CTR-01 | EmployeeCreate → Employee | Idempotency-Key |
| `GET /employees/{employeeId}` | employee.read + store intersection | ELM-06 | - → Employee | — |
| `PATCH /employees/{employeeId}` | employee.update + all active target stores | ELM-06 | EmployeeUpdate → Employee | If-Match |
| `GET /employees/{employeeId}/stores/{storeId}` | employee.read + target store scope | ELM-06 | - → Membership | — |
| `PUT /employees/{employeeId}/stores/{storeId}` | employee.update + target store scope + employee visibility | ELM-06 | MembershipInput → Membership | If-Match |
| `POST /employees/{employeeId}/terminate` | employee.terminate + all target stores; privileged account owner only | ELM-03 ELM-04 | LifecycleInput → Employee | If-Match, Idempotency-Key |
| `POST /employees/{employeeId}/reactivate` | employee.reactivate + all target stores | ELM-05 | LifecycleInput → Employee | If-Match, Idempotency-Key |
| `GET /employees/{employeeId}/contracts` | employee.read + all target stores or self | CTR-01 CTR-02 | - → Contract[] | — |
| `POST /employees/{employeeId}/contracts` | employee.update + all target stores | CTR-01 CTR-02 | ContractInput → Contract | If-Match, Idempotency-Key |

## Scheduling

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /employees/{employeeId}/availability/recurring` | self or availability.read + scope | AVL-01 | - → RecurringDay[] | — |
| `PUT /employees/{employeeId}/availability/recurring` | self or availability.update + all target stores | AVL-01 AVL-04 | RecurringInput → AvailabilityResult | If-Match |
| `GET /employees/{employeeId}/availability` | self or availability.read + scope | AVL-02 AVL-06 AVL-07 | - → EffectiveDay[] | — |
| `PUT /employees/{employeeId}/availability/overrides` | self or availability.update + all target stores | AVL-02 AVL-03 AVL-05 AVL-06 | dateFrom + dateTo, OverrideInput → AvailabilityResult | If-Match |
| `DELETE /employees/{employeeId}/availability/overrides` | self or availability.update + all target stores | AVL-02 AVL-03 AVL-05 AVL-06 | dateFrom + dateTo, ReasonInput → AvailabilityResult | If-Match |
| `PUT /employees/{employeeId}/availability/overrides/{date}` | self or availability.update + all target stores | AVL-02 AVL-05 | OverrideInput → AvailabilityResult | If-Match |
| `DELETE /employees/{employeeId}/availability/overrides/{date}` | self or availability.update + all target stores | AVL-03 | ReasonInput → AvailabilityResult | If-Match |
| `GET /stores/{storeId}/shift-templates` | schedule.read in scope | SHT-01 | - → ShiftTemplate[] | — |
| `POST /stores/{storeId}/shift-templates` | schedule.template.manage in scope | SHT-01 | ShiftTemplateInput → ShiftTemplate | Idempotency-Key |
| `GET /stores/{storeId}/shift-templates/{templateId}` | schedule.read in scope | SHT-01 | - → ShiftTemplate | — |
| `PUT /stores/{storeId}/shift-templates/{templateId}` | schedule.template.manage in scope | SHT-02 | ShiftTemplateReplace → ShiftTemplate | If-Match |
| `GET /stores/{storeId}/schedule-templates` | schedule.read in scope | SCH-04 | - → ScheduleTemplate[] | — |
| `POST /stores/{storeId}/schedule-templates` | schedule.template.manage in scope | SCH-04 | ScheduleTemplateInput → ScheduleTemplate | Idempotency-Key |
| `GET /stores/{storeId}/schedule-templates/{templateId}` | schedule.read in scope | SCH-04 | - → ScheduleTemplate | — |
| `PUT /stores/{storeId}/schedule-templates/{templateId}` | schedule.template.manage in scope | SCH-04 | ScheduleTemplateInput → ScheduleTemplate | If-Match |
| `POST /stores/{storeId}/schedule-templates/{templateId}/apply` | schedule.write in scope | SCH-04 SCH-06 | TemplateApply → TemplateApplyResult | If-Match, Idempotency-Key |
| `GET /stores/{storeId}/schedule` | schedule.read in scope | SCH-01 SCH-02 SCH-05 | - → Shift[] | — |
| `GET /stores/{storeId}/published-schedule` | active employee membership or schedule.read in scope | SCH-02 SCH-03 SCH-07 | - → PublicShift[] | — |
| `GET /me/schedule` | active employee self | SCH-03 | - → PublicShift[] | — |
| `POST /stores/{storeId}/shifts` | schedule.write in scope | SCH-01 SCH-06 | ShiftInput → Shift | Idempotency-Key |
| `GET /stores/{storeId}/shifts/{shiftId}` | schedule.read in scope | SCH-05 | - → Shift | — |
| `PUT /stores/{storeId}/shifts/{shiftId}` | schedule.write in scope | SCH-05 SCH-06 | ShiftReplace → Shift | If-Match |
| `DELETE /stores/{storeId}/shifts/{shiftId}` | schedule.write in scope | SCH-05 | - → Shift | If-Match |
| `POST /stores/{storeId}/schedule/publication-checks` | schedule.publish in scope | SCH-02 SCH-05 SCH-06 | PublicationRange → PublicationCheck | If-Match |
| `POST /stores/{storeId}/schedule/publications` | schedule.publish in scope | SCH-02 SCH-05 SCH-06 | PublicationInput → Publication | If-Match, Idempotency-Key |
| `GET /stores/{storeId}/schedule/publications` | schedule.read in scope | SCH-05 | - → Publication[] | — |

## Attendance

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /me/attendance/network` | active employee self | ATT-01 | - → NetworkStatus | — |
| `GET /me/attendance/status` | active employee self | ATT-05 ATT-06 | - → AttendanceStatus | — |
| `POST /me/attendance/clock-in` | active employee + membership + network | ATT-01 ATT-02 ATT-04 ATT-06 EXC-07 | ClockIn → ClockResult | Idempotency-Key |
| `POST /me/attendance/clock-out` | active employee + current session store + network | ATT-01 ATT-04 ATT-05 | ClockOut → ClockResult | Idempotency-Key |
| `GET /me/work-sessions` | active employee self | ATT-03 WRE-06 | - → Session[] | — |
| `GET /stores/{storeId}/work-sessions` | attendance.read in scope | EXC-02 | - → Session[] | — |
| `GET /stores/{storeId}/work-sessions/{sessionId}` | attendance.read in scope | EXC-02 | - → SessionDetail | — |
| `GET /stores/{storeId}/attendance-exceptions` | attendance.read in scope | EXC-01 EXC-02 | - → Exception[] | — |
| `GET /stores/{storeId}/attendance-exceptions/{exceptionId}` | attendance.read in scope | EXC-02 | - → Exception | — |
| `GET /me/attendance-exceptions` | active employee self | EXC-01 EXC-04 | - → Exception[] | — |
| `POST /me/correction-requests` | active employee self + historical authorized target | EXC-04 EXC-05 EXC-07 | CorrectionInput → Correction | Idempotency-Key |
| `GET /me/correction-requests` | active employee self | EXC-04 | - → Correction[] | — |
| `GET /me/correction-requests/{requestId}` | active employee self | EXC-05 | - → Correction | — |
| `POST /me/correction-requests/{requestId}/cancel` | active employee self, pending only | EXC-05 | - → Correction | If-Match, Idempotency-Key |
| `GET /stores/{storeId}/correction-requests` | attendance.read in scope | EXC-02 EXC-04 | - → Correction[] | — |
| `GET /stores/{storeId}/correction-requests/{requestId}` | attendance.adjust in scope | EXC-02 EXC-05 | - → ReviewContext | — |
| `POST /stores/{storeId}/correction-requests/{requestId}/review` | attendance.adjust in scope; non-self pending OD-08 | EXC-05 EXC-06 | CorrectionReview → Correction | If-Match, Idempotency-Key |
| `POST /stores/{storeId}/attendance-corrections` | attendance.adjust in scope; non-self pending OD-08 | EXC-03 EXC-06 | DirectCorrection → Session | If-Match, Idempotency-Key |
| `POST /stores/{storeId}/attendance-exceptions/{exceptionId}/resolve` | attendance.adjust in scope | EXC-03 | ExceptionResolution → Exception | If-Match, Idempotency-Key |

## Calculation

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /stores/{storeId}/work-policies` | work_policy.manage in scope | WRE-02 WRE-05 | - → Policy[] | — |
| `POST /stores/{storeId}/work-policies` | work_policy.manage in scope | WRE-02 WRE-03 WRE-05 | PolicyInput → Policy | If-Match, Idempotency-Key |
| `POST /stores/{storeId}/work-sessions/{sessionId}/deduction-overrides` | attendance.adjust in scope; non-self pending OD-08 | WRE-02 WRE-03 | DeductionInput → Calculation | If-Match, Idempotency-Key |
| `GET /stores/{storeId}/work-sessions/{sessionId}/calculation` | attendance.read in scope | WRE-01 WRE-06 | - → Calculation | — |
| `GET /me/hours` | active employee self | WRE-06 CTR-03 WRE-04 WRE-07 | - → HoursSummary | — |
| `GET /me/hours/range` | active employee self | WRE-06 CTR-03 | - → PeriodHours | — |

## Closing

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /stores/{storeId}/closings/{month}` | closing.read in scope | MCL-01 MCL-02 | - → Closing | — |
| `POST /stores/{storeId}/closings/{month}/submit` | closing.submit in scope | MCL-01 MCL-02 MCL-03 | ClosingAction → Closing | If-Match, Idempotency-Key |
| `POST /stores/{storeId}/closings/{month}/approve` | closing.approve in scope; distinct reviewer | MCL-02 | ClosingAction → Closing | If-Match, Idempotency-Key |
| `POST /stores/{storeId}/closings/{month}/return` | closing.approve in scope | MCL-02 | ClosingReturn → Closing | If-Match, Idempotency-Key |
| `POST /stores/{storeId}/closings/{month}/reopen` | closing.reopen in scope | MCL-02 | ClosingReturn → Closing | If-Match, Idempotency-Key |
| `GET /stores/{storeId}/closings/{month}/revisions` | closing.read in scope | MCL-02 | - → ClosingRevision[] | — |
| `GET /stores/{storeId}/closings/{month}/revisions/{revisionId}/rows` | closing.read in scope | MCL-01 | - → ClosingRow[] | — |
| `GET /stores/{storeId}/closings/{month}/revisions/{revisionId}/xlsx` | export.download in scope + approved revision | EXP-01 EXP-02 | - → XLSX | — |
| `GET /reports` | export.download + every source store | EXP-02 | - → Report[] | — |
| `POST /reports` | export.download + every in-scope organization store | EXP-01 EXP-02 | ReportCreate → Report | Idempotency-Key |
| `GET /reports/{reportId}` | export.download + every source store | EXP-02 | - → Report | — |
| `GET /reports/{reportId}/rows` | export.download + every source store | EXP-01 EXP-02 | - → ReportRow[] | — |
| `GET /reports/{reportId}/xlsx` | export.download + every source store | EXP-01 EXP-02 EXP-03 | - → XLSX | — |
| `GET /stores/{storeId}/closings/{month}/preview` | closing.read in scope | MCL-01 | - → ClosingPreviewRow[] | — |

## System

| Method and path | Access | Requirement IDs | Request → Response | Guard |
|---|---|---|---|---|
| `GET /me/notifications` | active self | NTF-01 NTF-05 NTF-02 NTF-03 | - → Notification[] | — |
| `PUT /me/notifications/{notificationId}/read` | active self, own notification | NTF-01 | - → Ack | — |
| `POST /me/notifications/read-all` | active self | NTF-01 | ReadAllInput → Ack | Idempotency-Key |
| `GET /me/push/preferences` | active self | NTF-05 | - → PushPreference | — |
| `PUT /me/push/preferences` | active self | NTF-05 | PushPreference → PushPreference | — |
| `GET /me/push/config` | active self | NTF-01 | - → PushConfig | — |
| `POST /me/push/subscriptions` | active self | NTF-01 NTF-05 | PushSubscriptionInput → PushSubscription | — |
| `DELETE /me/push/subscriptions/{subscriptionId}` | active self, own subscription | NTF-01 | - → Ack | — |
| `GET /audit-logs` | audit.read in scope; org-wide only owner | IAM-10 | - → AuditEntry[] | — |
