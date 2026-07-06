-- ============================================================================
-- Migration 0007: Milestone 5 -- Onboarding & Moments
--   - users.unlocked_everything_at: Settings -> Unlocks "Unlock everything"
--     one-tap override (proof-os-experience-design.md S5.5). NULL = normal
--     progressive-disclosure gating still applies.
--   - receipts.acknowledged_at: distinguishes the full-screen takeover queue
--     (NULL = not yet shown as a takeover) from the permanent Receipts
--     ledger (every row, acknowledged or not). The original schema had no
--     column for this because it predates M5's delivery-mechanism decision
--     ("fires... on the next app open" -- experience doc S5.4).
-- ============================================================================

ALTER TABLE users
  ADD COLUMN unlocked_everything_at TIMESTAMPTZ;

ALTER TABLE receipts
  ADD COLUMN acknowledged_at TIMESTAMPTZ;
