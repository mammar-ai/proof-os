-- Proof OS — Core Schema (PostgreSQL 14+, tested against Supabase defaults)
-- Run top to bottom in a fresh schema. Rename tables/columns to match your
-- ORM's convention (TypeORM/Prisma) if needed — this is intentionally ORM-agnostic.

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- for gen_random_uuid(); harmless if already built in

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  display_name TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  identity_statement TEXT,             -- "I'm someone who ___"
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- CHECKLISTS
-- ============================================================
CREATE TABLE checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_description TEXT,            -- "when do I run this"
  checklist_type TEXT NOT NULL CHECK (checklist_type IN ('do_confirm','read_do')),
  known_failure_prevented TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_id UUID NOT NULL REFERENCES checklists(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL,          -- 1-9, display order
  content TEXT NOT NULL,
  is_killer_item BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE checklist_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_id UUID NOT NULL REFERENCES checklists(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  run_date DATE NOT NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  UNIQUE (checklist_id, run_date)       -- one run per checklist per day (MVP simplification)
);

CREATE TABLE checklist_run_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_run_id UUID NOT NULL REFERENCES checklist_runs(id) ON DELETE CASCADE,
  checklist_item_id UUID NOT NULL REFERENCES checklist_items(id) ON DELETE CASCADE,
  is_checked BOOLEAN NOT NULL DEFAULT FALSE,
  checked_at TIMESTAMPTZ
);

CREATE INDEX idx_checklist_runs_user_date ON checklist_runs(user_id, run_date);

-- ============================================================
-- HABITS
-- ============================================================
CREATE TABLE habits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE habit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id UUID NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (habit_id, log_date)
);

CREATE INDEX idx_habit_logs_habit_date ON habit_logs(habit_id, log_date);

-- ============================================================
-- METRICS (net worth, deep-work hours, or any custom time series)
-- ============================================================
CREATE TABLE metric_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                  -- e.g. "Net Worth (INR)"
  unit TEXT,                           -- "INR", "hours", "count"
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE metric_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_definition_id UUID NOT NULL REFERENCES metric_definitions(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL,
  value NUMERIC NOT NULL,
  UNIQUE (metric_definition_id, entry_date)
);

-- ============================================================
-- DECISION JOURNAL
-- ============================================================
CREATE TABLE decision_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision_date DATE NOT NULL,
  decision_summary TEXT NOT NULL,
  context TEXT,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,   -- [{"label": "...", "description": "..."}]
  chosen_option TEXT NOT NULL,
  chosen_rationale TEXT,
  expected_outcome TEXT NOT NULL,
  confidence_pct SMALLINT CHECK (confidence_pct BETWEEN 0 AND 100),
  key_assumptions TEXT,
  emotional_state TEXT CHECK (emotional_state IN ('calm','rushed','pressured','excited','tired','other')),
  review_due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE decision_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_entry_id UUID NOT NULL REFERENCES decision_entries(id) ON DELETE CASCADE,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actual_outcome TEXT NOT NULL,
  was_good_decision BOOLEAN,          -- process quality, independent of outcome luck
  lesson TEXT
);

CREATE INDEX idx_decision_pending_review
  ON decision_entries(user_id, review_due_date)
  WHERE status = 'pending_review';

-- ============================================================
-- AI REVIEW SESSIONS (chat/voice-conducted interviews)
-- ============================================================
CREATE TABLE ai_review_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_type TEXT NOT NULL CHECK (session_type IN ('weekly_review','decision_capture','checklist_debrief')),
  modality TEXT NOT NULL CHECK (modality IN ('voice','chat')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  transcript TEXT,
  structured_extraction JSONB,
  model_used TEXT,                     -- e.g. "claude-sonnet-5"
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','failed'))
);

-- ============================================================
-- WEEKLY REVIEWS
-- ============================================================
CREATE TABLE weekly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,
  wins JSONB NOT NULL DEFAULT '[]'::jsonb,
  promises_kept JSONB NOT NULL DEFAULT '[]'::jsonb,
  promises_broken JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_3_next_week JSONB NOT NULL DEFAULT '[]'::jsonb,
  saying_no_to TEXT,
  checklist_updates_needed TEXT,
  drained_by TEXT,
  energized_by TEXT,
  identity_sentence TEXT,
  ai_session_id UUID REFERENCES ai_review_sessions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start_date)
);

-- ============================================================
-- AI-GENERATED INSIGHTS (pattern synthesis across the data)
-- ============================================================
CREATE TABLE ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  insight_type TEXT NOT NULL CHECK (insight_type IN ('weekly_pattern','monthly_pattern','decision_calibration')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  content TEXT NOT NULL,
  model_used TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- USEFUL VIEWS
-- ============================================================

-- Decision calibration: how often "good decision" judgment matched confidence
CREATE VIEW decision_calibration AS
SELECT
  de.user_id,
  COUNT(*) FILTER (WHERE dr.was_good_decision IS NOT NULL) AS reviewed_count,
  ROUND(AVG(CASE WHEN dr.was_good_decision THEN 1 ELSE 0 END) * 100, 1) AS good_decision_rate_pct,
  ROUND(AVG(de.confidence_pct), 1) AS avg_confidence_pct
FROM decision_entries de
JOIN decision_reviews dr ON dr.decision_entry_id = de.id
GROUP BY de.user_id;

-- Habit completion, trailing 7 days
CREATE VIEW habit_completion_7d AS
SELECT
  h.user_id,
  h.id AS habit_id,
  h.name,
  COUNT(hl.*) FILTER (
    WHERE hl.completed AND hl.log_date >= CURRENT_DATE - INTERVAL '7 days'
  ) AS completed_last_7d
FROM habits h
LEFT JOIN habit_logs hl ON hl.habit_id = h.id
WHERE h.is_archived = FALSE
GROUP BY h.user_id, h.id, h.name;
