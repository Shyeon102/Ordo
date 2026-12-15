-- Ordo app-owned physical schema draft; NOT a production migration.
-- Auth library tables and final integration migration intentionally omitted.
PRAGMA foreign_keys=ON;

CREATE TABLE organizations (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE organization_write_versions (
  organization_id TEXT PRIMARY KEY NOT NULL REFERENCES organizations(id),
  version INTEGER NOT NULL CHECK (version>=0)
) STRICT;

CREATE TRIGGER initialize_org_version AFTER INSERT ON organizations BEGIN INSERT INTO organization_write_versions VALUES (NEW.id,0); END;

CREATE TABLE transaction_assertions (
  id TEXT PRIMARY KEY NOT NULL,
  ok INTEGER NOT NULL CHECK (ok=1)
) STRICT;

CREATE TABLE stores (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  legal_entity_name TEXT,
  address TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id)
) STRICT;

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  auth_user_id TEXT UNIQUE,
  username TEXT NOT NULL COLLATE NOCASE,
  display_name TEXT NOT NULL,
  preferred_language TEXT NOT NULL DEFAULT 'ko' CHECK (preferred_language IN ('ko','fr','en')),
  status TEXT NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACTIVE','SUSPENDED','TERMINATED')),
  is_super_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_super_admin IN (0,1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  UNIQUE (username)
) STRICT;

CREATE TABLE store_networks (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  label TEXT,
  ip_range TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  UNIQUE (store_id,ip_range)
) STRICT;

CREATE TABLE permission_templates (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL,
  description TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  UNIQUE (organization_id,name)
) STRICT;

CREATE TABLE admin_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL UNIQUE,
  permission_template_id TEXT,
  all_stores INTEGER NOT NULL DEFAULT 0 CHECK (all_stores IN (0,1)),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id),
  FOREIGN KEY (organization_id,permission_template_id) REFERENCES permission_templates(organization_id,id)
) STRICT;

CREATE TABLE template_permissions (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  template_id TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  PRIMARY KEY (template_id,permission_key),
  FOREIGN KEY (organization_id,template_id) REFERENCES permission_templates(organization_id,id)
) STRICT;

CREATE TABLE admin_permission_overrides (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  admin_id TEXT NOT NULL,
  permission_key TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('ALLOW','DENY')),
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (admin_id,permission_key),
  FOREIGN KEY (organization_id,admin_id) REFERENCES admin_profiles(organization_id,id),
  FOREIGN KEY (organization_id,updated_by) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE admin_store_assignments (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  admin_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  PRIMARY KEY (admin_id,store_id),
  FOREIGN KEY (organization_id,admin_id) REFERENCES admin_profiles(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id)
) STRICT;

CREATE TABLE employee_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL UNIQUE,
  employment_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (employment_status IN ('ACTIVE','TERMINATED')),
  color TEXT NOT NULL CHECK (length(color)=7 AND substr(color,1,1)='#' AND substr(color,2) NOT GLOB '*[^0-9a-fA-F]*'),
  hired_at TEXT  CHECK (hired_at IS NULL OR (hired_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(hired_at,'+0 days') IS NOT NULL AND date(hired_at,'+0 days')=hired_at)),
  terminated_at TEXT  CHECK (terminated_at IS NULL OR (terminated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(terminated_at,'+0 days') IS NOT NULL AND date(terminated_at,'+0 days')=terminated_at)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id),
  CHECK (terminated_at IS NULL OR hired_at IS NULL OR terminated_at>=hired_at)
) STRICT;

CREATE TABLE employee_store_assignments (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  assigned_by TEXT NOT NULL,
  assigned_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (employee_id,store_id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,assigned_by) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE contract_hours (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  weekly_minutes INTEGER NOT NULL CHECK (weekly_minutes>=0),
  monthly_limit_minutes INTEGER CHECK (monthly_limit_minutes>=0),
  effective_from TEXT NOT NULL CHECK (effective_from IS NULL OR (effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(effective_from,'+0 days') IS NOT NULL AND date(effective_from,'+0 days')=effective_from)),
  effective_until TEXT  CHECK (effective_until IS NULL OR (effective_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(effective_until,'+0 days') IS NOT NULL AND date(effective_until,'+0 days')=effective_until)),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  CHECK (effective_until IS NULL OR effective_until>effective_from)
) STRICT;

CREATE TABLE recurring_availabilities (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  availability_type TEXT NOT NULL CHECK (availability_type IN ('AVAILABLE','UNAVAILABLE','PARTIAL')),
  effective_from TEXT NOT NULL CHECK (effective_from IS NULL OR (effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(effective_from,'+0 days') IS NOT NULL AND date(effective_from,'+0 days')=effective_from)),
  effective_until TEXT  CHECK (effective_until IS NULL OR (effective_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(effective_until,'+0 days') IS NOT NULL AND date(effective_until,'+0 days')=effective_until)),
  updated_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,updated_by) REFERENCES users(organization_id,id),
  CHECK (effective_until IS NULL OR effective_until>effective_from)
) STRICT;

CREATE TABLE availability_overrides (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  local_date TEXT NOT NULL CHECK (local_date IS NULL OR (local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(local_date,'+0 days') IS NOT NULL AND date(local_date,'+0 days')=local_date)),
  availability_type TEXT NOT NULL CHECK (availability_type IN ('AVAILABLE','UNAVAILABLE','PARTIAL')),
  note TEXT,
  updated_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,updated_by) REFERENCES users(organization_id,id),
  UNIQUE (employee_id,local_date)
) STRICT;

CREATE TABLE recurring_availability_windows (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  availability_id TEXT NOT NULL,
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,availability_id) REFERENCES recurring_availabilities(organization_id,id),
  CHECK (end_minute>start_minute)
) STRICT;

CREATE TRIGGER recurring_availability_windows_insert_overlap BEFORE INSERT ON recurring_availability_windows
WHEN EXISTS (SELECT 1 FROM recurring_availability_windows x WHERE x.availability_id=NEW.availability_id AND x.start_minute<NEW.end_minute AND NEW.start_minute<x.end_minute)
BEGIN SELECT RAISE(ABORT, 'availability_overlap'); END;

