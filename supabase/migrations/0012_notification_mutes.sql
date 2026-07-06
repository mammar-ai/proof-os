-- ============================================================================
-- Migration 0012: user_settings.muted_templates
--   - M6 (Notifications & Trust): notification_outbox's own schema comment
--     anticipates "per-trigger mutes" as application state layered on top of
--     the template whitelist, but no column ever materialized it. Mirrors
--     the existing rest_days SMALLINT[] convention: a simple per-user array
--     of muted template_keys (e.g. 'verdict_drop', 'checklist_run_in_progress'),
--     checked before any producer inserts an outbox row for that key.
-- ============================================================================

ALTER TABLE user_settings
  ADD COLUMN muted_templates TEXT[] NOT NULL DEFAULT '{}';
