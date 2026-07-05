-- ============================================================================
-- FIX: owner-CRUD tables never got a service_role grant at all. Milestone 1's
-- GRANT migration (0003) covered "authenticated gets CRUD on owner-CRUD
-- tables" and "service_role gets CRUD on owner-READ tables," but never
-- anticipated service_role needing to touch a client-owned table. Milestone 2
-- introduces two real needs for that: the Ring endpoint reads
-- users.timezone/created_at and user_settings.rest_days to compute streak
-- qualification, and this table's own e2e tests
-- (apps/api/test/*.e2e-spec.ts) seed/backdate rows directly via the
-- service-role admin client for realistic test setup, the same convention
-- already used against user_streaks/streak_freezes. Found via a live
-- "permission denied for table X" response from PostgREST while debugging
-- the Ring e2e tests.
-- ============================================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, user_settings,
  checklists, checklist_items, checklist_runs, checklist_run_items,
  habits, habit_logs,
  metric_definitions, metric_entries,
  decision_entries, decision_reviews,
  weekly_reviews
TO service_role;