CREATE TRIGGER recurring_availability_windows_insert_partial BEFORE INSERT ON recurring_availability_windows
WHEN NOT EXISTS (SELECT 1 FROM recurring_availabilities p WHERE p.id=NEW.availability_id AND p.availability_type='PARTIAL')
BEGIN SELECT RAISE(ABORT, 'windows_require_partial'); END;

CREATE TRIGGER recurring_availability_windows_update_overlap BEFORE UPDATE ON recurring_availability_windows
WHEN EXISTS (SELECT 1 FROM recurring_availability_windows x WHERE x.availability_id=NEW.availability_id AND x.start_minute<NEW.end_minute AND NEW.start_minute<x.end_minute AND x.id<>OLD.id)
BEGIN SELECT RAISE(ABORT, 'availability_overlap'); END;

CREATE TRIGGER recurring_availability_windows_update_partial BEFORE UPDATE ON recurring_availability_windows
WHEN NOT EXISTS (SELECT 1 FROM recurring_availabilities p WHERE p.id=NEW.availability_id AND p.availability_type='PARTIAL')
BEGIN SELECT RAISE(ABORT, 'windows_require_partial'); END;

CREATE TABLE availability_override_windows (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  availability_id TEXT NOT NULL,
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,availability_id) REFERENCES availability_overrides(organization_id,id),
  CHECK (end_minute>start_minute)
) STRICT;

CREATE TRIGGER availability_override_windows_insert_overlap BEFORE INSERT ON availability_override_windows
WHEN EXISTS (SELECT 1 FROM availability_override_windows x WHERE x.availability_id=NEW.availability_id AND x.start_minute<NEW.end_minute AND NEW.start_minute<x.end_minute)
BEGIN SELECT RAISE(ABORT, 'availability_overlap'); END;

CREATE TRIGGER availability_override_windows_insert_partial BEFORE INSERT ON availability_override_windows
WHEN NOT EXISTS (SELECT 1 FROM availability_overrides p WHERE p.id=NEW.availability_id AND p.availability_type='PARTIAL')
BEGIN SELECT RAISE(ABORT, 'windows_require_partial'); END;

CREATE TRIGGER availability_override_windows_update_overlap BEFORE UPDATE ON availability_override_windows
WHEN EXISTS (SELECT 1 FROM availability_override_windows x WHERE x.availability_id=NEW.availability_id AND x.start_minute<NEW.end_minute AND NEW.start_minute<x.end_minute AND x.id<>OLD.id)
BEGIN SELECT RAISE(ABORT, 'availability_overlap'); END;

CREATE TRIGGER availability_override_windows_update_partial BEFORE UPDATE ON availability_override_windows
WHEN NOT EXISTS (SELECT 1 FROM availability_overrides p WHERE p.id=NEW.availability_id AND p.availability_type='PARTIAL')
BEGIN SELECT RAISE(ABORT, 'windows_require_partial'); END;

CREATE TRIGGER contract_hours_insert_overlap BEFORE INSERT ON contract_hours
WHEN EXISTS (SELECT 1 FROM contract_hours x WHERE x.employee_id=NEW.employee_id AND (x.effective_until IS NULL OR NEW.effective_from<x.effective_until) AND (NEW.effective_until IS NULL OR x.effective_from<NEW.effective_until))
BEGIN SELECT RAISE(ABORT, 'effective_period_overlap'); END;

CREATE TRIGGER contract_hours_update_overlap BEFORE UPDATE ON contract_hours
WHEN EXISTS (SELECT 1 FROM contract_hours x WHERE x.employee_id=NEW.employee_id AND (x.effective_until IS NULL OR NEW.effective_from<x.effective_until) AND (NEW.effective_until IS NULL OR x.effective_from<NEW.effective_until) AND x.id<>OLD.id)
BEGIN SELECT RAISE(ABORT, 'effective_period_overlap'); END;

CREATE TRIGGER recurring_availabilities_insert_overlap BEFORE INSERT ON recurring_availabilities
WHEN EXISTS (SELECT 1 FROM recurring_availabilities x WHERE x.employee_id=NEW.employee_id AND x.day_of_week=NEW.day_of_week AND (x.effective_until IS NULL OR NEW.effective_from<x.effective_until) AND (NEW.effective_until IS NULL OR x.effective_from<NEW.effective_until))
BEGIN SELECT RAISE(ABORT, 'effective_period_overlap'); END;

CREATE TRIGGER recurring_availabilities_update_overlap BEFORE UPDATE ON recurring_availabilities
WHEN EXISTS (SELECT 1 FROM recurring_availabilities x WHERE x.employee_id=NEW.employee_id AND x.day_of_week=NEW.day_of_week AND (x.effective_until IS NULL OR NEW.effective_from<x.effective_until) AND (NEW.effective_until IS NULL OR x.effective_from<NEW.effective_until) AND x.id<>OLD.id)
BEGIN SELECT RAISE(ABORT, 'effective_period_overlap'); END;

CREATE TABLE shift_templates (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  name TEXT,
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 0 AND 1439),
  color TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  CHECK (start_minute<>end_minute)
) STRICT;

CREATE TABLE schedule_templates (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE schedule_template_items (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  schedule_template_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_minute INTEGER NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute INTEGER NOT NULL CHECK (end_minute BETWEEN 0 AND 1439),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,schedule_template_id) REFERENCES schedule_templates(organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  CHECK (start_minute<>end_minute)
) STRICT;

CREATE TABLE shifts (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  local_date TEXT NOT NULL CHECK (local_date IS NULL OR (local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(local_date,'+0 days') IS NOT NULL AND date(local_date,'+0 days')=local_date)),
  draft_revision_id TEXT,
  published_revision_id TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  FOREIGN KEY (organization_id,id,draft_revision_id) REFERENCES shift_revisions(organization_id,shift_id,id),
  FOREIGN KEY (organization_id,id,published_revision_id) REFERENCES shift_revisions(organization_id,shift_id,id)
) STRICT;

CREATE TABLE shift_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  shift_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  shift_template_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('ASSIGNED','CANCELLED')),
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  note TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,shift_id) REFERENCES shifts(organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,shift_template_id) REFERENCES shift_templates(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  UNIQUE (organization_id,shift_id,id),
  CHECK (end_at>start_at)
) STRICT;

