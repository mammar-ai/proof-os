-- ============================================================================
-- Migration 0011: decision_entries.domain + decision_calibration_by_domain
--   - Unblocks the per-domain calibration breakdown (experience doc S5.5),
--     which CLAUDE.md marked PERMANENTLY blocked (not just deferred) because
--     decision_entries had no categorization column at all.
--   - JUDGMENT CALL: the experience doc does not specify a fixed domain set,
--     so this migration proposes one: work, financial, relationship, health,
--     other. Nullable -- historical decisions and every onboarding-created
--     decision (seed/live-wire/micro, which stay frictionless by design)
--     have no domain and show as unclassified in the breakdown.
--   - domain is added to the seal-immutability trigger, alongside
--     confidence_pct/expected_outcome/chosen_option: it's set at capture
--     time, before the outcome is known, and letting it change post-seal
--     (especially post-grading) would let a user quietly reclassify a loss
--     out of a domain's average -- the same honesty principle the other
--     immutability rules protect, even though domain isn't itself a
--     Law-numbered Integrity Constitution field.
-- ============================================================================

ALTER TABLE decision_entries
  ADD COLUMN domain TEXT CHECK (domain IN ('work', 'financial', 'relationship', 'health', 'other'));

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

-- Same grant shape as decision_calibration: apps/web reads this via the
-- user-scoped client under RLS (security_invoker), no service_role reader
-- exists for it (see CLAUDE.md's "a role's grant on a view's underlying
-- table does not imply a grant on the view itself" lesson).
GRANT SELECT ON decision_calibration_by_domain TO authenticated;

-- FIX (found live while implementing Task 8's e2e test, before it was ever
-- committed as "done"): the plan's own live e2e test for this view
-- (apps/api/test/domain-breakdown.e2e-spec.ts) reads it via the
-- service-role admin client, same convention as every other schema-proving
-- e2e test in this project. Verified directly against this running instance
-- (SET ROLE service_role; SELECT ... ) that the authenticated-only grant
-- above produces "permission denied for view decision_calibration_by_domain"
-- for service_role -- this is the exact same missing-GRANT-on-a-view bug
-- class already hit once for rating_current (see migration 0008 and
-- CLAUDE.md): a role's grant on a view's underlying table does not imply a
-- grant on the view itself, and this now applies to a NEW role (service_role)
-- the moment it starts reading this NEW view. Granting it here rather than
-- in a follow-up migration since this view has not shipped yet.
GRANT SELECT ON decision_calibration_by_domain TO service_role;
