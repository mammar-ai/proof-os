-- ============================================================================
-- GRADING FUNCTIONS (Milestone 3): the only way rating_state/rating_history
-- get written. These do NOT compute the Brier/Elo math -- that stays
-- exclusively in @proof-os/shared. apps/api computes the numbers in
-- TypeScript, then calls one of these with the already-computed values so
-- the multi-table write happens as one Postgres transaction.
-- ============================================================================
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

GRANT EXECUTE ON FUNCTION apply_grade(UUID, UUID, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION apply_grade_revision(UUID, UUID, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO service_role;
