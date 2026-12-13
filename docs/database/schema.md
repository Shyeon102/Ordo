# Physical schema v0.3 — implementation candidate

Reference SQL is the executable source of truth for this draft, not a deployed migration. App-owned tables only; Better Auth schema must be integrated from the tested auth-poc. All timestamps are UTC epoch milliseconds, local dates Europe/Paris, local clock values minutes since midnight, durations seconds unless explicitly minutes. UUIDv7 for new domain IDs; existing auth IDs retained. End of validity intervals is exclusive. Day-of-week Monday=1. SQLite STRICT is a candidate requiring workerd/D1 parity test.

## Dictionary (generated from local SQLite)

### `organizations`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `name` | TEXT | yes | — | — |
| `status` | TEXT | yes | — | `'ACTIVE'` |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

### `organization_write_versions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | 1 | — |
| `version` | INTEGER | yes | — | — |

Foreign keys: (organization_id) → `organizations` (id).

### `transaction_assertions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `ok` | INTEGER | yes | — | — |

### `stores`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `name` | TEXT | yes | — | — |
| `legal_entity_name` | TEXT | no | — | — |
| `address` | TEXT | no | — | — |
| `status` | TEXT | yes | — | `'ACTIVE'` |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id) → `organizations` (id).

### `users`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `auth_user_id` | TEXT | no | — | — |
| `username` | TEXT | yes | — | — |
| `display_name` | TEXT | yes | — | — |
| `preferred_language` | TEXT | yes | — | `'ko'` |
| `status` | TEXT | yes | — | `'INVITED'` |
| `is_super_admin` | INTEGER | yes | — | `0` |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id) → `organizations` (id).

### `store_networks`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `label` | TEXT | no | — | — |
| `ip_range` | TEXT | yes | — | — |
| `status` | TEXT | yes | — | `'ACTIVE'` |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `permission_templates`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `name` | TEXT | yes | — | — |
| `description` | TEXT | no | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `admin_profiles`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `user_id` | TEXT | yes | — | — |
| `permission_template_id` | TEXT | no | — | — |
| `all_stores` | INTEGER | yes | — | `0` |
| `status` | TEXT | yes | — | `'ACTIVE'` |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, permission_template_id) → `permission_templates` (organization_id, id); (organization_id, user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `template_permissions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `template_id` | TEXT | yes | 1 | — |
| `permission_key` | TEXT | yes | 2 | — |

Foreign keys: (organization_id, template_id) → `permission_templates` (organization_id, id); (organization_id) → `organizations` (id).

### `admin_permission_overrides`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `admin_id` | TEXT | yes | 1 | — |
| `permission_key` | TEXT | yes | 2 | — |
| `effect` | TEXT | yes | — | — |
| `updated_by` | TEXT | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, updated_by) → `users` (organization_id, id); (organization_id, admin_id) → `admin_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `admin_store_assignments`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `admin_id` | TEXT | yes | 1 | — |
| `store_id` | TEXT | yes | 2 | — |

Foreign keys: (organization_id, store_id) → `stores` (organization_id, id); (organization_id, admin_id) → `admin_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `employee_profiles`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `user_id` | TEXT | yes | — | — |
| `employment_status` | TEXT | yes | — | `'ACTIVE'` |
| `color` | TEXT | yes | — | — |
| `hired_at` | TEXT | no | — | — |
| `terminated_at` | TEXT | no | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `employee_store_assignments`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | 1 | — |
| `store_id` | TEXT | yes | 2 | — |
| `status` | TEXT | yes | — | `'ACTIVE'` |
| `assigned_by` | TEXT | yes | — | — |
| `assigned_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, assigned_by) → `users` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `contract_hours`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `weekly_minutes` | INTEGER | yes | — | — |
| `monthly_limit_minutes` | INTEGER | no | — | — |
| `effective_from` | TEXT | yes | — | — |
| `effective_until` | TEXT | no | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `recurring_availabilities`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `day_of_week` | INTEGER | yes | — | — |
| `availability_type` | TEXT | yes | — | — |
| `effective_from` | TEXT | yes | — | — |
| `effective_until` | TEXT | no | — | — |
| `updated_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, updated_by) → `users` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `availability_overrides`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `local_date` | TEXT | yes | — | — |
| `availability_type` | TEXT | yes | — | — |
| `note` | TEXT | no | — | — |
| `updated_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, updated_by) → `users` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `recurring_availability_windows`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `availability_id` | TEXT | yes | — | — |
| `start_minute` | INTEGER | yes | — | — |
| `end_minute` | INTEGER | yes | — | — |

