# Explicit indexes

Candidate indexes; primary/unique constraints also create implicit indexes. Validate EXPLAIN QUERY PLAN and D1 rows_read/written under real queries. Do not add indexes indiscriminately.

```sql
CREATE INDEX ix_admin_store_reverse ON admin_store_assignments (store_id,admin_id);
CREATE INDEX ix_audit_entity ON audit_logs (organization_id,entity_type,entity_id,created_at);
CREATE INDEX ix_calc_session ON working_time_calculations (work_session_id,session_revision,calculated_at);
CREATE INDEX ix_contract_period ON contract_hours (employee_id,effective_from);
CREATE INDEX ix_deduction_session ON work_deduction_overrides (work_session_id,created_at);
CREATE INDEX ix_employee_store_reverse ON employee_store_assignments (store_id,status,employee_id);
CREATE INDEX ix_event_employee_time ON attendance_events (employee_id,occurred_at);
CREATE INDEX ix_event_store_time ON attendance_events (store_id,occurred_at);
CREATE INDEX ix_exception_store_status ON attendance_exceptions (store_id,status,detected_at);
CREATE INDEX ix_idempotency_expiry ON idempotency_keys (expires_at);
CREATE INDEX ix_network_store ON store_networks (store_id,status);
CREATE INDEX ix_notification_inbox ON notifications (user_id,read_at,created_at);
CREATE INDEX ix_outbox_due ON notification_outbox (status,next_attempt_at);
CREATE INDEX ix_override_windows ON availability_override_windows (availability_id,start_minute);
CREATE INDEX ix_period_closing ON work_session_periods (monthly_closing_id,work_session_id);
CREATE INDEX ix_policy_period ON work_policies (store_id,effective_from);
CREATE INDEX ix_push_user ON push_subscriptions (user_id);
CREATE INDEX ix_rec_windows ON recurring_availability_windows (availability_id,start_minute);
CREATE INDEX ix_recurring_period ON recurring_availabilities (employee_id,day_of_week,effective_from);
CREATE INDEX ix_request_store_status ON correction_requests (store_id,status,created_at);
CREATE INDEX ix_session_employee_time ON work_sessions (employee_id,started_at);
CREATE INDEX ix_session_store_time ON work_sessions (store_id,started_at);
CREATE INDEX ix_shift_published ON shifts (published_revision_id);
CREATE INDEX ix_shift_rev_employee_time ON shift_revisions (employee_id,start_at,end_at);
CREATE INDEX ix_shift_rev_parent ON shift_revisions (shift_id,created_at);
CREATE INDEX ix_shift_store_date ON shifts (store_id,local_date);
CREATE INDEX ix_stores_org_status ON stores (organization_id,status);
CREATE UNIQUE INDEX ux_one_open_session ON work_sessions (employee_id) WHERE status='OPEN';
```
