CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color_token TEXT,
  icon_name TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color_token TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 100),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 4000),
  mode TEXT NOT NULL CHECK(mode IN ('NOTIFICATION','ALARM')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  lifecycle TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(lifecycle IN ('ACTIVE','TERMINATED','DELETED')),
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('NORMAL','IMPORTANT')),
  alert_settings_json TEXT NOT NULL DEFAULT '{}',
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  terminated_at_ms INTEGER,
  deleted_at_ms INTEGER
);
CREATE TABLE IF NOT EXISTS task_tags (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY(task_id,tag_id)
);
CREATE TABLE IF NOT EXISTS task_rule_segments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  anchor_local_date TEXT NOT NULL,
  local_time TEXT NOT NULL,
  rule_json TEXT NOT NULL,
  effective_from_local_date TEXT NOT NULL,
  effective_until_exclusive_local_date TEXT,
  rule_revision INTEGER NOT NULL DEFAULT 1,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  CHECK(effective_until_exclusive_local_date IS NULL OR
        effective_until_exclusive_local_date > effective_from_local_date)
);
CREATE TABLE IF NOT EXISTS occurrence_overrides (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  rule_segment_id TEXT NOT NULL REFERENCES task_rule_segments(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('SKIP','MOVE')),
  override_local_datetime TEXT,
  reason TEXT NOT NULL DEFAULT '',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE(task_id,rule_segment_id,cycle_key),
  CHECK((kind='MOVE' AND override_local_datetime IS NOT NULL) OR
        (kind='SKIP' AND override_local_datetime IS NULL))
);
CREATE TABLE IF NOT EXISTS occurrences (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  rule_segment_id TEXT NOT NULL REFERENCES task_rule_segments(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  title_snapshot TEXT NOT NULL,
  nominal_local_datetime TEXT NOT NULL,
  effective_local_datetime TEXT NOT NULL,
  nominal_due_at_ms INTEGER NOT NULL,
  effective_due_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(status IN ('PENDING','SNOOZED','COMPLETED','SKIPPED','MISSED')),
  delivery_count INTEGER NOT NULL DEFAULT 0 CHECK(delivery_count >= 0),
  last_attempt_at_ms INTEGER,
  next_alert_at_ms INTEGER,
  next_attempt_kind TEXT CHECK(next_attempt_kind IN ('INITIAL','AUTO_RETRY','MANUAL_SNOOZE','NOTIFICATION_RETRY')),
  completed_at_ms INTEGER,
  skipped_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE(task_id,rule_segment_id,cycle_key)
);
CREATE TABLE IF NOT EXISTS alert_attempts (
  id TEXT PRIMARY KEY,
  occurrence_id TEXT NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
  attempt_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK(kind IN ('INITIAL','AUTO_RETRY','MANUAL_SNOOZE','NOTIFICATION_RETRY')),
  planned_at_ms INTEGER NOT NULL,
  fired_at_ms INTEGER,
  finished_at_ms INTEGER,
  state TEXT NOT NULL CHECK(state IN ('PLANNED','FIRED','STOPPED','CANCELLED','FAILED')),
  error_code TEXT,
  created_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ring_sessions (
  id TEXT PRIMARY KEY,
  started_at_ms INTEGER NOT NULL,
  auto_stop_at_ms INTEGER NOT NULL,
  stopped_at_ms INTEGER,
  state TEXT NOT NULL CHECK(state IN ('ACTIVE','STOPPED','INTERRUPTED')),
  created_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ring_session_items (
  ring_session_id TEXT NOT NULL REFERENCES ring_sessions(id) ON DELETE CASCADE,
  occurrence_id TEXT NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
  handled_at_ms INTEGER,
  PRIMARY KEY(ring_session_id,occurrence_id)
);
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled_wake (
  id INTEGER PRIMARY KEY CHECK(id=1),
  schedule_generation INTEGER NOT NULL DEFAULT 0,
  due_at_ms INTEGER,
  needs_reconcile INTEGER NOT NULL DEFAULT 1 CHECK(needs_reconcile IN (0,1)),
  schedule_state TEXT NOT NULL DEFAULT 'NOT_SCHEDULED'
    CHECK(schedule_state IN ('NOT_SCHEDULED','SCHEDULED','DEGRADED','ERROR')),
  error_code TEXT,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS command_log (
  command_id TEXT PRIMARY KEY,
  command_type TEXT NOT NULL,
  entity_id TEXT,
  result_json TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reconciliation_log (
  id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('OK','DEGRADED','ERROR')),
  detail_code TEXT
);
CREATE TABLE IF NOT EXISTS backup_import_log (
  id TEXT PRIMARY KEY,
  source_sha256 TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('MERGE','REPLACE')),
  conflict_policy TEXT NOT NULL,
  imported_at_ms INTEGER NOT NULL,
  summary_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_task_list ON tasks(lifecycle,enabled,priority,updated_at_ms);
CREATE INDEX IF NOT EXISTS idx_rule_segments_task ON task_rule_segments(task_id,effective_from_local_date);
CREATE INDEX IF NOT EXISTS idx_occurrences_due ON occurrences(status,next_alert_at_ms);
CREATE INDEX IF NOT EXISTS idx_occurrences_task_due ON occurrences(task_id,effective_due_at_ms);
CREATE INDEX IF NOT EXISTS idx_occurrences_history ON occurrences(status,completed_at_ms);
CREATE INDEX IF NOT EXISTS idx_attempt_occurrence ON alert_attempts(occurrence_id,planned_at_ms);
CREATE INDEX IF NOT EXISTS idx_task_tags_tag ON task_tags(tag_id,task_id);
CREATE INDEX IF NOT EXISTS idx_override_task ON occurrence_overrides(task_id,cycle_key);
CREATE INDEX IF NOT EXISTS idx_reconcile_time ON reconciliation_log(created_at_ms);