Foreign keys: (organization_id, availability_id) → `recurring_availabilities` (organization_id, id); (organization_id) → `organizations` (id).

### `availability_override_windows`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `availability_id` | TEXT | yes | — | — |
| `start_minute` | INTEGER | yes | — | — |
| `end_minute` | INTEGER | yes | — | — |

Foreign keys: (organization_id, availability_id) → `availability_overrides` (organization_id, id); (organization_id) → `organizations` (id).

### `shift_templates`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `name` | TEXT | no | — | — |
| `start_minute` | INTEGER | yes | — | — |
| `end_minute` | INTEGER | yes | — | — |
| `color` | TEXT | no | — | — |
| `status` | TEXT | yes | — | `'ACTIVE'` |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `schedule_templates`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `name` | TEXT | yes | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `schedule_template_items`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `schedule_template_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `day_of_week` | INTEGER | yes | — | — |
| `start_minute` | INTEGER | yes | — | — |
| `end_minute` | INTEGER | yes | — | — |

Foreign keys: (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id, schedule_template_id) → `schedule_templates` (organization_id, id); (organization_id) → `organizations` (id).

### `shifts`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `local_date` | TEXT | yes | — | — |
| `draft_revision_id` | TEXT | no | — | — |
| `published_revision_id` | TEXT | no | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, id, published_revision_id) → `shift_revisions` (organization_id, shift_id, id); (organization_id, id, draft_revision_id) → `shift_revisions` (organization_id, shift_id, id); (organization_id, created_by) → `users` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `shift_revisions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `shift_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `shift_template_id` | TEXT | no | — | — |
| `kind` | TEXT | yes | — | — |
| `start_at` | INTEGER | yes | — | — |
| `end_at` | INTEGER | yes | — | — |
| `note` | TEXT | no | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id, shift_template_id) → `shift_templates` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id, shift_id) → `shifts` (organization_id, id); (organization_id) → `organizations` (id).

### `schedule_publications`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `date_from` | TEXT | yes | — | — |
| `date_to` | TEXT | yes | — | — |
| `published_by` | TEXT | yes | — | — |
| `published_at` | INTEGER | yes | — | — |
| `sealed_at` | INTEGER | no | — | — |

Foreign keys: (organization_id, published_by) → `users` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `schedule_publication_items`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `publication_id` | TEXT | yes | 1 | — |
| `shift_id` | TEXT | yes | 2 | — |
| `shift_revision_id` | TEXT | yes | — | — |

Foreign keys: (organization_id, shift_id, shift_revision_id) → `shift_revisions` (organization_id, shift_id, id); (organization_id, publication_id) → `schedule_publications` (organization_id, id); (organization_id) → `organizations` (id).

### `attendance_events`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `event_type` | TEXT | yes | — | — |
| `occurred_at` | INTEGER | yes | — | — |
| `network_id` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, network_id) → `store_networks` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `work_sessions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `shift_revision_id` | TEXT | no | — | — |
| `clock_in_event_id` | TEXT | no | — | — |
| `clock_out_event_id` | TEXT | no | — | — |
| `started_at` | INTEGER | no | — | — |
| `ended_at` | INTEGER | no | — | — |
| `status` | TEXT | yes | — | — |
| `revision` | INTEGER | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, clock_out_event_id) → `attendance_events` (organization_id, id); (organization_id, clock_in_event_id) → `attendance_events` (organization_id, id); (organization_id, shift_revision_id) → `shift_revisions` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `attendance_exceptions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `work_session_id` | TEXT | no | — | — |
| `shift_revision_id` | TEXT | no | — | — |
| `exception_type` | TEXT | yes | — | — |
| `status` | TEXT | yes | — | — |
| `resolution` | TEXT | yes | — | `'PENDING'` |
| `detected_at` | INTEGER | yes | — | — |
| `resolved_at` | INTEGER | no | — | — |
| `resolved_by` | TEXT | no | — | — |

Foreign keys: (organization_id, resolved_by) → `users` (organization_id, id); (organization_id, shift_revision_id) → `shift_revisions` (organization_id, id); (organization_id, work_session_id) → `work_sessions` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `correction_requests`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `employee_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `exception_id` | TEXT | no | — | — |
| `work_session_id` | TEXT | no | — | — |
| `local_date` | TEXT | yes | — | — |
| `requested_start_at` | INTEGER | no | — | — |
| `requested_end_at` | INTEGER | no | — | — |
| `reason` | TEXT | yes | — | — |
| `status` | TEXT | yes | — | `'PENDING'` |
| `reviewed_by` | TEXT | no | — | — |
| `reviewed_at` | INTEGER | no | — | — |
| `review_note` | TEXT | no | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, reviewed_by) → `users` (organization_id, id); (organization_id, work_session_id) → `work_sessions` (organization_id, id); (organization_id, exception_id) → `attendance_exceptions` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id) → `organizations` (id).

