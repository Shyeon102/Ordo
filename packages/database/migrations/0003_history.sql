-- SQLite REPLACE can skip DELETE triggers. Reject conflicting inserts before conflict resolution.
CREATE TRIGGER attendance_corrections_no_replace BEFORE INSERT ON attendance_corrections
WHEN EXISTS (SELECT 1 FROM attendance_corrections WHERE rowid=NEW.rowid OR (correction_request_id=NEW.correction_request_id) OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER attendance_events_no_replace BEFORE INSERT ON attendance_events
WHEN EXISTS (SELECT 1 FROM attendance_events WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER audit_logs_no_replace BEFORE INSERT ON audit_logs
WHEN EXISTS (SELECT 1 FROM audit_logs WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER contract_hours_no_replace BEFORE INSERT ON contract_hours
WHEN EXISTS (SELECT 1 FROM contract_hours WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_closing_calculation_items_no_replace BEFORE INSERT ON monthly_closing_calculation_items
WHEN EXISTS (SELECT 1 FROM monthly_closing_calculation_items WHERE rowid=NEW.rowid OR (closing_revision_id=NEW.closing_revision_id AND calculation_id=NEW.calculation_id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_closing_revisions_no_replace BEFORE INSERT ON monthly_closing_revisions
WHEN EXISTS (SELECT 1 FROM monthly_closing_revisions WHERE rowid=NEW.rowid OR (monthly_closing_id=NEW.monthly_closing_id AND version=NEW.version) OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_closing_snapshots_no_replace BEFORE INSERT ON monthly_closing_snapshots
WHEN EXISTS (SELECT 1 FROM monthly_closing_snapshots WHERE rowid=NEW.rowid OR (closing_revision_id=NEW.closing_revision_id AND employee_id=NEW.employee_id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_closings_no_replace BEFORE INSERT ON monthly_closings
WHEN EXISTS (SELECT 1 FROM monthly_closings WHERE rowid=NEW.rowid OR (store_id=NEW.store_id AND year=NEW.year AND month=NEW.month) OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_report_revisions_no_replace BEFORE INSERT ON monthly_report_revisions
WHEN EXISTS (SELECT 1 FROM monthly_report_revisions WHERE rowid=NEW.rowid OR (organization_id=NEW.organization_id AND year=NEW.year AND month=NEW.month AND version=NEW.version) OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_report_snapshots_no_replace BEFORE INSERT ON monthly_report_snapshots
WHEN EXISTS (SELECT 1 FROM monthly_report_snapshots WHERE rowid=NEW.rowid OR (report_revision_id=NEW.report_revision_id AND employee_id=NEW.employee_id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER monthly_report_sources_no_replace BEFORE INSERT ON monthly_report_sources
WHEN EXISTS (SELECT 1 FROM monthly_report_sources WHERE rowid=NEW.rowid OR (report_revision_id=NEW.report_revision_id AND store_id=NEW.store_id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER schedule_publication_items_no_replace BEFORE INSERT ON schedule_publication_items
WHEN EXISTS (SELECT 1 FROM schedule_publication_items WHERE rowid=NEW.rowid OR (publication_id=NEW.publication_id AND shift_id=NEW.shift_id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER schedule_publications_no_replace BEFORE INSERT ON schedule_publications
WHEN EXISTS (SELECT 1 FROM schedule_publications WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER shift_revisions_no_replace BEFORE INSERT ON shift_revisions
WHEN EXISTS (SELECT 1 FROM shift_revisions WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER shifts_no_replace BEFORE INSERT ON shifts
WHEN EXISTS (SELECT 1 FROM shifts WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER work_deduction_overrides_no_replace BEFORE INSERT ON work_deduction_overrides
WHEN EXISTS (SELECT 1 FROM work_deduction_overrides WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER work_policies_no_replace BEFORE INSERT ON work_policies
WHEN EXISTS (SELECT 1 FROM work_policies WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER work_session_periods_no_replace BEFORE INSERT ON work_session_periods
WHEN EXISTS (SELECT 1 FROM work_session_periods WHERE rowid=NEW.rowid OR (work_session_id=NEW.work_session_id AND monthly_closing_id=NEW.monthly_closing_id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER work_sessions_no_replace BEFORE INSERT ON work_sessions
WHEN EXISTS (SELECT 1 FROM work_sessions WHERE rowid=NEW.rowid OR (employee_id=NEW.employee_id AND status='OPEN' AND NEW.status='OPEN') OR (clock_out_event_id=NEW.clock_out_event_id) OR (clock_in_event_id=NEW.clock_in_event_id) OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER working_time_calculations_no_replace BEFORE INSERT ON working_time_calculations
WHEN EXISTS (SELECT 1 FROM working_time_calculations WHERE rowid=NEW.rowid OR (id=NEW.id))
BEGIN SELECT RAISE(ABORT,'history_key_conflict'); END;

CREATE TRIGGER work_sessions_insert_resource BEFORE INSERT ON work_sessions
WHEN NEW.shift_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM shift_revisions r JOIN shifts s ON s.id=r.shift_id
  WHERE r.id=NEW.shift_revision_id AND r.employee_id=NEW.employee_id AND s.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER work_sessions_update_resource BEFORE UPDATE ON work_sessions
WHEN NEW.shift_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM shift_revisions r JOIN shifts s ON s.id=r.shift_id
  WHERE r.id=NEW.shift_revision_id AND r.employee_id=NEW.employee_id AND s.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER attendance_exceptions_insert_resource BEFORE INSERT ON attendance_exceptions
WHEN NEW.shift_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM shift_revisions r JOIN shifts s ON s.id=r.shift_id
  WHERE r.id=NEW.shift_revision_id AND r.employee_id=NEW.employee_id AND s.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER attendance_exceptions_update_resource BEFORE UPDATE ON attendance_exceptions
WHEN NEW.shift_revision_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM shift_revisions r JOIN shifts s ON s.id=r.shift_id
  WHERE r.id=NEW.shift_revision_id AND r.employee_id=NEW.employee_id AND s.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER correction_requests_insert_resource BEFORE INSERT ON correction_requests
WHEN NEW.exception_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM attendance_exceptions e WHERE e.id=NEW.exception_id
  AND e.employee_id=NEW.employee_id AND e.store_id=NEW.store_id
  AND (NEW.work_session_id IS NULL OR e.work_session_id IS NULL OR NEW.work_session_id=e.work_session_id))
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER correction_requests_update_resource BEFORE UPDATE ON correction_requests
WHEN NEW.exception_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM attendance_exceptions e WHERE e.id=NEW.exception_id
  AND e.employee_id=NEW.employee_id AND e.store_id=NEW.store_id
  AND (NEW.work_session_id IS NULL OR e.work_session_id IS NULL OR NEW.work_session_id=e.work_session_id))
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER exception_scope_immutable BEFORE UPDATE ON attendance_exceptions
WHEN NEW.employee_id<>OLD.employee_id OR NEW.store_id<>OLD.store_id OR NEW.organization_id<>OLD.organization_id
BEGIN SELECT RAISE(ABORT,'resource_scope_mismatch'); END;

CREATE TRIGGER closing_reopen BEFORE UPDATE ON monthly_closings
WHEN (NEW.status='OPEN' AND NEW.current_revision_id IS NOT NULL)
  OR (OLD.status<>'OPEN' AND NEW.status<>'OPEN' AND OLD.current_revision_id IS NOT NEW.current_revision_id)
  OR (OLD.status<>'OPEN' AND NEW.status='OPEN' AND NOT EXISTS (
    SELECT 1 FROM monthly_closing_revisions r WHERE r.id=OLD.current_revision_id
    AND r.returned_at IS NOT NULL AND r.returned_by IS NOT NULL AND length(trim(r.return_reason))>0))
BEGIN SELECT RAISE(ABORT,'closing_invalid_reopen'); END;
