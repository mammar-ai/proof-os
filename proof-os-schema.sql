-- ============================================================================
-- Proof OS — Complete Database Schema
-- PostgreSQL 15+ / Supabase. Executes top-to-bottom on a fresh Supabase project.
--
-- Companion documents (same repo root):
--   proof-os-prd.md                — product requirements, scope, phasing
--   proof-os-experience-design.md  — the Ring, the Docket, Judgment Rating,
--                                    the five moments, Integrity Constitution,
--                                    notification rules, onboarding script
--   proof-os-ai-architecture.md    — BYOK multi-provider AI, adapter layer,
--                                    two-pass pattern, insight quality bar
--
-- Stack context: NestJS backend (service-role writes for all system-computed
-- tables), Next.js frontend (supabase-js reads under RLS), PostgreSQL via
-- Supabase, BYOK multi-provider AI (Anthropic / OpenAI / Google / OpenRouter /
-- custom OpenAI-compatible endpoint).
--
-- Conventions used throughout this file:
--
-- 1. TIMEZONE-AWARE DAY BOUNDARIES. Every DATE column that represents "a day
--    in the user's life" (run_date, log_date, entry_date, decision_date,
--    review_due_date, week_start_date, consumed_on, last_qualifying_date) is
--    computed by the APPLICATION LAYER in the user's timezone (users.timezone),
--    never from server time. The database stores the resolved DATE and does not
--    attempt timezone math. Views that use CURRENT_DATE are server-date
--    approximations; the application applies user-timezone precision where a
--    day boundary is user-visible (ring closure, docket due-ness).
--
-- 2. ROW LEVEL SECURITY. Every user-scoped table has RLS enabled with policies
--    keyed on auth.uid(). public.users.id equals auth.uid() (the row mirrors
--    auth.users). Two policy shapes:
--      - owner-CRUD  (FOR ALL): tables the user edits directly.
--      - owner-read  (FOR SELECT only): system-computed tables (Judgment
--        Rating, the Ring, Receipts, Week Cards, notification outbox, AI
--        tables). Writes happen exclusively through the NestJS backend using
--        the Supabase service role (which bypasses RLS). This is a structural
--        guarantee of the Integrity Constitution: the client cannot forge a
--        ring day, a freeze, a rating change, or a receipt.
--
-- 3. INTEGRITY CONSTITUTION (schema-relevant rules; full text in
--    proof-os-experience-design.md):
--      - Confidence % and expected outcome are IMMUTABLE once sealed
--        (enforced by the enforce_decision_seal trigger below).
--      - Every celebratory moment carries a tappable receipt: evidence_refs
--        is NOT NULL wherever a reward artifact is stored.
--      - Notifications only ever reference an artifact the user created:
--        notification_outbox.artifact_type / artifact_id are NOT NULL.
--      - Self-reports pay nothing: self-report columns (emotional_state,
--        drained_by, energized_by, was_good_decision) are never inputs to the
--        reward engine. The rules engine reads artifacts, never these fields.
--
-- 4. updated_at maintenance: one trigger function (set_updated_at), attached
--    per table to every table that receives UPDATEs. Append-only tables
--    (rating_history, receipts) deliberately have no updated_at.
--
-- 5. DATA API PRIVILEGE GRANTS (see the dedicated section before VIEWS).
--    RLS policies alone do NOT grant table access -- Postgres requires an
--    explicit GRANT before any policy is ever evaluated, and current
--    Supabase default-ACL policy denies anon/authenticated/service_role all
--    CRUD by default on tables created by the `postgres` role. This was
--    discovered the hard way (every insert failed with "permission denied")
--    while building Milestone 1 -- confirmed via `select * from
--    pg_default_acl`. ANY NEW TABLE added to this schema needs a GRANT
--    matching its RLS shape in the same migration that creates it, or every
--    query against it will fail regardless of how correct its policy is.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid(); no-op if built in


-- ============================================================================
-- HELPER TRIGGER FUNCTIONS
-- ============================================================================

-- Single shared updated_at maintainer; attach with a per-table BEFORE UPDATE
-- trigger. Never set updated_at from application code.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Seal immutability (Integrity Constitution rule: "Confidence % and expected
-- outcome are immutable once sealed"). Once decision_entries.sealed_at is set:
--   - confidence_pct, expected_outcome, chosen_option can never change;
--   - sealed_at itself can never be altered or cleared (otherwise the seal
--     could be trivially bypassed by unsealing, editing, resealing).
-- The application enforces the same rule in its own validation layer; this
-- trigger is the backstop so no code path — including service-role writes —
-- can rewrite history. Post-seal edits to OTHER fields (e.g. extending
-- review_due_date from the Docket's "still unresolved — extend 30 days"
-- action, or status flipping to 'reviewed') remain allowed.
CREATE OR REPLACE FUNCTION enforce_decision_seal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.sealed_at IS NOT NULL THEN
    IF NEW.sealed_at IS DISTINCT FROM OLD.sealed_at THEN
      RAISE EXCEPTION 'decision % is sealed: sealed_at cannot be changed or cleared', OLD.id;
    END IF;
    IF NEW.confidence_pct IS DISTINCT FROM OLD.confidence_pct THEN
      RAISE EXCEPTION 'decision % is sealed: confidence_pct is immutable', OLD.id;
    END IF;
    IF NEW.expected_outcome IS DISTINCT FROM OLD.expected_outcome THEN
      RAISE EXCEPTION 'decision % is sealed: expected_outcome is immutable', OLD.id;
    END IF;
    IF NEW.chosen_option IS DISTINCT FROM OLD.chosen_option THEN
      RAISE EXCEPTION 'decision % is sealed: chosen_option is immutable', OLD.id;
    END IF;
    IF NEW.domain IS DISTINCT FROM OLD.domain THEN
      RAISE EXCEPTION 'decision % is sealed: domain is immutable', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


-- ============================================================================
-- USERS
-- ============================================================================
-- Mirrors auth.users one-to-one: id IS auth.uid(). This profile row (and the
-- matching user_settings row) is created automatically by the
-- handle_new_user trigger below, not by application code. email is
-- duplicated from auth.users for query convenience.
CREATE TABLE users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT,

  -- IANA timezone name (e.g. 'Asia/Kolkata'). THE source of truth for every
  -- user-facing day boundary in this schema. All DATE columns below are
  -- resolved against this timezone by the application layer.
  timezone TEXT NOT NULL DEFAULT 'UTC',

  -- "I'm someone who ___" — the current identity sentence. Proposable only
  -- with >= 2 cited log entries (see weekly_reviews.identity_citations and
  -- week_cards.identity_citations).
  identity_statement TEXT,

  -- Pick Your Proof (onboarding step 1): the failure-mode archetype the user
  -- selected from the six first-person cards, or their free-text variant.
  -- NULL until chosen. Personalizes surfaced checklist templates, the
  -- suggested habit/metric, and AI tone. Stored as short text, not an enum,
  -- because free text is a first-class input.
  archetype TEXT,

  -- Set when the Verdict Zero onboarding flow completes (The Receipt screen).
  -- NULL means onboarding is unfinished or was abandoned.
  onboarding_completed_at TIMESTAMPTZ,

  -- Settings -> Unlocks "Unlock everything" one-tap override (experience doc
  -- S5.5). NULL = normal progressive-disclosure gating (calibration curve at
  -- 10 grades, Brier trendline at 25, domain breakdown at 50, weekly review
  -- on the first Sunday) still applies. Set = every gated surface renders
  -- its real (possibly sparse) content immediately.
  unlocked_everything_at TIMESTAMPTZ,

  -- Full onboarding resumability (M5 continuation): the exact in-progress
  -- step, written by the client on every step transition. NULL for accounts
  -- that started onboarding before this column existed, or haven't started
  -- -- resolveResumeStep() falls back to its derived-state heuristic then.
  onboarding_current_step TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Auto-create public.users + public.user_settings on signup. Standard
-- Supabase pattern: a trigger on auth.users guarantees the profile row
-- exists no matter how the user authenticates (magic link today, OAuth
-- later). SECURITY DEFINER is required because the trigger fires as part of
-- an insert into auth.users (a different role) and must write into
-- public.users/user_settings despite RLS. A trigger has no HTTP context, so
-- it cannot know the browser's timezone — timezone stays at its column
-- default ('UTC') here; the client PATCHes the real value in immediately
-- after login.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email)
  VALUES (new.id, new.email);

  INSERT INTO public.user_settings (user_id)
  VALUES (new.id);

  RETURN new;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ============================================================================
