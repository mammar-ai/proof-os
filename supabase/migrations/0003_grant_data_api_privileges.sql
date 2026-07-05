-- ============================================================================
-- DATA API PRIVILEGE GRANTS
-- ============================================================================
-- Discovered while writing Milestone 1's RLS proof tests: current Supabase
-- default-ACL policy (visible via `select * from pg_default_acl`) restricts
-- `anon`, `authenticated`, AND `service_role` to TRUNCATE/REFERENCES/TRIGGER/
-- MAINTAIN only on any table created by the `postgres` role -- no SELECT,
-- INSERT, UPDATE, or DELETE. This is the "new cloud default" referenced in
-- supabase/config.toml's [api] section comment (auto_expose_new_tables):
-- RLS policies alone do NOT grant table access; Postgres requires an
-- explicit GRANT before RLS policies ever get evaluated. Every table in
-- 0001_init.sql needs one below, matching its RLS shape.
--
-- RLS remains the real gatekeeper for row-level access; these GRANTs only
-- enable the possibility of the action existing at all. An owner-READ table
-- granting SELECT to `authenticated` is still blocked from ever returning a
-- row it doesn't own, because its RLS policy is FOR SELECT USING (...) with
-- no matching INSERT/UPDATE/DELETE policy -- and Postgres RLS defaults to
-- deny for any action with no applicable policy.

-- Owner-CRUD tables: the client reads and writes these directly (see file
-- header, convention 2), so `authenticated` needs full CRUD; RLS policies
-- (already FOR ALL) restrict every action to the owning row.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, user_settings,
  checklists, checklist_items, checklist_runs, checklist_run_items,
  habits, habit_logs,
  metric_definitions, metric_entries,
  decision_entries, decision_reviews,
  weekly_reviews
TO authenticated;

-- Global, read-only checklist template library: no RLS write policy exists,
-- so INSERT/UPDATE/DELETE stay impossible regardless; SELECT is all that's
-- needed for the read policy to have something to authorize.
GRANT SELECT ON checklist_templates, checklist_template_items TO authenticated;

-- Owner-READ system-computed tables: `authenticated` gets SELECT only (its
-- RLS policy is FOR SELECT only, so this is also enforced at the RLS layer,
-- not just here). `service_role` is the sole writer and needs full CRUD --
-- it bypasses RLS but still requires the underlying GRANT to act at all.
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
-- authenticated (see the table definition -- encrypted_key must never be
-- client-readable, even at the column level, so it is deliberately NOT
-- included in the blanket owner-READ grant above). service_role is the
-- sole writer, same reasoning as the other owner-READ tables.
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_provider_configs TO service_role;

-- Views inherit RLS from their underlying tables via security_invoker, but
-- the view itself is still a distinct relation subject to the same
-- default-ACL restriction.
GRANT SELECT ON docket, decision_calibration, habit_completion_7d, rating_current
TO authenticated;