### `attendance_corrections`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `work_session_id` | TEXT | yes | — | — |
| `correction_request_id` | TEXT | no | — | — |
| `previous_start_at` | INTEGER | no | — | — |
| `previous_end_at` | INTEGER | no | — | — |
| `new_start_at` | INTEGER | no | — | — |
| `new_end_at` | INTEGER | no | — | — |
| `reason` | TEXT | yes | — | — |
| `actor_user_id` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, actor_user_id) → `users` (organization_id, id); (organization_id, correction_request_id) → `correction_requests` (organization_id, id); (organization_id, work_session_id) → `work_sessions` (organization_id, id); (organization_id) → `organizations` (id).

### `idempotency_keys`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `user_id` | TEXT | yes | 1 | — |
| `operation` | TEXT | yes | 2 | — |
| `request_key` | TEXT | yes | 3 | — |
| `request_hash` | TEXT | yes | — | — |
| `response_json` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `expires_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `work_policies`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `meal_deduction_enabled` | INTEGER | yes | — | `1` |
| `meal_deduction_minutes` | INTEGER | yes | — | — |
| `meal_deduction_mode` | TEXT | yes | — | — |
| `minimum_work_minutes` | INTEGER | yes | — | — |
| `effective_from` | TEXT | yes | — | — |
| `effective_until` | TEXT | no | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `work_deduction_overrides`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `work_session_id` | TEXT | yes | — | — |
| `deduction_seconds` | INTEGER | yes | — | — |
| `reason` | TEXT | yes | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id, work_session_id) → `work_sessions` (organization_id, id); (organization_id) → `organizations` (id).

### `working_time_calculations`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `work_session_id` | TEXT | yes | — | — |
| `work_policy_id` | TEXT | yes | — | — |
| `deduction_override_id` | TEXT | no | — | — |
| `session_revision` | INTEGER | yes | — | — |
| `gross_seconds` | INTEGER | yes | — | — |
| `deduction_seconds` | INTEGER | yes | — | — |
| `net_seconds` | INTEGER | yes | — | — |
| `calculation_version` | TEXT | yes | — | — |
| `calculated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, deduction_override_id) → `work_deduction_overrides` (organization_id, id); (organization_id, work_policy_id) → `work_policies` (organization_id, id); (organization_id, work_session_id) → `work_sessions` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_closings`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `store_id` | TEXT | yes | — | — |
| `year` | INTEGER | yes | — | — |
| `month` | INTEGER | yes | — | — |
| `status` | TEXT | yes | — | `'OPEN'` |
| `current_revision_id` | TEXT | no | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, id, current_revision_id) → `monthly_closing_revisions` (organization_id, monthly_closing_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_closing_revisions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `monthly_closing_id` | TEXT | yes | — | — |
| `version` | INTEGER | yes | — | — |
| `submitted_by` | TEXT | yes | — | — |
| `submitted_at` | INTEGER | yes | — | — |
| `sealed_at` | INTEGER | no | — | — |
| `approved_by` | TEXT | no | — | — |
| `approved_at` | INTEGER | no | — | — |
| `returned_by` | TEXT | no | — | — |
| `returned_at` | INTEGER | no | — | — |
| `return_reason` | TEXT | no | — | — |

Foreign keys: (organization_id, returned_by) → `users` (organization_id, id); (organization_id, approved_by) → `users` (organization_id, id); (organization_id, submitted_by) → `users` (organization_id, id); (organization_id, monthly_closing_id) → `monthly_closings` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_closing_snapshots`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `closing_revision_id` | TEXT | yes | 1 | — |
| `employee_id` | TEXT | yes | 2 | — |
| `employee_name` | TEXT | yes | — | — |
| `gross_seconds` | INTEGER | yes | — | — |
| `deduction_seconds` | INTEGER | yes | — | — |
| `net_seconds` | INTEGER | yes | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id, closing_revision_id) → `monthly_closing_revisions` (organization_id, id); (organization_id) → `organizations` (id).

### `work_session_periods`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `work_session_id` | TEXT | yes | 1 | — |
| `monthly_closing_id` | TEXT | yes | 2 | — |