-- USER SETTINGS (Operating Schedule, Verdict Drops, quiet hours)
-- ============================================================================
-- One row per user, created by the backend at signup with defaults.
CREATE TABLE user_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,

  -- Operating Schedule: up to 2 pre-declared rest days per week that do not
  -- break the Ring streak. ISO weekday numbers: 1 = Monday ... 7 = Sunday.
  -- The <= 2 limit and the value range are schema-enforced.
  rest_days SMALLINT[] NOT NULL DEFAULT '{}',
  CONSTRAINT rest_days_max_two CHECK (cardinality(rest_days) <= 2),
  CONSTRAINT rest_days_iso_range CHECK (rest_days <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),

  -- Verdict Drops: due decisions batch to a user-chosen ritual slot.
  -- Default Thursday 18:00 (user's timezone). Max 2 drops per week is
  -- scheduler logic, not schema. ISO weekday: 1 = Monday ... 7 = Sunday.
  verdict_drop_dow SMALLINT NOT NULL DEFAULT 4
    CHECK (verdict_drop_dow BETWEEN 1 AND 7),
  verdict_drop_time TIME NOT NULL DEFAULT '18:00',

  -- Quiet hours are DEFAULT-ON per the notification constitution. The window
  -- may cross midnight (start > end means "22:00 through 08:00 next day").
  -- Interpreted in the user's timezone by the notification scheduler.
  quiet_hours_start TIME NOT NULL DEFAULT '22:00',
  quiet_hours_end TIME NOT NULL DEFAULT '08:00',

  -- Master switch. Per-trigger mutes are application state layered on top of
  -- the template whitelist (see notification_outbox).
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,

  -- The "ring expiring within 3 hours" push is OPT-IN, hence default FALSE.
  ring_expiry_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,

  -- Per-user muted template keys (M6). Checked by every producer before
  -- inserting an outbox row for that key -- muting verdict-due pushes never
  -- touches review pushes, per the experience doc's per-trigger mute rule.
  muted_templates TEXT[] NOT NULL DEFAULT '{}',

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON user_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- CHECKLISTS (user-owned; templates are a separate global table further down)
-- ============================================================================
CREATE TABLE checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_description TEXT,            -- "when do I run this"
  checklist_type TEXT NOT NULL CHECK (checklist_type IN ('do_confirm','read_do')),
  known_failure_prevented TEXT,        -- the failure mode this checklist exists to stop
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_checklists_user ON checklists(user_id);

CREATE TRIGGER trg_checklists_updated_at
  BEFORE UPDATE ON checklists
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_id UUID NOT NULL REFERENCES checklists(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL,          -- 1-9, display order
  content TEXT NOT NULL,
  -- The one step that, if skipped, causes the failure this checklist exists
  -- to prevent. AI-drafted checklists always nominate one. At most one per
  -- checklist is schema-enforced (partial unique index below); "exactly one"
  -- is enforced at save time by the application.
  is_killer_item BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_checklist_items_checklist ON checklist_items(checklist_id);
CREATE UNIQUE INDEX uq_checklist_items_one_killer
  ON checklist_items(checklist_id) WHERE is_killer_item;

CREATE TRIGGER trg_checklist_items_updated_at
  BEFORE UPDATE ON checklist_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE checklist_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_id UUID NOT NULL REFERENCES checklists(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Computed in the USER'S timezone (users.timezone) by the application
  -- layer, never server time. A run started at 23:30 in Mumbai belongs to
  -- that Mumbai date regardless of where the server sits. This is what makes
  -- the Ring honest across timezones.
  run_date DATE NOT NULL,

  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,            -- non-null completed run = a Ring-qualifying act
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- One run per checklist per day (MVP simplification; revisit only if real
  -- usage demands multiple same-day runs).
  UNIQUE (checklist_id, run_date)
);

CREATE INDEX idx_checklist_runs_user_date ON checklist_runs(user_id, run_date);

CREATE TRIGGER trg_checklist_runs_updated_at
  BEFORE UPDATE ON checklist_runs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE checklist_run_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_run_id UUID NOT NULL REFERENCES checklist_runs(id) ON DELETE CASCADE,
  checklist_item_id UUID NOT NULL REFERENCES checklist_items(id) ON DELETE CASCADE,
  is_checked BOOLEAN NOT NULL DEFAULT FALSE,
  checked_at TIMESTAMPTZ               -- serves as the change timestamp; no updated_at needed
);

CREATE INDEX idx_checklist_run_items_run ON checklist_run_items(checklist_run_id);
CREATE INDEX idx_checklist_run_items_item ON checklist_run_items(checklist_item_id);
-- One row per item per run (found missing while building Milestone 2's run-toggle
-- logic, which needs a safe upsert target). Also the correct integrity rule: a
-- checkbox's state for a given run is singular, never duplicated.
CREATE UNIQUE INDEX uq_checklist_run_items_run_item
  ON checklist_run_items(checklist_run_id, checklist_item_id);


-- ============================================================================
-- CHECKLIST TEMPLATES (GLOBAL — no user_id; read-only starter library)
-- ============================================================================
-- Solves the day-one blank page. Surfaced during onboarding (filtered and
-- ordered by Pick Your Proof archetype in the application layer) and from the
-- checklist creation screen. Copying a template into `checklists` is an app
-- operation; templates themselves are managed by migration only.
CREATE TABLE checklist_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  trigger_description TEXT NOT NULL,
  checklist_type TEXT NOT NULL CHECK (checklist_type IN ('do_confirm','read_do')),
  known_failure_prevented TEXT NOT NULL,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE checklist_template_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES checklist_templates(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL,
  content TEXT NOT NULL,
  is_killer_item BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_checklist_template_items_template
  ON checklist_template_items(template_id);
-- Exactly one killer item per template; "at most one" is schema-enforced.
CREATE UNIQUE INDEX uq_template_items_one_killer
  ON checklist_template_items(template_id) WHERE is_killer_item;

-- ---------------------------------------------------------------------------
-- Starter library seed data: 4 templates, 5-7 items each, exactly one killer
-- item per template. Fixed UUIDs so item inserts and future migrations can
-- reference them deterministically.
-- ---------------------------------------------------------------------------
INSERT INTO checklist_templates (id, slug, name, trigger_description, checklist_type, known_failure_prevented, sort_order) VALUES
  ('c0de0000-0000-4000-8000-000000000001', 'morning-launch', 'Morning Launch',
   'Run at the start of every workday, before the first work block.',
   'read_do',
   'Days that start reactive and never recover.', 1),
  ('c0de0000-0000-4000-8000-000000000002', 'pre-ship', 'Pre-Ship',
   'Run before releasing any change to production.',
   'do_confirm',
   'Shipping a change with no tested rollback path.', 2),
  ('c0de0000-0000-4000-8000-000000000003', 'weekly-shutdown', 'Weekly Shutdown',
   'Run at the end of the last workday of the week.',
   'read_do',
   'Weeks that end without a plan, so Monday starts from zero.', 3),
  ('c0de0000-0000-4000-8000-000000000004', 'pre-decision', 'Pre-Decision',
   'Run before sealing any decision with meaningful stakes.',
   'read_do',
   'Deciding without a falsifiable expected outcome.', 4);

-- Morning Launch (6 items; killer = the day's one must-win outcome)
INSERT INTO checklist_template_items (template_id, position, content, is_killer_item) VALUES
  ('c0de0000-0000-4000-8000-000000000001', 1, 'Review today''s calendar for commitments and conflicts.', FALSE),
  ('c0de0000-0000-4000-8000-000000000001', 2, 'Sweep yesterday''s unfinished items: reschedule or drop each one.', FALSE),
  ('c0de0000-0000-4000-8000-000000000001', 3, 'Write down the single must-win outcome for today.', TRUE),
  ('c0de0000-0000-4000-8000-000000000001', 4, 'Put the phone out of reach for the first work block.', FALSE),
  ('c0de0000-0000-4000-8000-000000000001', 5, 'Block the first 90 minutes on the calendar for the must-win outcome.', FALSE),
  ('c0de0000-0000-4000-8000-000000000001', 6, 'Start the first work block within 15 minutes of finishing this list.', FALSE);

-- Pre-Ship (6 items; killer = rollback path)
INSERT INTO checklist_template_items (template_id, position, content, is_killer_item) VALUES
  ('c0de0000-0000-4000-8000-000000000002', 1, 'All tests pass locally and in CI.', FALSE),
  ('c0de0000-0000-4000-8000-000000000002', 2, 'Change reviewed by someone else, or self-reviewed after 30 minutes away from it.', FALSE),
  ('c0de0000-0000-4000-8000-000000000002', 3, 'Rollback path exists, is written down, and has been exercised at least once.', TRUE),
  ('c0de0000-0000-4000-8000-000000000002', 4, 'Error monitoring and alerting cover the changed code path.', FALSE),
  ('c0de0000-0000-4000-8000-000000000002', 5, 'Migrations and config changes verified against production settings.', FALSE),
  ('c0de0000-0000-4000-8000-000000000002', 6, 'Changelog or announcement note drafted for anyone affected.', FALSE);

-- Weekly Shutdown (6 items; killer = next week's top 3)
INSERT INTO checklist_template_items (template_id, position, content, is_killer_item) VALUES
  ('c0de0000-0000-4000-8000-000000000003', 1, 'Sweep inbox and open loops into one list.', FALSE),
  ('c0de0000-0000-4000-8000-000000000003', 2, 'Review next week''s calendar for conflicts and preparation needed.', FALSE),
  ('c0de0000-0000-4000-8000-000000000003', 3, 'Write down the top 3 outcomes for next week.', TRUE),
  ('c0de0000-0000-4000-8000-000000000003', 4, 'Check the Docket: grade or extend any verdicts due this week.', FALSE),
  ('c0de0000-0000-4000-8000-000000000003', 5, 'Name one thing to say no to next week.', FALSE),
  ('c0de0000-0000-4000-8000-000000000003', 6, 'Clear the workspace and close all open tabs and documents.', FALSE);

-- Pre-Decision (7 items; killer = the tripwire)
INSERT INTO checklist_template_items (template_id, position, content, is_killer_item) VALUES
  ('c0de0000-0000-4000-8000-000000000004', 1, 'Write the decision in one sentence.', FALSE),
  ('c0de0000-0000-4000-8000-000000000004', 2, 'List at least two real options, including "do nothing".', FALSE),
  ('c0de0000-0000-4000-8000-000000000004', 3, 'Record the expected outcome and a confidence percentage.', FALSE),
  ('c0de0000-0000-4000-8000-000000000004', 4, 'Name the key assumptions that must hold for this to work.', FALSE),
  ('c0de0000-0000-4000-8000-000000000004', 5, 'Write the tripwire: the observable result that would prove this decision wrong.', TRUE),
  ('c0de0000-0000-4000-8000-000000000004', 6, 'Note current emotional state; postpone if rushed and the stakes allow it.', FALSE),
  ('c0de0000-0000-4000-8000-000000000004', 7, 'Set the review date before sealing.', FALSE);


-- ============================================================================
-- HABITS
-- ============================================================================
CREATE TABLE habits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Composite uniqueness target so child rows can carry a schema-verified
  -- denormalized user_id (see habit_logs).
  UNIQUE (id, user_id)
);

CREATE INDEX idx_habits_user ON habits(user_id);

CREATE TRIGGER trg_habits_updated_at
  BEFORE UPDATE ON habits
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE habit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id UUID NOT NULL,

  -- Denormalized from habits.user_id so RLS is a direct column comparison
  -- instead of a per-row EXISTS subquery. The composite FK below guarantees
  -- it can never disagree with the parent habit's owner.
  user_id UUID NOT NULL,

  -- Computed in the USER'S timezone (users.timezone) by the application
  -- layer, never server time. See file header, convention 1.
  log_date DATE NOT NULL,

  completed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (habit_id, log_date),
  FOREIGN KEY (habit_id, user_id) REFERENCES habits(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_habit_logs_habit_date ON habit_logs(habit_id, log_date);
CREATE INDEX idx_habit_logs_user_date ON habit_logs(user_id, log_date);

CREATE TRIGGER trg_habit_logs_updated_at
  BEFORE UPDATE ON habit_logs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- METRICS (net worth, deep-work hours, or any custom numeric time series)
-- ============================================================================
CREATE TABLE metric_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                  -- e.g. "Net Worth (INR)"
  unit TEXT,                           -- "INR", "hours", "count"
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_metric_definitions_user ON metric_definitions(user_id);

CREATE TRIGGER trg_metric_definitions_updated_at
  BEFORE UPDATE ON metric_definitions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE metric_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_definition_id UUID NOT NULL REFERENCES metric_definitions(id) ON DELETE CASCADE,

  -- Computed in the USER'S timezone (users.timezone) by the application
  -- layer, never server time.
  entry_date DATE NOT NULL,

  value NUMERIC NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (metric_definition_id, entry_date)
);

CREATE TRIGGER trg_metric_entries_updated_at
  BEFORE UPDATE ON metric_entries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- DECISION JOURNAL (the Docket's source; Judgment Rating's raw material)
-- ============================================================================
CREATE TABLE decision_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Computed in the USER'S timezone by the application layer.
  decision_date DATE NOT NULL,

  decision_summary TEXT NOT NULL,
  context TEXT,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,   -- [{"label": "...", "description": "..."}]
  chosen_option TEXT NOT NULL,                  -- IMMUTABLE after sealed_at (trigger-enforced)
  chosen_rationale TEXT,
  expected_outcome TEXT NOT NULL,               -- IMMUTABLE after sealed_at (trigger-enforced)

  -- The confidence the user recorded at capture. Locked at seal time; this is
  -- the `c` in the Brier score b = (c/100 - o)^2 that drives Judgment Rating.
  -- NOT NULL: a decision without a confidence cannot produce a verdict.
  -- IMMUTABLE after sealed_at (trigger-enforced).
  confidence_pct SMALLINT NOT NULL CHECK (confidence_pct BETWEEN 0 AND 100),

  key_assumptions TEXT,

  -- The observable result that would prove this decision wrong ("If we're
  -- still fixing their code in May, I was wrong"). Quoted verbatim in verdict
  -- notifications, which makes them land.
  tripwire TEXT,

  -- Self-report of state at capture. Integrity Constitution: this can NEVER
  -- gate or feed a reward; the rules engine is structurally unable to read it.
  emotional_state TEXT CHECK (emotional_state IN ('calm','rushed','pressured','excited','tired','other')),

  -- When the Docket surfaces this decision for grading. Computed in the
  -- USER'S timezone. The guilt-free "still unresolved — extend 30 days"
  -- action moves this date; it remains editable after sealing.
  review_due_date DATE NOT NULL,

  -- TRUE only for the Verdict Zero onboarding decision: retro-graded (made
  -- 6+ months ago, outcome already known). Seed decisions weigh 25% in the
  -- Judgment Rating and are labeled "seed" in the UI. Set together with
  -- stakes_tier = 'seed'; the two must agree (application invariant).
  is_seed BOOLEAN NOT NULL DEFAULT FALSE,

  -- Rating weight class, resolved at seal time:
  --   'standard' — full weight (1.0)
  --   'sprint'   — review gap < 7 days (e.g. the 48-hour One Live Wire
  --                micro-decision); rating moves at 50% weight; max 2 sprints
  --                count toward the 10-grade calibration-curve unlock
  --                (unlock counting is application logic)
  --   'seed'     — retro-graded Verdict Zero decision; 25% weight
  stakes_tier TEXT NOT NULL DEFAULT 'standard'
    CHECK (stakes_tier IN ('standard','sprint','seed')),

  -- Category for the per-domain calibration breakdown (experience doc S5.5).
  -- NULL for historical decisions and every onboarding-created decision
  -- (seed/live-wire/micro stay frictionless by design) -- shown as
  -- unclassified in the breakdown. IMMUTABLE after sealed_at (trigger-
  -- enforced), same as confidence_pct/expected_outcome/chosen_option: set at
  -- capture time, before the outcome is known.
  domain TEXT CHECK (domain IN ('work','financial','relationship','health','other')),

  -- THE IMMUTABILITY BOUNDARY. NULL = draft (still editable). Once set, the
  -- enforce_decision_seal trigger rejects any change to confidence_pct,
  -- expected_outcome, chosen_option, or sealed_at itself. Sealing is the
  -- Sealed Verdict contract: the prediction is locked before reality answers.
  sealed_at TIMESTAMPTZ,

  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review','reviewed')),

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Composite uniqueness target for the denormalized user_id on
  -- decision_reviews (same pattern as habits/habit_logs).
  UNIQUE (id, user_id)
);

-- Feeds the Docket: pending sealed decisions ordered by due date.
CREATE INDEX idx_decision_pending_review
  ON decision_entries(user_id, review_due_date)
  WHERE status = 'pending_review';

CREATE INDEX idx_decision_entries_user_date
  ON decision_entries(user_id, decision_date);

CREATE TRIGGER trg_decision_entries_updated_at
  BEFORE UPDATE ON decision_entries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The immutability backstop. Fires on EVERY update, including service-role
-- writes; see enforce_decision_seal() above.
CREATE TRIGGER trg_decision_entries_seal
  BEFORE UPDATE ON decision_entries
  FOR EACH ROW EXECUTE FUNCTION enforce_decision_seal();

-- One grading (Sealed Verdict) per decision. MVP assumes exactly one review
-- row per decision: the single allowed post-reveal revision UPDATES this row
-- in place and sets revised_after_reveal = TRUE. Drop the UNIQUE constraint
-- if multi-touch reviews (30-day + 90-day check-ins) land in a later phase.
CREATE TABLE decision_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_entry_id UUID NOT NULL,

  -- Denormalized from decision_entries.user_id for direct-column RLS; the
  -- composite FK guarantees it matches the parent decision's owner.
  user_id UUID NOT NULL,

  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actual_outcome TEXT NOT NULL,        -- what actually happened, recorded blind (step 1 of grading)

  -- The OUTCOME grade against the recorded expected outcome:
  --   0 = missed, 0.5 = partial, 1 = hit. This is `o` in the Brier score and
  -- the ONLY self-assessment that feeds the Judgment Rating.
  outcome_score NUMERIC(2,1) NOT NULL CHECK (outcome_score IN (0, 0.5, 1)),

  -- The PROCESS grade ("good decision independent of luck?"). Integrity
  -- Constitution: this NEVER moves the rating — honest self-criticism costs
  -- exactly nothing. Kept for the user's own record and AI reflection only.
  was_good_decision BOOLEAN,

  lesson TEXT,

  -- One post-reveal revision of the grade is allowed; it permanently marks
  -- the row. The rating engine re-computes the delta on revision (see
  -- rating_history), and the flag renders in the UI as "revised after
  -- reveal" — visible, never hidden.
  revised_after_reveal BOOLEAN NOT NULL DEFAULT FALSE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (decision_entry_id),
  FOREIGN KEY (decision_entry_id, user_id)
    REFERENCES decision_entries(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_decision_reviews_user ON decision_reviews(user_id, reviewed_at);

CREATE TRIGGER trg_decision_reviews_updated_at
  BEFORE UPDATE ON decision_reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- JUDGMENT RATING (N3 — the prestige metric)
-- ============================================================================
-- Full math (implemented ONLY in the shared domain package @proof-os/shared
-- and invoked by the NestJS backend — never reimplemented elsewhere; the
-- database stores state and the per-grade audit trail):
--
--   c = confidence_pct / 100 (locked at seal, immutable)
--   o = outcome_score in {0, 0.5, 1}
--   b = (c - o)^2                       -- Brier score
--   S = 1 - 2b                          -- calibrated hit ~ +1; confident miss ~ -1
--   E = 2 / (1 + e^(-(R - 1200)/350)) - 1, clamped to [-0.2, 0.85]   -- par
--   R' = R + K * W * (S - E)
--
--   K = 40 for the first 10 grades, then 16.
--   W = weight by stakes_tier: standard 1.0, sprint 0.5, seed 0.25.
--   Start: 1200, provisional (UI renders a tilde and a Glicko-style
--   uncertainty band that narrows per grade; the band is derived from
--   graded_count client-side — no deviation column is stored).
--   Floor: rating cannot fall below 1000 during the first 20 grades.
--   Single-grade loss is capped at -30.
--
-- The proper scoring rule is the honesty guarantee: sandbagging confidence
-- mathematically loses. The capture slider's live stake preview ("At 85%:
-- right +9 / wrong -24") is computed from these same formulas.
--
-- Both tables are SYSTEM-COMPUTED: owner-read RLS only; writes go through the
-- backend service role. The client cannot move its own rating.
CREATE TABLE rating_state (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating NUMERIC NOT NULL DEFAULT 1200,
  graded_count INT NOT NULL DEFAULT 0,   -- total grades applied; drives K, floor, provisional band
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_rating_state_updated_at
  BEFORE UPDATE ON rating_state
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Append-only audit trail: one row per applied grade (and one additional row
-- when a post-reveal revision re-computes the delta). This is the data behind
-- the Sealed Verdict rating-delta animation, Blind Spot cards, and the Brier
-- trendline unlock (25 grades).
CREATE TABLE rating_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision_review_id UUID NOT NULL REFERENCES decision_reviews(id) ON DELETE CASCADE,
  rating_before NUMERIC NOT NULL,
  rating_after NUMERIC NOT NULL,
  delta NUMERIC NOT NULL,              -- rating_after - rating_before; loss cap and floor already applied
  brier NUMERIC NOT NULL CHECK (brier BETWEEN 0 AND 1),
  k_factor NUMERIC NOT NULL,           -- 40 (first 10 grades) or 16
  weight NUMERIC NOT NULL CHECK (weight IN (0.25, 0.5, 1.0)),  -- seed / sprint / standard
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_rating_history_user ON rating_history(user_id, created_at);

-- ----------------------------------------------------------------------------
-- GRADING FUNCTIONS (Milestone 3): the only way rating_state/rating_history
-- get written. These do NOT compute the Brier/Elo math -- that stays
-- exclusively in @proof-os/shared, per this file's convention above ("never
-- reimplemented elsewhere"). apps/api computes rating_before/rating_after/
-- delta/brier/k_factor in TypeScript, then calls one of these two functions
-- with the already-computed numbers so the multi-table write (decision
-- review + rating state + rating history + decision status) happens as one
-- Postgres transaction -- something PostgREST's request-per-statement model
-- can't give you across separate supabase-js calls.
-- ----------------------------------------------------------------------------

-- Initial grade: creates the one-and-only decision_reviews row (schema-
-- enforced via decision_reviews' UNIQUE(decision_entry_id)), applies the
-- rating, and flips decision_entries.status.
CREATE OR REPLACE FUNCTION apply_grade(
  p_decision_entry_id UUID,
  p_user_id UUID,
  p_actual_outcome TEXT,
  p_outcome_score NUMERIC,
  p_was_good_decision BOOLEAN,
  p_lesson TEXT,
  p_new_rating NUMERIC,
  p_delta NUMERIC,
  p_brier NUMERIC,
  p_k_factor NUMERIC,
  p_weight NUMERIC
) RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_review_id UUID;
  v_rating_before NUMERIC;
BEGIN
  SELECT rating INTO v_rating_before FROM rating_state WHERE user_id = p_user_id FOR UPDATE;

  INSERT INTO decision_reviews
    (decision_entry_id, user_id, actual_outcome, outcome_score, was_good_decision, lesson)
  VALUES
    (p_decision_entry_id, p_user_id, p_actual_outcome, p_outcome_score, p_was_good_decision, p_lesson)
  RETURNING id INTO v_review_id;

  UPDATE rating_state
  SET rating = p_new_rating, graded_count = graded_count + 1
  WHERE user_id = p_user_id;

  INSERT INTO rating_history
    (user_id, decision_review_id, rating_before, rating_after, delta, brier, k_factor, weight)
  VALUES
    (p_user_id, v_review_id, v_rating_before, p_new_rating, p_delta, p_brier, p_k_factor, p_weight);

  UPDATE decision_entries SET status = 'reviewed'
  WHERE id = p_decision_entry_id AND user_id = p_user_id;

  RETURN v_review_id;
END;
$$;

-- One post-reveal revision: updates the existing decision_reviews row in
-- place (marking revised_after_reveal), and appends a SECOND rating_history
-- row for the re-computed delta -- the original row is never edited, so the
-- full audit trail survives.
CREATE OR REPLACE FUNCTION apply_grade_revision(
  p_decision_review_id UUID,
  p_user_id UUID,
  p_actual_outcome TEXT,
  p_outcome_score NUMERIC,
  p_was_good_decision BOOLEAN,
  p_lesson TEXT,
  p_new_rating NUMERIC,
  p_delta NUMERIC,
  p_brier NUMERIC,
  p_k_factor NUMERIC,
  p_weight NUMERIC
) RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_rating_before NUMERIC;
BEGIN
  SELECT rating INTO v_rating_before FROM rating_state WHERE user_id = p_user_id FOR UPDATE;

  UPDATE decision_reviews
  SET actual_outcome = p_actual_outcome,
      outcome_score = p_outcome_score,
      was_good_decision = p_was_good_decision,
      lesson = p_lesson,
      revised_after_reveal = TRUE
  WHERE id = p_decision_review_id AND user_id = p_user_id;

  UPDATE rating_state
  SET rating = p_new_rating, graded_count = graded_count + 1
  WHERE user_id = p_user_id;

  INSERT INTO rating_history
    (user_id, decision_review_id, rating_before, rating_after, delta, brier, k_factor, weight)
  VALUES
    (p_user_id, p_decision_review_id, v_rating_before, p_new_rating, p_delta, p_brier, p_k_factor, p_weight);
END;
$$;

-- Functions get EXECUTE granted to PUBLIC by default in plain Postgres, but
-- this project has already been burned twice (see file header, convention 5)
-- by assuming a default that Supabase's own ACL setup didn't actually give
-- us -- grant explicitly rather than trust it.
GRANT EXECUTE ON FUNCTION apply_grade(UUID, UUID, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION apply_grade_revision(UUID, UUID, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO service_role;
CREATE INDEX idx_rating_history_review ON rating_history(decision_review_id);


-- ============================================================================
-- THE RING (N1 — streak state and earned freezes)
-- ============================================================================
-- The Ring closes on any single completed real act in the user's day:
-- a completed checklist run, a habit log, a metric entry, a decision captured,
-- or a verdict graded. Opening or reading the app NEVER counts (Integrity
-- Constitution rule 1). Ring-day qualification and streak advancement are
-- computed by the backend against the artifact tables in the user's timezone;
-- this table stores the result. Owner-read RLS; service-role writes only —
-- a client cannot write itself a streak.
CREATE TABLE user_streaks (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_length INT NOT NULL DEFAULT 0,
  longest_length INT NOT NULL DEFAULT 0,

  -- The most recent user-timezone date on which the Ring closed (by act,
  -- freeze, or declared rest day). Milestones at 7 / 30 / 100 / 365 are
  -- acknowledged with a single understated card — presentation logic.
  last_qualifying_date DATE,

  -- Repair bookkeeping ("repairs used in the last 30 days"): at most ONE
  -- repair per rolling 30 days, usable within a 48-hour window after the
  -- break, and restored ONLY by completing a real act (e.g. grading an
  -- overdue verdict) — never by tapping or paying. The backend checks
  -- last_repair_used_on > (today - 30 days, user timezone) to enforce the
  -- rolling limit.
  last_repair_used_on DATE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_user_streaks_updated_at
  BEFORE UPDATE ON user_streaks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Freeze inventory with provenance. Freezes are EARNED ONLY — never bought
-- (Integrity Constitution rule 2):
--   'weekly_review'  — +1 per completed weekly review
--   'on_time_grade'  — +1 for grading a decision on its due date,
--                      max 1/week from this source (earn-rate enforced by
--                      the backend at earn time)
-- Bank max: 2 unconsumed freezes per user — enforced by the application at
-- earn time (a third earn is silently discarded), not by the schema.
-- Freezes are auto-applied silently on a missed day; the user sees
-- "freeze used" the next morning, never a guilt screen.
CREATE TABLE streak_freezes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  earned_from TEXT NOT NULL CHECK (earned_from IN ('weekly_review','on_time_grade')),
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- The user-timezone date this freeze covered; NULL = still banked.
  consumed_on DATE,

  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_streak_freezes_user ON streak_freezes(user_id);
-- Fast "how many banked?" lookup for the earn-time cap check.
CREATE INDEX idx_streak_freezes_unconsumed
  ON streak_freezes(user_id) WHERE consumed_on IS NULL;

CREATE TRIGGER trg_streak_freezes_updated_at
  BEFORE UPDATE ON streak_freezes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- AI REVIEW SESSIONS (chat-conducted interviews; two-pass pattern)
-- ============================================================================
-- One row per AI-conducted interview: Pass 1 accumulates the conversational
-- transcript; Pass 2 stores the schema-constrained extraction. Runs on the
-- user's own BYOK provider (see ai_provider_configs and
-- proof-os-ai-architecture.md). Owner-read RLS; the backend (which holds the
-- decrypted key) performs all writes.
CREATE TABLE ai_review_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_type TEXT NOT NULL CHECK (session_type IN ('weekly_review','decision_capture','checklist_draft')),
  modality TEXT NOT NULL CHECK (modality IN ('voice','chat')),  -- 'voice' reserved for Phase 2
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  transcript TEXT,
  structured_extraction JSONB,         -- Pass 2 output, validated defensively by the adapter layer

  -- Which BYOK provider ran this session, and the exact model. Recorded for
  -- transparency and debugging; both come from the user's active
  -- ai_provider_configs row at session start.
  provider TEXT CHECK (provider IN ('anthropic','openai','google','openrouter','custom')),
  model_used TEXT,

  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','failed')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_review_sessions_user ON ai_review_sessions(user_id, started_at);

CREATE TRIGGER trg_ai_review_sessions_updated_at
  BEFORE UPDATE ON ai_review_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- WEEKLY REVIEWS (structured output of a week; manual form or AI-conducted)
-- ============================================================================
CREATE TABLE weekly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Monday of the reviewed week, computed in the USER'S timezone.
  week_start_date DATE NOT NULL,

  wins JSONB NOT NULL DEFAULT '[]'::jsonb,
  promises_kept JSONB NOT NULL DEFAULT '[]'::jsonb,
  promises_broken JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_3_next_week JSONB NOT NULL DEFAULT '[]'::jsonb,
  saying_no_to TEXT,
  checklist_updates_needed TEXT,

  -- Self-reports. Integrity Constitution: never inputs to any reward.
  drained_by TEXT,
  energized_by TEXT,

  -- "I'm someone who ___" — proposable ONLY with >= 2 cited log entries.
  identity_sentence TEXT,

  -- The citations backing the identity sentence: array of
  -- {"entry_type": "<artifact table>", "entry_id": "<uuid>", "quote": "<verbatim>"}
  -- (same shape the extraction schema in proof-os-ai-architecture.md emits).
  -- The >= 2 requirement is verified by the rules layer (not the model)
  -- before an identity sentence may be proposed or saved.
  identity_citations JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Links back to the AI interview that produced this review; NULL for the
  -- manual form path (the app is fully usable without an AI key).
  ai_session_id UUID REFERENCES ai_review_sessions(id) ON DELETE SET NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start_date)
);

CREATE INDEX idx_weekly_reviews_ai_session ON weekly_reviews(ai_session_id);

CREATE TRIGGER trg_weekly_reviews_updated_at
  BEFORE UPDATE ON weekly_reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- WEEK CARDS (M2 — the 3-panel artifact every weekly review composes)
-- ============================================================================
-- Panels: EVIDENCE (counts of real acts), RECEIPT (one verbatim quote from
-- the user's own logs), IDENTITY (the cited identity sentence). Cards stack
-- into a swipeable wall and export as an image. Composed by the backend at
-- review completion; owner-read RLS.
CREATE TABLE week_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Monday of the card's week, user timezone.
  week_start_date DATE NOT NULL,

  -- EVIDENCE panel payload, e.g.
  -- {"promises_kept": 5, "promises_total": 6, "decisions_graded": 3,
  --  "checklist_runs_completed": 4, "refs": [{"type": "...", "id": "..."}]}.
  -- Every number here must be backed by real artifacts (Integrity
  -- Constitution rule 5); the composing service includes the refs.
  evidence JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- RECEIPT panel: one verbatim quote lifted from the user's own logs.
  receipt_quote TEXT,

  -- IDENTITY panel: proposable only with >= 2 cited entries, rendered as
  -- footnotes. Same citation shape as weekly_reviews.identity_citations.
  identity_sentence TEXT,
  identity_citations JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- 'hard_week' is the honest variant for thin/bad weeks: "evidence of a
  -- hard week" with a process-based identity line. Never spin.
  variant TEXT NOT NULL DEFAULT 'standard' CHECK (variant IN ('standard','hard_week')),

  -- The AI session that composed this card; NULL for the manual-form path.
  ai_session_id UUID REFERENCES ai_review_sessions(id) ON DELETE SET NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start_date)
);

CREATE INDEX idx_week_cards_ai_session ON week_cards(ai_session_id);

CREATE TRIGGER trg_week_cards_updated_at
  BEFORE UPDATE ON week_cards
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- AI INSIGHTS (scheduled pattern synthesis; the pre-mined weekly insight)
-- ============================================================================
-- Written by the background rules + AI pipeline (optionally on the user's
-- cheaper background_model — see ai_provider_configs). Quality bar: an
-- insight may only be delivered/teased if it cites >= 2 concrete log entries,
-- VERIFIED BY THE RULES LAYER (not trusted from the model). Bucket rules
-- (fire only at n >= 5, hedge below n = 10, render confidence intervals) are
-- application logic. Owner-read RLS.
CREATE TABLE ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  insight_type TEXT NOT NULL CHECK (insight_type IN ('weekly_pattern','monthly_pattern','decision_calibration')),

  -- Data-volume ladder, shown to the user:
  --   'descriptive'    — weeks 1-2: what happened
  --   'correlational'  — week 4+:  what co-occurs
  --   'contextual'     — week 8+:  calibration by context/domain
  --   'longitudinal'   — quarter+: change over time
  tier TEXT NOT NULL CHECK (tier IN ('descriptive','correlational','contextual','longitudinal')),

  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  content TEXT NOT NULL,

  -- The >= 2 concrete citations backing this insight: array of
  -- {"entry_type": "<artifact table>", "entry_id": "<uuid>", "quote": "<verbatim>"}
  -- (same shape as identity_citations above).
  -- NOT NULL by constitution: no receipts, no insight. An insight row with
  -- fewer than 2 verified refs is never delivered (delivered_at stays NULL
  -- and the honest fallback copy runs instead).
  receipts JSONB NOT NULL DEFAULT '[]'::jsonb,

  model_used TEXT NOT NULL,
  delivered_at TIMESTAMPTZ,            -- when surfaced to the user (mid-conversation or drop); NULL = held
  read_at TIMESTAMPTZ,                 -- when the user actually opened it

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_insights_user_period ON ai_insights(user_id, period_start);

CREATE TRIGGER trg_ai_insights_updated_at
  BEFORE UPDATE ON ai_insights
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- RECEIPTS (M4 — metric/habit milestone interrupts)
-- ============================================================================
-- A background rules engine watches metrics and habits for GENUINE milestones
-- (new 90-day max, trend crossing, personal record), with thresholds derived
-- from the user's own variance. Fires a full-screen receipt with the math on
-- its face. RATE LIMIT: hard cap of ~2 receipts per metric per month — the
-- limit lives in the rules engine (it checks this table before firing), not
-- in the schema. Silence when nothing real happened. Append-only;
-- owner-read RLS; service-role writes only.
CREATE TABLE receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Milestone kind, e.g. '90_day_max', 'trend_crossing', 'personal_record'.
  -- Free text (not an enum) so the rules engine can add kinds without a
  -- migration; every kind must still satisfy the evidence requirement below.
  kind TEXT NOT NULL,

  -- e.g. "Deep work this month: 22% above your 90-day average"
  headline TEXT NOT NULL,

  -- The arithmetic behind the headline, shown on the receipt's face.
  math_detail TEXT,

  -- Integrity Constitution rule 5: every celebratory moment carries a
  -- tappable receipt. NOT NULL — a receipt without evidence cannot exist.
  -- Shape: [{"type": "metric_entry"|"habit_log"|..., "id": "<uuid>"}].
  evidence_refs JSONB NOT NULL,

  -- Rules-engine metadata: which series triggered this, for the per-metric
  -- monthly rate-limit query.
  source_type TEXT CHECK (source_type IN ('metric','habit','checklist')),
  source_id UUID,                       -- metric_definitions.id or habits.id

  fired_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- NULL = still queued for the next full-screen takeover (experience doc
  -- S5.4: "fires as a full-screen takeover on the next app open"). Set when
  -- the user dismisses it. Every row, acknowledged or not, is permanently
  -- visible in the Receipts ledger.
  acknowledged_at TIMESTAMPTZ
);

CREATE INDEX idx_receipts_user_fired ON receipts(user_id, fired_at);
CREATE INDEX idx_receipts_source ON receipts(source_type, source_id, fired_at);


-- ============================================================================
-- NOTIFICATION OUTBOX (billing-grade delivery; artifact-only constitution)
-- ============================================================================
-- Transactional outbox: rows are enqueued in the same transaction as the
-- domain change, then a dispatcher worker sends and marks them. Retries with
-- backoff increment `attempts`; permanent failures land in status 'failed'
-- with `last_error` for the delivery audit. Reminder delivery is
-- billing-grade by requirement: a silently missed "verdict due" breaks the
-- entire calibration loop.
--
-- ARTIFACT-ONLY CONSTITUTION, ENFORCED BY SCHEMA: artifact_type and
-- artifact_id are NOT NULL — a notification that references no user-created
-- artifact cannot be inserted. The template whitelist (template_key) is
-- maintained in application code and structurally excludes guilt pushes,
-- "we miss you", red-dot inflation, and countdowns not anchored to a
-- user-set date. Scheduler-level rules (not schema): budget of 1 push/day
-- with digest collapse, quiet hours from user_settings, Verdict Drops
-- batching (max 2/week), Comeback Protocol pacing (day 7, month boundary,
-- then silence), per-trigger mutes, "why this?" metadata in payload.
CREATE TABLE notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('push','email')),

  -- Whitelisted template identifier, e.g. 'verdict_due', 'verdict_drop_digest',
  -- 'weekly_review_scheduled', 'checklist_run_in_progress',
  -- 'ring_expiring_optin', 'comeback_assets', 'monthly_proof_report'.
  template_key TEXT NOT NULL,

  -- Template variables: quoted tripwire text, due counts, digest line items,
  -- "why this?" explanation. Never contains guilt copy — templates own the
  -- copy, payload owns the data.
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- THE artifact this notification references (NOT NULL = the constitution).
  -- For digests that collapse several due items, this points at the oldest
  -- artifact and payload carries the rest.
  artifact_type TEXT NOT NULL CHECK (artifact_type IN
    ('decision_entry','weekly_review','checklist_run','user_streak','week_card','ai_insight')),
  artifact_id UUID NOT NULL,

  scheduled_for TIMESTAMPTZ NOT NULL,  -- resolved to UTC from the user's timezone by the scheduler
  sent_at TIMESTAMPTZ,
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Dispatcher work queue: pending rows in send order.
CREATE INDEX idx_notification_outbox_dispatch
  ON notification_outbox(status, scheduled_for);
CREATE INDEX idx_notification_outbox_user
  ON notification_outbox(user_id, scheduled_for);

CREATE TRIGGER trg_notification_outbox_updated_at
  BEFORE UPDATE ON notification_outbox
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ============================================================================
-- PUSH SUBSCRIPTIONS (Web Push delivery targets)
-- ============================================================================
-- Real Web Push delivery (M4 continuation) needs somewhere to store each
-- browser's subscription: the endpoint plus the two keys (p256dh, auth) the
-- Web Push protocol requires. One user can have multiple subscriptions (one
-- per device/browser). Written on opt-in; read by the Web Push sender.
CREATE TABLE push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_push_subscriptions_user ON push_subscriptions(user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY push_subscriptions_owner_all ON push_subscriptions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Same two-role GRANT this project's schema requires on every table (RLS alone
-- grants nothing). service_role needs SELECT, INSERT, UPDATE -- not SELECT only
-- -- because the opt-in controller upserts through the SERVICE-ROLE client; a
-- SELECT-only grant fails the upsert with Postgres 42501. DELETE is not granted
-- (nothing deletes a subscription; the sender only reads and skips failed ones).
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON push_subscriptions TO service_role;


-- ============================================================================
-- AI PROVIDER CONFIGS (BYOK — user's key, user's provider)
-- ============================================================================
-- One row per configured provider; one default per user (partial unique
-- index below). Full design in proof-os-ai-architecture.md.
--
-- KEY SECURITY:
--   - encrypted_key holds the API key encrypted with AES-256-GCM at the
--     APPLICATION LAYER (NestJS) using a KMS-managed app key. The database
--     never sees plaintext; the key NEVER leaves the server and is NEVER
--     returned to any client. Column-level grants below make encrypted_key
--     unreadable even to the authenticated role — only service_role
--     (the backend) can select it.
--   - key_last4 is the only key-derived value clients may see (masked
--     display after save).
--   - verified_at is set by the backend after a successful "Verify"
--     test call at save time.
--   - Delete = hard delete (no soft-delete of key material).
CREATE TABLE ai_provider_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  provider TEXT NOT NULL CHECK (provider IN ('anthropic','openai','google','openrouter','custom')),

  -- Required for 'custom' (an OpenAI-compatible endpoint); optional override
  -- for the others.
  base_url TEXT,
  CONSTRAINT custom_requires_base_url CHECK (provider <> 'custom' OR base_url IS NOT NULL),

  encrypted_key TEXT NOT NULL,         -- AES-256-GCM ciphertext (app-layer; see block comment)
  key_last4 TEXT,                      -- masked display only

  -- Primary model for conversational + extraction passes. Curated per-provider
  -- list with free-text model ID override — hence TEXT, not an enum.
  model TEXT NOT NULL,

  -- Optional cheaper model for scheduled background work (ai_insights).
  -- NULL = use `model` for everything.
  background_model TEXT,

  verified_at TIMESTAMPTZ,             -- last successful verify test call; NULL = never verified
  is_default BOOLEAN NOT NULL DEFAULT FALSE,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ai_provider_configs_user ON ai_provider_configs(user_id);
-- Exactly one default provider config per user.
CREATE UNIQUE INDEX uq_ai_provider_configs_default
  ON ai_provider_configs(user_id) WHERE is_default;

CREATE TRIGGER trg_ai_provider_configs_updated_at
  BEFORE UPDATE ON ai_provider_configs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Column-level lockdown: authenticated clients may read config metadata but
-- never the ciphertext. (A table-level GRANT would include all columns, so
-- revoke first, then grant the safe column list.) All writes go through the
-- backend service role, which retains full access.
REVOKE ALL ON ai_provider_configs FROM anon, authenticated;
GRANT SELECT (id, user_id, provider, base_url, key_last4, model,
              background_model, verified_at, is_default, created_at, updated_at)
  ON ai_provider_configs TO authenticated;


-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
-- Pattern (see file header, convention 2):
--   owner-CRUD  — FOR ALL USING/WITH CHECK on the owning user
--   owner-read  — FOR SELECT only; system-computed tables are written solely
--                 by the NestJS backend via service_role (BYPASSRLS)
-- public.users.id = auth.uid() by construction, so ownership checks compare
-- directly against auth.uid().

-- users: a user sees and edits only their own profile row.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_owner_all ON users
  FOR ALL USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- user_settings: owner-CRUD.
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_settings_owner_all ON user_settings
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- checklists: owner-CRUD.
ALTER TABLE checklists ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklists_owner_all ON checklists
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- checklist_items: no user_id column; ownership resolves through the parent
-- checklist (per-row EXISTS — acceptable at checklist-item cardinality).
ALTER TABLE checklist_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_items_owner_all ON checklist_items
  FOR ALL
  USING (EXISTS (SELECT 1 FROM checklists c
                 WHERE c.id = checklist_items.checklist_id AND c.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM checklists c
                      WHERE c.id = checklist_items.checklist_id AND c.user_id = auth.uid()));

-- checklist_runs: owner-CRUD (direct user_id).
ALTER TABLE checklist_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_runs_owner_all ON checklist_runs
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- checklist_run_items: ownership through the parent run.
ALTER TABLE checklist_run_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_run_items_owner_all ON checklist_run_items
  FOR ALL
  USING (EXISTS (SELECT 1 FROM checklist_runs r
                 WHERE r.id = checklist_run_items.checklist_run_id AND r.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM checklist_runs r
                      WHERE r.id = checklist_run_items.checklist_run_id AND r.user_id = auth.uid()));

-- checklist_templates / items: GLOBAL library — read-only for every signed-in
-- user; no write policies exist, so RLS default-deny blocks all client
-- writes. Managed by migration (table owner bypasses RLS).
ALTER TABLE checklist_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_templates_read ON checklist_templates
  FOR SELECT TO authenticated USING (true);
ALTER TABLE checklist_template_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY checklist_template_items_read ON checklist_template_items
  FOR SELECT TO authenticated USING (true);

-- habits + habit_logs: owner-CRUD; habit_logs uses its denormalized user_id
-- (kept consistent by the composite FK).
ALTER TABLE habits ENABLE ROW LEVEL SECURITY;
CREATE POLICY habits_owner_all ON habits
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
ALTER TABLE habit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY habit_logs_owner_all ON habit_logs
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- metric_definitions: owner-CRUD; metric_entries through the parent.
ALTER TABLE metric_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY metric_definitions_owner_all ON metric_definitions
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
ALTER TABLE metric_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY metric_entries_owner_all ON metric_entries
  FOR ALL
  USING (EXISTS (SELECT 1 FROM metric_definitions md
                 WHERE md.id = metric_entries.metric_definition_id AND md.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM metric_definitions md
                      WHERE md.id = metric_entries.metric_definition_id AND md.user_id = auth.uid()));

-- decision_entries + decision_reviews: owner-CRUD. The seal trigger (not
-- RLS) guards immutability; RLS guards ownership.
ALTER TABLE decision_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY decision_entries_owner_all ON decision_entries
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
ALTER TABLE decision_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY decision_reviews_owner_all ON decision_reviews
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Judgment Rating: owner-READ only. The client can never write its own
-- rating; the rating engine (service role) is the sole writer.
ALTER TABLE rating_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY rating_state_owner_select ON rating_state
  FOR SELECT USING (user_id = auth.uid());
ALTER TABLE rating_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY rating_history_owner_select ON rating_history
  FOR SELECT USING (user_id = auth.uid());

-- The Ring: owner-READ only, same reasoning — ring days, freezes, and
-- repairs are earned through artifacts, never written by the client.
ALTER TABLE user_streaks ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_streaks_owner_select ON user_streaks
  FOR SELECT USING (user_id = auth.uid());
ALTER TABLE streak_freezes ENABLE ROW LEVEL SECURITY;
CREATE POLICY streak_freezes_owner_select ON streak_freezes
  FOR SELECT USING (user_id = auth.uid());

-- AI sessions: owner-READ; the backend (holding the decrypted BYOK key)
-- performs all writes.
ALTER TABLE ai_review_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY ai_review_sessions_owner_select ON ai_review_sessions
  FOR SELECT USING (user_id = auth.uid());

-- weekly_reviews: owner-CRUD — the manual form path writes these directly.
ALTER TABLE weekly_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY weekly_reviews_owner_all ON weekly_reviews
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Week Cards, insights, Receipts, outbox: owner-READ; system-composed.
ALTER TABLE week_cards ENABLE ROW LEVEL SECURITY;
CREATE POLICY week_cards_owner_select ON week_cards
  FOR SELECT USING (user_id = auth.uid());
ALTER TABLE ai_insights ENABLE ROW LEVEL SECURITY;
CREATE POLICY ai_insights_owner_select ON ai_insights
  FOR SELECT USING (user_id = auth.uid());
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY receipts_owner_select ON receipts
  FOR SELECT USING (user_id = auth.uid());
ALTER TABLE notification_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_outbox_owner_select ON notification_outbox
  FOR SELECT USING (user_id = auth.uid());

-- BYOK configs: owner-READ of metadata columns only (see the column-level
-- GRANT above — encrypted_key is not client-readable at all). Create/update/
-- delete run through the backend, which performs encryption and the verify
-- test call.
ALTER TABLE ai_provider_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY ai_provider_configs_owner_select ON ai_provider_configs
  FOR SELECT USING (user_id = auth.uid());


-- ============================================================================
-- DATA API PRIVILEGE GRANTS
-- ============================================================================
-- RLS policies alone do NOT grant table access -- Postgres requires an
-- explicit GRANT before any policy is ever evaluated. Current Supabase
-- default-ACL policy (visible via `select * from pg_default_acl`) restricts
-- anon, authenticated, AND service_role to TRUNCATE/REFERENCES/TRIGGER/
-- MAINTAIN only on tables created by the `postgres` role -- this is the
-- "new cloud default" referenced in supabase/config.toml's [api] section
-- (auto_expose_new_tables). Every RLS-enabled table above needs a GRANT
-- matching its RLS shape. RLS remains the real gatekeeper for row-level
-- access: an owner-READ table granting SELECT to authenticated is still
-- blocked from returning a row it doesn't own, because its policy is FOR
-- SELECT only, and Postgres RLS defaults to deny for any action with no
-- applicable policy.

-- Owner-CRUD: the client reads and writes these directly (file header,
-- convention 2); RLS policies (already FOR ALL) restrict every action to
-- the owning row.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, user_settings,
  checklists, checklist_items, checklist_runs, checklist_run_items,
  habits, habit_logs,
  metric_definitions, metric_entries,
  decision_entries, decision_reviews,
  weekly_reviews
TO authenticated;

-- Global, read-only checklist template library.
GRANT SELECT ON checklist_templates, checklist_template_items TO authenticated;

-- Owner-CRUD tables never got a service_role grant at all -- M1's GRANT
-- migration (0003) covered "authenticated gets CRUD on owner-CRUD tables"
-- and "service_role gets CRUD on owner-READ tables," but never anticipated
-- service_role needing to touch a client-owned table. Milestone 2 introduces
-- two real needs for that: the Ring endpoint reads users.timezone/created_at
-- and user_settings.rest_days to compute streak qualification, and this
-- table's own e2e tests (apps/api/test/*.e2e-spec.ts) seed/backdate rows
-- directly via the service-role admin client for realistic test setup, the
-- same convention already used against user_streaks/streak_freezes. Found
-- via a live "permission denied for table X" response from PostgREST while
-- debugging the Ring e2e tests. service_role is Supabase's break-glass role
-- (never exposed to a client), so granting it full CRUD here -- matching
-- every owner-READ table's grant above -- is not a privilege escalation risk.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, user_settings,
  checklists, checklist_items, checklist_runs, checklist_run_items,
  habits, habit_logs,
  metric_definitions, metric_entries,
  decision_entries, decision_reviews,
  weekly_reviews
TO service_role;

-- Owner-READ system-computed tables: authenticated gets SELECT only (also
-- enforced at the RLS layer); service_role is the sole writer and needs
-- full CRUD -- it bypasses RLS but still requires the underlying GRANT.
GRANT SELECT ON
  rating_state, rating_history,
  user_streaks, streak_freezes,
  ai_review_sessions, week_cards, ai_insights, receipts, notification_outbox
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  rating_state, rating_history,
  user_streaks, streak_freezes,
  ai_review_sessions, week_cards, ai_insights, receipts, notification_outbox
TO service_role;

-- ai_provider_configs already has a column-restricted SELECT grant for
-- authenticated above (encrypted_key must never be client-readable, even at
-- the column level, so it is deliberately excluded from the blanket
-- owner-READ grant). service_role is the sole writer.
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_provider_configs TO service_role;


-- ============================================================================
-- VIEWS
-- ============================================================================
-- All views use security_invoker (PostgreSQL 15+) so the querying user's RLS
-- applies to the underlying tables — a signed-in client sees only their own
-- rows through these views. Views that reference CURRENT_DATE use the SERVER
-- date as an approximation; user-visible due-ness is re-checked by the
-- application in the user's timezone (users.timezone).

-- THE DOCKET (N2): sealed decisions whose review date has arrived, oldest
-- first. Presentation rules applied by the client, not the view:
--   - max 3 cards surfaced at once;
--   - the original confidence_pct is deliberately EXCLUDED here — it renders
--     blurred on the card and is fetched only inside the grading flow;
--   - the "still unresolved — extend 30 days" action updates
--     decision_entries.review_due_date (allowed post-seal).
CREATE VIEW docket WITH (security_invoker = on) AS
SELECT
  de.user_id,
  de.id AS decision_entry_id,
  de.decision_summary,
  de.decision_date,
  de.review_due_date,
  de.stakes_tier,
  de.tripwire,
  (CURRENT_DATE - de.review_due_date) AS days_overdue   -- 0 = due today
FROM decision_entries de
WHERE de.status = 'pending_review'
  AND de.sealed_at IS NOT NULL
  AND de.review_due_date <= CURRENT_DATE
ORDER BY de.review_due_date ASC;

-- CALIBRATION CURVE: per-confidence-bucket hit rates (10-point buckets keyed
-- by lower bound: 0, 10, ..., 90; confidence_pct = 100 lands in bucket 100).
-- hit_rate averages outcome_score, so partials count as 0.5. Unlock gating
-- (curve appears at 10 grades — the ghost state shows the progress meter
-- until then), the max-2-sprints unlock counting, and the n >= 5 insight
-- floor are all application logic; the view just aggregates.
CREATE VIEW decision_calibration WITH (security_invoker = on) AS
SELECT
  de.user_id,
  (de.confidence_pct / 10) * 10 AS bucket,
  COUNT(*)::int AS n,
  ROUND(AVG(dr.outcome_score) * 100, 1) AS hit_rate,
  ROUND(AVG(de.confidence_pct), 1) AS avg_confidence
FROM decision_entries de
JOIN decision_reviews dr ON dr.decision_entry_id = de.id
GROUP BY de.user_id, (de.confidence_pct / 10) * 10;

-- DOMAIN-GROUPED CALIBRATION: overall hit rate per domain (not further
-- broken down by confidence bucket -- the ghost state's own example shows
-- "Vendor decisions: 62%", "Hiring decisions: 78%", one rate per category).
-- Mirrors decision_calibration's shape and grants; excludes NULL domains
-- (unclassified decisions don't appear as their own bucket here).
CREATE VIEW decision_calibration_by_domain WITH (security_invoker = on) AS
SELECT
  de.user_id,
  de.domain,
  COUNT(*)::int AS n,
  ROUND(AVG(dr.outcome_score) * 100, 1) AS hit_rate,
  ROUND(AVG(de.confidence_pct), 1) AS avg_confidence
FROM decision_entries de
JOIN decision_reviews dr ON dr.decision_entry_id = de.id
WHERE de.domain IS NOT NULL
GROUP BY de.user_id, de.domain;

-- HABIT COMPLETION, trailing 7 days. Fixes to the original version:
--   - the date filter lives in the JOIN condition, so habits with zero
--     recent logs still appear with completed_last_7d = 0;
--   - exact 7-day window via date arithmetic (log_date > CURRENT_DATE - 7),
--     replacing the off-by-one interval comparison;
--   - counts completed logs only.
CREATE VIEW habit_completion_7d WITH (security_invoker = on) AS
SELECT
  h.user_id,
  h.id AS habit_id,
  h.name,
  COUNT(*) FILTER (WHERE hl.completed)::int AS completed_last_7d
FROM habits h
LEFT JOIN habit_logs hl
  ON hl.habit_id = h.id
 AND hl.log_date > CURRENT_DATE - 7
 AND hl.log_date <= CURRENT_DATE
WHERE h.is_archived = FALSE
GROUP BY h.user_id, h.id, h.name;

-- CURRENT JUDGMENT RATING with tier name. Tier bands (every 200 points,
-- lower bound inclusive): Calibrating < 1200 <= Sound < 1400 <= Sharp
-- < 1600 <= Shrewd < 1800 <= Master Operator < 2000 <= Oracle.
-- is_provisional mirrors the K-factor switch (first 10 grades); the UI
-- renders a tilde and an uncertainty band that narrows with graded_count.
CREATE VIEW rating_current WITH (security_invoker = on) AS
SELECT
  rs.user_id,
  rs.rating,
  rs.graded_count,
  (rs.graded_count < 10) AS is_provisional,
  CASE
    WHEN rs.rating < 1200 THEN 'Calibrating'
    WHEN rs.rating < 1400 THEN 'Sound'
    WHEN rs.rating < 1600 THEN 'Sharp'
    WHEN rs.rating < 1800 THEN 'Shrewd'
    WHEN rs.rating < 2000 THEN 'Master Operator'
    ELSE 'Oracle'
  END AS tier,
  rs.updated_at
FROM rating_state rs;

-- Views inherit RLS from their underlying tables via security_invoker, but
-- the view itself is still a distinct relation subject to the same
-- default-ACL restriction as the tables above -- must come after CREATE
-- VIEW, unlike table grants, since a view has to exist before it can be
-- granted on.
-- Confirmed the hard way (Milestone 5): rating_current had `authenticated`
-- granted here but no `service_role` grant anywhere, so the first
-- service-role reader of it (an M5 e2e test) got back nothing, silently.
-- Check this explicitly on any of these four views the moment a new role
-- starts reading it -- "the underlying table has a grant" is not enough.
GRANT SELECT ON docket, decision_calibration, habit_completion_7d, rating_current, decision_calibration_by_domain
TO authenticated;

-- FIX: rating_current never got a service_role grant. Every prior reader of
-- this view was apps/web's user-scoped client under RLS (the "owner-CRUD
-- reads of system-computed views" split in CLAUDE.md), so this went
-- unnoticed until Milestone 5's onboarding e2e test read it via the
-- service-role admin client to assert the seed decision's grade actually
-- moved the rating -- the same recurring missing-GRANT class already hit
-- twice before (see 0003/0005), now on a view instead of a table. Grant only
-- what's actually touched by service_role today, matching the "grant only
-- roles that touch it" convention -- docket/decision_calibration/
-- habit_completion_7d have no service_role reader yet.
GRANT SELECT ON rating_current TO service_role;

-- FIX: docket never got a service_role grant either. The comment directly
-- above stopped being true the moment M6's Verdict Drop producer
-- (apps/api/src/modules/notifications/notifications.service.ts) became the
-- first service-role code path to read docket, to find each user's
-- currently-due decisions. Same recurring missing-GRANT class as
-- 0003/0005/0008 (fourth occurrence, second on a view) -- confirmed live: a
-- service-role SELECT against docket returned Postgres error 42501
-- ("permission denied for view docket") before this grant. decision_
-- calibration/habit_completion_7d/decision_calibration_by_domain still have
-- no service_role reader yet.
GRANT SELECT ON docket TO service_role;

-- FIX (same bug class, found live again -- this time before the migration
-- ever shipped, not after): decision_calibration_by_domain's own live e2e
-- test (apps/api/test/domain-breakdown.e2e-spec.ts, M5 continuation) reads
-- it via the service-role admin client, same convention as every other
-- schema-proving e2e test in this project. Confirmed directly against the
-- running instance that an authenticated-only grant produces "permission
-- denied for view decision_calibration_by_domain" under `SET ROLE
-- service_role`. A role's grant on a view's underlying table (decision_entries
-- has a service_role grant since migration 0005) does not imply a grant on
-- the view itself -- check this explicitly the moment any new role starts
-- reading any view, not just any table.
GRANT SELECT ON decision_calibration_by_domain TO service_role;

-- ============================================================================
-- END OF SCHEMA
-- ============================================================================