CREATE TABLE schedule_publications (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  date_from TEXT NOT NULL CHECK (date_from IS NULL OR (date_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(date_from,'+0 days') IS NOT NULL AND date(date_from,'+0 days')=date_from)),
  date_to TEXT NOT NULL CHECK (date_to IS NULL OR (date_to GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(date_to,'+0 days') IS NOT NULL AND date(date_to,'+0 days')=date_to)),
  published_by TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  sealed_at INTEGER,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,published_by) REFERENCES users(organization_id,id),
  CHECK (date_to>=date_from)
) STRICT;

CREATE TABLE schedule_publication_items (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  publication_id TEXT NOT NULL,
  shift_id TEXT NOT NULL,
  shift_revision_id TEXT NOT NULL,
  PRIMARY KEY (publication_id,shift_id),
  FOREIGN KEY (organization_id,publication_id) REFERENCES schedule_publications(organization_id,id),
  FOREIGN KEY (organization_id,shift_id,shift_revision_id) REFERENCES shift_revisions(organization_id,shift_id,id)
) STRICT;

CREATE TRIGGER published_shift_overlap BEFORE UPDATE OF published_revision_id ON shifts
WHEN NEW.published_revision_id IS NOT NULL AND EXISTS (SELECT 1 FROM shift_revisions r JOIN shift_revisions x ON x.employee_id=r.employee_id AND x.start_at<r.end_at AND r.start_at<x.end_at JOIN shifts sh ON sh.published_revision_id=x.id WHERE r.id=NEW.published_revision_id AND r.kind='ASSIGNED' AND x.kind='ASSIGNED' AND sh.id<>NEW.id)
BEGIN SELECT RAISE(ABORT, 'published_shift_overlap'); END;

CREATE TABLE attendance_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('IN','OUT')),
  occurred_at INTEGER NOT NULL,
  network_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,network_id) REFERENCES store_networks(organization_id,id)
) STRICT;

CREATE TABLE work_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  shift_revision_id TEXT,
  clock_in_event_id TEXT UNIQUE,
  clock_out_event_id TEXT UNIQUE,
  started_at INTEGER,
  ended_at INTEGER,
  status TEXT NOT NULL CHECK (status IN ('OPEN','INCOMPLETE','COMPLETED','VOID')),
  revision INTEGER NOT NULL CHECK (revision>=0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,shift_revision_id) REFERENCES shift_revisions(organization_id,id),
  FOREIGN KEY (organization_id,clock_in_event_id) REFERENCES attendance_events(organization_id,id),
  FOREIGN KEY (organization_id,clock_out_event_id) REFERENCES attendance_events(organization_id,id),
  CHECK (status<>'OPEN' OR (started_at IS NOT NULL AND ended_at IS NULL)),
  CHECK (status<>'COMPLETED' OR (started_at IS NOT NULL AND ended_at IS NOT NULL AND ended_at>started_at)),
  CHECK (started_at IS NULL OR ended_at IS NULL OR ended_at>started_at)
) STRICT;

CREATE UNIQUE INDEX ux_one_open_session ON work_sessions (employee_id) WHERE status='OPEN';

CREATE TABLE attendance_exceptions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  work_session_id TEXT,
  shift_revision_id TEXT,
  exception_type TEXT NOT NULL CHECK (exception_type IN ('MISSING_IN','MISSING_OUT','MISSING_BOTH','INCORRECT_TIME')),
  status TEXT NOT NULL CHECK (status IN ('OPEN','RESOLVED')),
  resolution TEXT NOT NULL DEFAULT 'PENDING' CHECK (resolution IN ('PENDING','CORRECTED','ABSENT','NO_ACTION')),
  detected_at INTEGER NOT NULL,
  resolved_at INTEGER,
  resolved_by TEXT,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,work_session_id) REFERENCES work_sessions(organization_id,id),
  FOREIGN KEY (organization_id,shift_revision_id) REFERENCES shift_revisions(organization_id,id),
  FOREIGN KEY (organization_id,resolved_by) REFERENCES users(organization_id,id),
  CHECK ((status='OPEN' AND resolution='PENDING' AND resolved_at IS NULL) OR (status='RESOLVED' AND resolution<>'PENDING' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL))
) STRICT;

CREATE TABLE correction_requests (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  employee_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  exception_id TEXT,
  work_session_id TEXT,
  local_date TEXT NOT NULL CHECK (local_date IS NULL OR (local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(local_date,'+0 days') IS NOT NULL AND date(local_date,'+0 days')=local_date)),
  requested_start_at INTEGER,
  requested_end_at INTEGER,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','APPROVED_WITH_CHANGES','REJECTED','CANCELLED')),
  reviewed_by TEXT,
  reviewed_at INTEGER,
  review_note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,exception_id) REFERENCES attendance_exceptions(organization_id,id),
  FOREIGN KEY (organization_id,work_session_id) REFERENCES work_sessions(organization_id,id),
  FOREIGN KEY (organization_id,reviewed_by) REFERENCES users(organization_id,id),
  CHECK (requested_start_at IS NOT NULL OR requested_end_at IS NOT NULL),
  CHECK (requested_start_at IS NULL OR requested_end_at IS NULL OR requested_end_at>requested_start_at)
) STRICT;