Foreign keys: (organization_id, monthly_closing_id) → `monthly_closings` (organization_id, id); (organization_id, work_session_id) → `work_sessions` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_report_revisions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `year` | INTEGER | yes | — | — |
| `month` | INTEGER | yes | — | — |
| `version` | INTEGER | yes | — | — |
| `reference_policy_id` | TEXT | yes | — | — |
| `created_by` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `sealed_at` | INTEGER | no | — | — |

Foreign keys: (organization_id, created_by) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_report_sources`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `report_revision_id` | TEXT | yes | 1 | — |
| `store_id` | TEXT | yes | 2 | — |
| `closing_revision_id` | TEXT | yes | — | — |

Foreign keys: (organization_id, closing_revision_id) → `monthly_closing_revisions` (organization_id, id); (organization_id, store_id) → `stores` (organization_id, id); (organization_id, report_revision_id) → `monthly_report_revisions` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_report_snapshots`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `report_revision_id` | TEXT | yes | 1 | — |
| `employee_id` | TEXT | yes | 2 | — |
| `employee_name` | TEXT | yes | — | — |
| `gross_seconds` | INTEGER | yes | — | — |
| `deduction_seconds` | INTEGER | yes | — | — |
| `net_seconds` | INTEGER | yes | — | — |
| `contract_reference_seconds` | INTEGER | no | — | — |
| `contract_reference_inputs` | TEXT | no | — | — |

Foreign keys: (organization_id, employee_id) → `employee_profiles` (organization_id, id); (organization_id, report_revision_id) → `monthly_report_revisions` (organization_id, id); (organization_id) → `organizations` (id).

### `notifications`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `user_id` | TEXT | yes | — | — |
| `type` | TEXT | yes | — | — |
| `payload` | TEXT | yes | — | — |
| `resource_type` | TEXT | no | — | — |
| `resource_id` | TEXT | no | — | — |
| `dedupe_key` | TEXT | yes | — | — |
| `read_at` | INTEGER | no | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `push_subscriptions`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `user_id` | TEXT | yes | — | — |
| `endpoint` | TEXT | yes | — | — |
| `p256dh` | TEXT | yes | — | — |
| `auth` | TEXT | yes | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `notification_preferences`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `user_id` | TEXT | yes | 1 | — |
| `push_enabled` | INTEGER | yes | — | `0` |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `notification_outbox`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `notification_id` | TEXT | yes | — | — |
| `subscription_id` | TEXT | yes | — | — |
| `status` | TEXT | yes | — | `'PENDING'` |
| `attempts` | INTEGER | yes | — | — |
| `next_attempt_at` | INTEGER | yes | — | — |
| `lease_until` | INTEGER | no | — | — |
| `claim_token` | TEXT | no | — | — |
| `last_error_code` | TEXT | no | — | — |
| `created_at` | INTEGER | yes | — | — |
| `updated_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, subscription_id) → `push_subscriptions` (organization_id, id); (organization_id, notification_id) → `notifications` (organization_id, id); (organization_id) → `organizations` (id).

### `audit_logs`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `id` | TEXT | yes | 1 | — |
| `organization_id` | TEXT | yes | — | — |
| `actor_user_id` | TEXT | no | — | — |
| `store_id` | TEXT | no | — | — |
| `action` | TEXT | yes | — | — |
| `entity_type` | TEXT | yes | — | — |
| `entity_id` | TEXT | yes | — | — |
| `before_json` | TEXT | no | — | — |
| `after_json` | TEXT | no | — | — |
| `reason` | TEXT | no | — | — |
| `created_at` | INTEGER | yes | — | — |

Foreign keys: (organization_id, store_id) → `stores` (organization_id, id); (organization_id, actor_user_id) → `users` (organization_id, id); (organization_id) → `organizations` (id).

### `monthly_closing_calculation_items`

| Column | Type | Required | PK | Default |
|---|---|---|---|---|
| `organization_id` | TEXT | yes | — | — |
| `closing_revision_id` | TEXT | yes | 1 | — |
| `calculation_id` | TEXT | yes | 2 | — |
| `gross_seconds` | INTEGER | yes | — | — |
| `deduction_seconds` | INTEGER | yes | — | — |
| `net_seconds` | INTEGER | yes | — | — |

Foreign keys: (organization_id, calculation_id) → `working_time_calculations` (organization_id, id); (organization_id, closing_revision_id) → `monthly_closing_revisions` (organization_id, id); (organization_id) → `organizations` (id).
