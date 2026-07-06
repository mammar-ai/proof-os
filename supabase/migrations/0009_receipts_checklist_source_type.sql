-- ============================================================================
-- Migration 0009: widen receipts.source_type to include 'checklist'
--   - Milestone 5 continuation adds the checklist-monthly-completion-rate
--     personal-record rule type (experience doc S5.4's second personal-record
--     instance); its source is a checklist, not a metric or habit.
-- ============================================================================

ALTER TABLE receipts DROP CONSTRAINT receipts_source_type_check;
ALTER TABLE receipts ADD CONSTRAINT receipts_source_type_check
  CHECK (source_type IN ('metric', 'habit', 'checklist'));