CREATE TABLE attendance_corrections (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  work_session_id TEXT NOT NULL,
  correction_request_id TEXT UNIQUE,
  previous_start_at INTEGER,
  previous_end_at INTEGER,
  new_start_at INTEGER,
  new_end_at INTEGER,
  reason TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,work_session_id) REFERENCES work_sessions(organization_id,id),
  FOREIGN KEY (organization_id,correction_request_id) REFERENCES correction_requests(organization_id,id),
  FOREIGN KEY (organization_id,actor_user_id) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE idempotency_keys (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_json TEXT NOT NULL CHECK (json_valid(response_json)),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id,operation,request_key),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE work_policies (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  meal_deduction_enabled INTEGER NOT NULL DEFAULT 1 CHECK (meal_deduction_enabled IN (0,1)),
  meal_deduction_minutes INTEGER NOT NULL CHECK (meal_deduction_minutes>=0),
  meal_deduction_mode TEXT NOT NULL CHECK (meal_deduction_mode IN ('DAILY','PER_SESSION')),
  minimum_work_minutes INTEGER NOT NULL CHECK (minimum_work_minutes>=0),
  effective_from TEXT NOT NULL CHECK (effective_from IS NULL OR (effective_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(effective_from,'+0 days') IS NOT NULL AND date(effective_from,'+0 days')=effective_from)),
  effective_until TEXT  CHECK (effective_until IS NULL OR (effective_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(effective_until,'+0 days') IS NOT NULL AND date(effective_until,'+0 days')=effective_until)),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  CHECK (effective_until IS NULL OR effective_until>effective_from)
) STRICT;

CREATE TRIGGER work_policy_insert_overlap BEFORE INSERT ON work_policies
WHEN EXISTS (SELECT 1 FROM work_policies x WHERE x.store_id=NEW.store_id AND (x.effective_until IS NULL OR NEW.effective_from<x.effective_until) AND (NEW.effective_until IS NULL OR x.effective_from<NEW.effective_until))
BEGIN SELECT RAISE(ABORT, 'effective_period_overlap'); END;

CREATE TRIGGER work_policy_update_overlap BEFORE UPDATE ON work_policies
WHEN EXISTS (SELECT 1 FROM work_policies x WHERE x.store_id=NEW.store_id AND (x.effective_until IS NULL OR NEW.effective_from<x.effective_until) AND (NEW.effective_until IS NULL OR x.effective_from<NEW.effective_until) AND x.id<>OLD.id)
BEGIN SELECT RAISE(ABORT, 'effective_period_overlap'); END;

CREATE TABLE work_deduction_overrides (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  work_session_id TEXT NOT NULL,
  deduction_seconds INTEGER NOT NULL CHECK (deduction_seconds>=0),
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,work_session_id) REFERENCES work_sessions(organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE working_time_calculations (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  work_session_id TEXT NOT NULL,
  work_policy_id TEXT NOT NULL,
  deduction_override_id TEXT,
  session_revision INTEGER NOT NULL CHECK (session_revision>=0),
  gross_seconds INTEGER NOT NULL CHECK (gross_seconds>=0),
  deduction_seconds INTEGER NOT NULL CHECK (deduction_seconds>=0),
  net_seconds INTEGER NOT NULL CHECK (net_seconds>=0),
  calculation_version TEXT NOT NULL,
  calculated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,work_session_id) REFERENCES work_sessions(organization_id,id),
  FOREIGN KEY (organization_id,work_policy_id) REFERENCES work_policies(organization_id,id),
  FOREIGN KEY (organization_id,deduction_override_id) REFERENCES work_deduction_overrides(organization_id,id),
  CHECK (net_seconds=gross_seconds-deduction_seconds)
) STRICT;

CREATE TABLE monthly_closings (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  store_id TEXT NOT NULL,
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 9999),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SUBMITTED','APPROVED')),
  current_revision_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  UNIQUE (store_id,year,month),
  FOREIGN KEY (organization_id,id,current_revision_id) REFERENCES monthly_closing_revisions(organization_id,monthly_closing_id,id)
) STRICT;

CREATE TABLE monthly_closing_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  monthly_closing_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version>=1),
  submitted_by TEXT NOT NULL,
  submitted_at INTEGER NOT NULL,
  sealed_at INTEGER,
  approved_by TEXT,
  approved_at INTEGER,
  returned_by TEXT,
  returned_at INTEGER,
  return_reason TEXT,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,monthly_closing_id) REFERENCES monthly_closings(organization_id,id),
  FOREIGN KEY (organization_id,submitted_by) REFERENCES users(organization_id,id),
  FOREIGN KEY (organization_id,approved_by) REFERENCES users(organization_id,id),
  FOREIGN KEY (organization_id,returned_by) REFERENCES users(organization_id,id),
  UNIQUE (monthly_closing_id,version),
  UNIQUE (organization_id,monthly_closing_id,id)
) STRICT;

