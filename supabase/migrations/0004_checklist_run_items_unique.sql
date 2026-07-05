-- ============================================================================
-- FIX: checklist_run_items was missing a uniqueness guarantee on
-- (checklist_run_id, checklist_item_id). Found while building Milestone 2's
-- run-toggle Server Action, which needs a safe upsert target -- without this,
-- checking the same item twice could silently create duplicate rows.
-- ============================================================================
CREATE UNIQUE INDEX uq_checklist_run_items_run_item
  ON checklist_run_items(checklist_run_id, checklist_item_id);
