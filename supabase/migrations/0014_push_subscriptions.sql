-- ============================================================================
-- Migration 0014: push_subscriptions
--   - M4 continuation: real Web Push delivery needs somewhere to store each
--     browser's subscription (endpoint + the two keys the Web Push protocol
--     requires). One user can have multiple subscriptions (multiple devices).
-- ============================================================================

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

-- Same two-role GRANT this project's schema requires on every table
-- (RLS alone grants nothing -- see CLAUDE.md's most-repeated bug class).
--
-- service_role needs SELECT, INSERT, UPDATE -- not SELECT only. The opt-in
-- flow's controller (PushSubscriptionController.subscribe) upserts through
-- SupabaseService's SERVICE-ROLE client, so a SELECT-only grant would fail
-- the upsert with Postgres 42501 (permission denied). DELETE is intentionally
-- NOT granted -- Task 5's Web Push sender only reads subscriptions and skips
-- failed ones; nothing deletes a subscription row.
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON push_subscriptions TO service_role;