CREATE TABLE monthly_closing_snapshots (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  closing_revision_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  gross_seconds INTEGER NOT NULL CHECK (gross_seconds>=0),
  deduction_seconds INTEGER NOT NULL CHECK (deduction_seconds>=0),
  net_seconds INTEGER NOT NULL CHECK (net_seconds>=0),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (closing_revision_id,employee_id),
  FOREIGN KEY (organization_id,closing_revision_id) REFERENCES monthly_closing_revisions(organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  CHECK (net_seconds=gross_seconds-deduction_seconds)
) STRICT;

CREATE TABLE work_session_periods (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  work_session_id TEXT NOT NULL,
  monthly_closing_id TEXT NOT NULL,
  PRIMARY KEY (work_session_id,monthly_closing_id),
  FOREIGN KEY (organization_id,work_session_id) REFERENCES work_sessions(organization_id,id),
  FOREIGN KEY (organization_id,monthly_closing_id) REFERENCES monthly_closings(organization_id,id)
) STRICT;

CREATE TRIGGER period_insert_locked BEFORE INSERT ON work_session_periods
WHEN EXISTS (SELECT 1 FROM monthly_closings c WHERE c.id=NEW.monthly_closing_id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER period_delete_locked BEFORE DELETE ON work_session_periods
WHEN EXISTS (SELECT 1 FROM monthly_closings c WHERE c.id=OLD.monthly_closing_id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER period_update_locked BEFORE UPDATE ON work_session_periods
WHEN EXISTS (SELECT 1 FROM monthly_closings c WHERE c.id=NEW.monthly_closing_id AND c.status<>'OPEN') OR EXISTS (SELECT 1 FROM monthly_closings c WHERE c.id=OLD.monthly_closing_id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER work_sessions_update_locked BEFORE UPDATE ON work_sessions
WHEN EXISTS (SELECT 1 FROM work_session_periods p JOIN monthly_closings c ON c.id=p.monthly_closing_id WHERE p.work_session_id=OLD.id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER work_sessions_delete_locked BEFORE DELETE ON work_sessions
WHEN EXISTS (SELECT 1 FROM work_session_periods p JOIN monthly_closings c ON c.id=p.monthly_closing_id WHERE p.work_session_id=OLD.id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER working_time_calculations_insert_locked BEFORE INSERT ON working_time_calculations
WHEN EXISTS (SELECT 1 FROM work_session_periods p JOIN monthly_closings c ON c.id=p.monthly_closing_id WHERE p.work_session_id=NEW.work_session_id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER attendance_corrections_insert_locked BEFORE INSERT ON attendance_corrections
WHEN EXISTS (SELECT 1 FROM work_session_periods p JOIN monthly_closings c ON c.id=p.monthly_closing_id WHERE p.work_session_id=NEW.work_session_id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TRIGGER work_deduction_overrides_insert_locked BEFORE INSERT ON work_deduction_overrides
WHEN EXISTS (SELECT 1 FROM work_session_periods p JOIN monthly_closings c ON c.id=p.monthly_closing_id WHERE p.work_session_id=NEW.work_session_id AND c.status<>'OPEN')
BEGIN SELECT RAISE(ABORT, 'period_locked'); END;

CREATE TABLE monthly_report_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 9999),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  version INTEGER NOT NULL CHECK (version>=1),
  reference_policy_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  sealed_at INTEGER,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,created_by) REFERENCES users(organization_id,id),
  UNIQUE (organization_id,year,month,version)
) STRICT;

CREATE TABLE monthly_report_sources (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  report_revision_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  closing_revision_id TEXT NOT NULL,
  PRIMARY KEY (report_revision_id,store_id),
  FOREIGN KEY (organization_id,report_revision_id) REFERENCES monthly_report_revisions(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id),
  FOREIGN KEY (organization_id,closing_revision_id) REFERENCES monthly_closing_revisions(organization_id,id)
) STRICT;

CREATE TABLE monthly_report_snapshots (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  report_revision_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  employee_name TEXT NOT NULL,
  gross_seconds INTEGER NOT NULL CHECK (gross_seconds>=0),
  deduction_seconds INTEGER NOT NULL CHECK (deduction_seconds>=0),
  net_seconds INTEGER NOT NULL CHECK (net_seconds>=0),
  contract_reference_seconds INTEGER CHECK (contract_reference_seconds>=0),
  contract_reference_inputs TEXT CHECK (contract_reference_inputs IS NULL OR json_valid(contract_reference_inputs)),
  PRIMARY KEY (report_revision_id,employee_id),
  FOREIGN KEY (organization_id,report_revision_id) REFERENCES monthly_report_revisions(organization_id,id),
  FOREIGN KEY (organization_id,employee_id) REFERENCES employee_profiles(organization_id,id),
  CHECK (net_seconds=gross_seconds-deduction_seconds)
) STRICT;

CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  resource_type TEXT,
  resource_id TEXT,
  dedupe_key TEXT NOT NULL,
  read_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id),
  UNIQUE (user_id,dedupe_key)
) STRICT;

CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE notification_preferences (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  user_id TEXT NOT NULL,
  push_enabled INTEGER NOT NULL DEFAULT 0 CHECK (push_enabled IN (0,1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id),
  FOREIGN KEY (organization_id,user_id) REFERENCES users(organization_id,id)
) STRICT;

CREATE TABLE notification_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  notification_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CLAIMED','SENT','FAILED','CANCELLED')),
  attempts INTEGER NOT NULL CHECK (attempts>=0),
  next_attempt_at INTEGER NOT NULL,
  lease_until INTEGER,
  claim_token TEXT,
  last_error_code TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,notification_id) REFERENCES notifications(organization_id,id),
  FOREIGN KEY (organization_id,subscription_id) REFERENCES push_subscriptions(organization_id,id),
  UNIQUE (notification_id,subscription_id)
) STRICT;

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  actor_user_id TEXT,
  store_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT CHECK (before_json IS NULL OR json_valid(before_json)),
  after_json TEXT CHECK (after_json IS NULL OR json_valid(after_json)),
  reason TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,actor_user_id) REFERENCES users(organization_id,id),
  FOREIGN KEY (organization_id,store_id) REFERENCES stores(organization_id,id)
) STRICT;

CREATE TRIGGER attendance_events_immutable_update BEFORE UPDATE ON attendance_events
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER attendance_events_immutable_delete BEFORE DELETE ON attendance_events
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER attendance_corrections_immutable_update BEFORE UPDATE ON attendance_corrections
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER attendance_corrections_immutable_delete BEFORE DELETE ON attendance_corrections
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER shift_revisions_immutable_update BEFORE UPDATE ON shift_revisions
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER shift_revisions_immutable_delete BEFORE DELETE ON shift_revisions
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER schedule_publication_items_immutable_update BEFORE UPDATE ON schedule_publication_items
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER schedule_publication_items_immutable_delete BEFORE DELETE ON schedule_publication_items
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER working_time_calculations_immutable_update BEFORE UPDATE ON working_time_calculations
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER working_time_calculations_immutable_delete BEFORE DELETE ON working_time_calculations
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER work_deduction_overrides_immutable_update BEFORE UPDATE ON work_deduction_overrides
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER work_deduction_overrides_immutable_delete BEFORE DELETE ON work_deduction_overrides
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_closing_snapshots_immutable_update BEFORE UPDATE ON monthly_closing_snapshots
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_closing_snapshots_immutable_delete BEFORE DELETE ON monthly_closing_snapshots
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_report_sources_immutable_update BEFORE UPDATE ON monthly_report_sources
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_report_sources_immutable_delete BEFORE DELETE ON monthly_report_sources
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_report_snapshots_immutable_update BEFORE UPDATE ON monthly_report_snapshots
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_report_snapshots_immutable_delete BEFORE DELETE ON monthly_report_snapshots
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER audit_logs_immutable_update BEFORE UPDATE ON audit_logs
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER audit_logs_immutable_delete BEFORE DELETE ON audit_logs
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER attendance_network_store BEFORE INSERT ON attendance_events
WHEN NOT EXISTS (SELECT 1 FROM store_networks n WHERE n.id=NEW.network_id AND n.store_id=NEW.store_id AND n.status='ACTIVE')
BEGIN SELECT RAISE(ABORT, 'network_store_mismatch'); END;

