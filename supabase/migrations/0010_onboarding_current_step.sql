-- ============================================================================
-- Migration 0010: users.onboarding_current_step
--   - Full onboarding resumability (M5 continuation): the exact in-progress
--     onboarding step, written by the client on every step transition. NULL
--     for accounts that started onboarding before this column existed, or
--     that haven't started -- resolveResumeStep() falls back to its existing
--     derived-state heuristic in that case. This is a plain column on an
--     already-fully-granted table (users), so no new GRANT is needed --
--     Postgres GRANTs are table-level, already covering this new column.
-- ============================================================================

ALTER TABLE users
  ADD COLUMN onboarding_current_step TEXT;