CREATE TRIGGER session_insert_in BEFORE INSERT ON work_sessions
WHEN NEW.clock_in_event_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM attendance_events a WHERE a.id=NEW.clock_in_event_id AND a.employee_id=NEW.employee_id AND a.store_id=NEW.store_id AND a.event_type='IN')
BEGIN SELECT RAISE(ABORT, 'event_session_mismatch'); END;

CREATE TRIGGER session_insert_out BEFORE INSERT ON work_sessions
WHEN NEW.clock_out_event_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM attendance_events a WHERE a.id=NEW.clock_out_event_id AND a.employee_id=NEW.employee_id AND a.store_id=NEW.store_id AND a.event_type='OUT')
BEGIN SELECT RAISE(ABORT, 'event_session_mismatch'); END;

CREATE TRIGGER session_update_in BEFORE UPDATE ON work_sessions
WHEN NEW.clock_in_event_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM attendance_events a WHERE a.id=NEW.clock_in_event_id AND a.employee_id=NEW.employee_id AND a.store_id=NEW.store_id AND a.event_type='IN')
BEGIN SELECT RAISE(ABORT, 'event_session_mismatch'); END;

CREATE TRIGGER session_update_out BEFORE UPDATE ON work_sessions
WHEN NEW.clock_out_event_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM attendance_events a WHERE a.id=NEW.clock_out_event_id AND a.employee_id=NEW.employee_id AND a.store_id=NEW.store_id AND a.event_type='OUT')
BEGIN SELECT RAISE(ABORT, 'event_session_mismatch'); END;

CREATE TABLE monthly_closing_calculation_items (
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  closing_revision_id TEXT NOT NULL,
  calculation_id TEXT NOT NULL,
  gross_seconds INTEGER NOT NULL CHECK (gross_seconds>=0),
  deduction_seconds INTEGER NOT NULL CHECK (deduction_seconds>=0),
  net_seconds INTEGER NOT NULL CHECK (net_seconds>=0),
  PRIMARY KEY (closing_revision_id,calculation_id),
  FOREIGN KEY (organization_id,closing_revision_id) REFERENCES monthly_closing_revisions(organization_id,id),
  FOREIGN KEY (organization_id,calculation_id) REFERENCES working_time_calculations(organization_id,id),
  CHECK (net_seconds=gross_seconds-deduction_seconds)
) STRICT;

CREATE TRIGGER closing_calc_item_immutable_update BEFORE UPDATE ON monthly_closing_calculation_items
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER closing_calc_item_immutable_delete BEFORE DELETE ON monthly_closing_calculation_items
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER monthly_closing_snapshots_sealed_insert BEFORE INSERT ON monthly_closing_snapshots
WHEN EXISTS (SELECT 1 FROM monthly_closing_revisions p WHERE p.id=NEW.closing_revision_id AND p.sealed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'snapshot_sealed'); END;

CREATE TRIGGER monthly_closing_calculation_items_sealed_insert BEFORE INSERT ON monthly_closing_calculation_items
WHEN EXISTS (SELECT 1 FROM monthly_closing_revisions p WHERE p.id=NEW.closing_revision_id AND p.sealed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'snapshot_sealed'); END;

CREATE TRIGGER monthly_report_snapshots_sealed_insert BEFORE INSERT ON monthly_report_snapshots
WHEN EXISTS (SELECT 1 FROM monthly_report_revisions p WHERE p.id=NEW.report_revision_id AND p.sealed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'snapshot_sealed'); END;

CREATE TRIGGER monthly_report_sources_sealed_insert BEFORE INSERT ON monthly_report_sources
WHEN EXISTS (SELECT 1 FROM monthly_report_revisions p WHERE p.id=NEW.report_revision_id AND p.sealed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'snapshot_sealed'); END;

CREATE TRIGGER report_revision_delete BEFORE DELETE ON monthly_report_revisions
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER report_revision_update BEFORE UPDATE ON monthly_report_revisions
WHEN OLD.sealed_at IS NOT NULL OR NEW.sealed_at IS NULL OR NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.year IS NOT OLD.year OR NEW.month IS NOT OLD.month OR NEW.version IS NOT OLD.version OR NEW.reference_policy_id IS NOT OLD.reference_policy_id OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'report_revision_immutable'); END;

CREATE TRIGGER closing_revision_delete BEFORE DELETE ON monthly_closing_revisions
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER closing_revision_update BEFORE UPDATE ON monthly_closing_revisions
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.monthly_closing_id IS NOT OLD.monthly_closing_id OR NEW.version IS NOT OLD.version OR NEW.submitted_by IS NOT OLD.submitted_by OR NEW.submitted_at IS NOT OLD.submitted_at OR (OLD.sealed_at IS NOT NULL AND NEW.sealed_at IS NOT OLD.sealed_at) OR (OLD.approved_at IS NOT NULL AND (NEW.approved_at IS NOT OLD.approved_at OR NEW.approved_by IS NOT OLD.approved_by)) OR (OLD.returned_at IS NOT NULL AND (NEW.returned_at IS NOT OLD.returned_at OR NEW.returned_by IS NOT OLD.returned_by OR NEW.return_reason IS NOT OLD.return_reason))
BEGIN SELECT RAISE(ABORT, 'closing_revision_immutable'); END;

CREATE TRIGGER closing_initial_state BEFORE INSERT ON monthly_closings
WHEN NEW.status<>'OPEN' OR NEW.current_revision_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'closing_initial_state'); END;

CREATE TRIGGER closing_state_transition BEFORE UPDATE ON monthly_closings
WHEN NEW.store_id IS NOT OLD.store_id OR NEW.year IS NOT OLD.year OR NEW.month IS NOT OLD.month OR NEW.organization_id IS NOT OLD.organization_id OR (OLD.status='OPEN' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status='SUBMITTED') OR (NEW.status<>'OPEN' AND NOT EXISTS (SELECT 1 FROM monthly_closing_revisions r WHERE r.id=NEW.current_revision_id AND r.monthly_closing_id=NEW.id AND r.sealed_at IS NOT NULL AND r.returned_at IS NULL AND (NEW.status<>'APPROVED' OR (r.approved_at IS NOT NULL AND r.approved_by IS NOT NULL))))
BEGIN SELECT RAISE(ABORT, 'closing_invalid_transition'); END;

CREATE TRIGGER report_source_approved BEFORE INSERT ON monthly_report_sources
WHEN NOT EXISTS (SELECT 1 FROM monthly_closing_revisions r JOIN monthly_closings c ON c.id=r.monthly_closing_id JOIN monthly_report_revisions q ON q.id=NEW.report_revision_id WHERE r.id=NEW.closing_revision_id AND c.store_id=NEW.store_id AND c.year=q.year AND c.month=q.month AND c.status='APPROVED' AND c.current_revision_id=r.id AND r.sealed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'report_source_not_current_approved'); END;

CREATE TRIGGER shift_initial_pointers BEFORE INSERT ON shifts
WHEN NEW.draft_revision_id IS NOT NULL OR NEW.published_revision_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'shift_initial_pointers'); END;

CREATE TRIGGER shift_identity_immutable BEFORE UPDATE ON shifts
WHEN NEW.id IS NOT OLD.id OR NEW.store_id IS NOT OLD.store_id OR NEW.local_date IS NOT OLD.local_date OR NEW.organization_id IS NOT OLD.organization_id
BEGIN SELECT RAISE(ABORT, 'shift_identity_immutable'); END;

CREATE TRIGGER shift_template_store BEFORE INSERT ON shift_revisions
WHEN NEW.shift_template_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM shift_templates t JOIN shifts s ON s.store_id=t.store_id WHERE s.id=NEW.shift_id AND t.id=NEW.shift_template_id)
BEGIN SELECT RAISE(ABORT, 'template_store_mismatch'); END;

CREATE TRIGGER publication_item_store_date BEFORE INSERT ON schedule_publication_items
WHEN NOT EXISTS (SELECT 1 FROM shifts s JOIN schedule_publications p ON p.id=NEW.publication_id WHERE s.id=NEW.shift_id AND p.store_id=s.store_id AND s.local_date BETWEEN p.date_from AND p.date_to)
BEGIN SELECT RAISE(ABORT, 'publication_scope_mismatch'); END;

CREATE TRIGGER session_period_store_insert BEFORE INSERT ON work_session_periods
WHEN NOT EXISTS (SELECT 1 FROM work_sessions w JOIN monthly_closings c ON c.store_id=w.store_id WHERE w.id=NEW.work_session_id AND c.id=NEW.monthly_closing_id)
BEGIN SELECT RAISE(ABORT, 'period_store_mismatch'); END;

CREATE TRIGGER session_period_store_update BEFORE UPDATE ON work_session_periods
WHEN NOT EXISTS (SELECT 1 FROM work_sessions w JOIN monthly_closings c ON c.store_id=w.store_id WHERE w.id=NEW.work_session_id AND c.id=NEW.monthly_closing_id)
BEGIN SELECT RAISE(ABORT, 'period_store_mismatch'); END;

CREATE TRIGGER contract_hours_immutable_delete BEFORE DELETE ON contract_hours
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER contract_hours_version_update BEFORE UPDATE ON contract_hours
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.employee_id IS NOT OLD.employee_id OR NEW.weekly_minutes IS NOT OLD.weekly_minutes OR NEW.monthly_limit_minutes IS NOT OLD.monthly_limit_minutes OR NEW.effective_from IS NOT OLD.effective_from OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at OR (OLD.effective_until IS NOT NULL AND NEW.effective_until IS NOT OLD.effective_until)
BEGIN SELECT RAISE(ABORT, 'version_immutable'); END;

CREATE TRIGGER work_policies_immutable_delete BEFORE DELETE ON work_policies
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER work_policies_version_update BEFORE UPDATE ON work_policies
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.store_id IS NOT OLD.store_id OR NEW.meal_deduction_enabled IS NOT OLD.meal_deduction_enabled OR NEW.meal_deduction_minutes IS NOT OLD.meal_deduction_minutes OR NEW.meal_deduction_mode IS NOT OLD.meal_deduction_mode OR NEW.minimum_work_minutes IS NOT OLD.minimum_work_minutes OR NEW.effective_from IS NOT OLD.effective_from OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at OR (OLD.effective_until IS NOT NULL AND NEW.effective_until IS NOT OLD.effective_until)
BEGIN SELECT RAISE(ABORT, 'version_immutable'); END;

CREATE TRIGGER publication_sealed_insert BEFORE INSERT ON schedule_publication_items
WHEN EXISTS (SELECT 1 FROM schedule_publications p WHERE p.id=NEW.publication_id AND p.sealed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'publication_sealed'); END;

CREATE TRIGGER publication_delete BEFORE DELETE ON schedule_publications
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER publication_update BEFORE UPDATE ON schedule_publications
WHEN OLD.sealed_at IS NOT NULL OR NEW.sealed_at IS NULL OR NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.store_id IS NOT OLD.store_id OR NEW.date_from IS NOT OLD.date_from OR NEW.date_to IS NOT OLD.date_to OR NEW.published_by IS NOT OLD.published_by OR NEW.published_at IS NOT OLD.published_at
BEGIN SELECT RAISE(ABORT, 'publication_immutable'); END;

CREATE TRIGGER shift_delete BEFORE DELETE ON shifts
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER closing_delete BEFORE DELETE ON monthly_closings
WHEN 1
BEGIN SELECT RAISE(ABORT, 'immutable_history'); END;

CREATE TRIGGER session_identity_immutable BEFORE UPDATE ON work_sessions
WHEN NEW.id IS NOT OLD.id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.store_id IS NOT OLD.store_id OR NEW.employee_id IS NOT OLD.employee_id
BEGIN SELECT RAISE(ABORT, 'session_identity_immutable'); END;

CREATE TRIGGER attendance_exceptions_insert_session_scope BEFORE INSERT ON attendance_exceptions
WHEN NEW.work_session_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM work_sessions w WHERE w.id=NEW.work_session_id AND w.employee_id=NEW.employee_id AND w.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT, 'session_scope_mismatch'); END;

CREATE TRIGGER attendance_exceptions_update_session_scope BEFORE UPDATE ON attendance_exceptions
WHEN NEW.work_session_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM work_sessions w WHERE w.id=NEW.work_session_id AND w.employee_id=NEW.employee_id AND w.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT, 'session_scope_mismatch'); END;

CREATE TRIGGER correction_requests_insert_session_scope BEFORE INSERT ON correction_requests
WHEN NEW.work_session_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM work_sessions w WHERE w.id=NEW.work_session_id AND w.employee_id=NEW.employee_id AND w.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT, 'session_scope_mismatch'); END;

CREATE TRIGGER correction_requests_update_session_scope BEFORE UPDATE ON correction_requests
WHEN NEW.work_session_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM work_sessions w WHERE w.id=NEW.work_session_id AND w.employee_id=NEW.employee_id AND w.store_id=NEW.store_id)
BEGIN SELECT RAISE(ABORT, 'session_scope_mismatch'); END;

CREATE TRIGGER calculation_policy_scope BEFORE INSERT ON working_time_calculations
WHEN NOT EXISTS (SELECT 1 FROM work_sessions w JOIN work_policies p ON p.store_id=w.store_id WHERE w.id=NEW.work_session_id AND p.id=NEW.work_policy_id AND w.revision=NEW.session_revision AND w.status='COMPLETED') OR (NEW.deduction_override_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM work_deduction_overrides d WHERE d.id=NEW.deduction_override_id AND d.work_session_id=NEW.work_session_id))
BEGIN SELECT RAISE(ABORT, 'calculation_scope_mismatch'); END;

CREATE TRIGGER correction_request_scope BEFORE INSERT ON attendance_corrections
WHEN NEW.correction_request_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM correction_requests r JOIN work_sessions w ON w.employee_id=r.employee_id AND w.store_id=r.store_id WHERE r.id=NEW.correction_request_id AND w.id=NEW.work_session_id AND (r.work_session_id IS NULL OR r.work_session_id=w.id))
BEGIN SELECT RAISE(ABORT, 'correction_scope_mismatch'); END;

CREATE TRIGGER closing_calc_scope BEFORE INSERT ON monthly_closing_calculation_items
WHEN NOT EXISTS (SELECT 1 FROM monthly_closing_revisions r JOIN work_session_periods p ON p.monthly_closing_id=r.monthly_closing_id JOIN working_time_calculations c ON c.work_session_id=p.work_session_id WHERE r.id=NEW.closing_revision_id AND c.id=NEW.calculation_id AND NEW.gross_seconds<=c.gross_seconds AND NEW.deduction_seconds<=c.deduction_seconds AND NEW.net_seconds<=c.net_seconds)
BEGIN SELECT RAISE(ABORT, 'closing_calc_scope_mismatch'); END;

CREATE INDEX ix_stores_org_status ON stores (organization_id,status);

CREATE INDEX ix_network_store ON store_networks (store_id,status);

CREATE INDEX ix_employee_store_reverse ON employee_store_assignments (store_id,status,employee_id);

CREATE INDEX ix_admin_store_reverse ON admin_store_assignments (store_id,admin_id);

CREATE INDEX ix_contract_period ON contract_hours (employee_id,effective_from);

CREATE INDEX ix_recurring_period ON recurring_availabilities (employee_id,day_of_week,effective_from);

CREATE INDEX ix_rec_windows ON recurring_availability_windows (availability_id,start_minute);

CREATE INDEX ix_override_windows ON availability_override_windows (availability_id,start_minute);

CREATE INDEX ix_shift_store_date ON shifts (store_id,local_date);

CREATE INDEX ix_shift_published ON shifts (published_revision_id);

CREATE INDEX ix_shift_rev_employee_time ON shift_revisions (employee_id,start_at,end_at);

CREATE INDEX ix_shift_rev_parent ON shift_revisions (shift_id,created_at);

CREATE INDEX ix_event_employee_time ON attendance_events (employee_id,occurred_at);

CREATE INDEX ix_event_store_time ON attendance_events (store_id,occurred_at);

CREATE INDEX ix_session_store_time ON work_sessions (store_id,started_at);

CREATE INDEX ix_session_employee_time ON work_sessions (employee_id,started_at);

CREATE INDEX ix_exception_store_status ON attendance_exceptions (store_id,status,detected_at);

CREATE INDEX ix_request_store_status ON correction_requests (store_id,status,created_at);

CREATE INDEX ix_policy_period ON work_policies (store_id,effective_from);

CREATE INDEX ix_calc_session ON working_time_calculations (work_session_id,session_revision,calculated_at);

CREATE INDEX ix_deduction_session ON work_deduction_overrides (work_session_id,created_at);

CREATE INDEX ix_period_closing ON work_session_periods (monthly_closing_id,work_session_id);

CREATE INDEX ix_notification_inbox ON notifications (user_id,read_at,created_at);

CREATE INDEX ix_push_user ON push_subscriptions (user_id);

CREATE INDEX ix_outbox_due ON notification_outbox (status,next_attempt_at);

CREATE INDEX ix_audit_entity ON audit_logs (organization_id,entity_type,entity_id,created_at);

CREATE INDEX ix_idempotency_expiry ON idempotency_keys (expires_at);
