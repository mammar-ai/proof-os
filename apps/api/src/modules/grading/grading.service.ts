import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { updateRating, type DecisionKind, type OutcomeScore } from '@proof-os/shared';
import { SupabaseService } from '../supabase/supabase.service';

export interface GradeInput {
  actualOutcome: string;
  outcomeScore: OutcomeScore;
  wasGoodDecision: boolean | null;
  lesson: string | null;
}

export interface GradeResult {
  reviewId: string;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
  isProvisional: boolean;
  gradedCount: number;
}

function weightFor(stakesTier: string): number {
  if (stakesTier === 'seed') return 0.25;
  if (stakesTier === 'sprint') return 0.5;
  return 1.0;
}

@Injectable()
export class GradingService {
  constructor(private readonly supabase: SupabaseService) {}

  async grade(userId: string, decisionEntryId: string, input: GradeInput): Promise<GradeResult> {
    const client = this.supabase.client;

    const { data: decision, error: decisionError } = await client
      .from('decision_entries')
      .select('id, confidence_pct, stakes_tier, sealed_at, user_id')
      .eq('id', decisionEntryId)
      .single();
    if (decisionError || !decision) throw new NotFoundException('Decision not found');
    if (decision.user_id !== userId) throw new ForbiddenException('Not your decision');
    if (!decision.sealed_at) throw new BadRequestException('Decision is not sealed yet');

    const { data: existingReview } = await client
      .from('decision_reviews')
      .select('id')
      .eq('decision_entry_id', decisionEntryId)
      .maybeSingle();
    if (existingReview) throw new BadRequestException('Decision already graded -- use the revise endpoint');

    // rating_state has no auto-create trigger (unlike users/user_settings) --
    // this is a brand new user's first-ever grade until this insert happens.
    // ON CONFLICT DO NOTHING (ignoreDuplicates) so an existing rating is
    // never clobbered back to the defaults.
    await client.from('rating_state').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });

    const { data: ratingRow, error: ratingError } = await client
      .from('rating_state')
      .select('rating, graded_count')
      .eq('user_id', userId)
      .single();
    if (ratingError || !ratingRow) throw new NotFoundException('Rating state not found for user');

    const result = updateRating({
      rating: Number(ratingRow.rating),
      gradedCount: ratingRow.graded_count,
      confidence: decision.confidence_pct,
      outcome: input.outcomeScore,
      kind: decision.stakes_tier as DecisionKind,
    });

    const weight = weightFor(decision.stakes_tier);

    const { data: reviewId, error: rpcError } = await client.rpc('apply_grade', {
      p_decision_entry_id: decisionEntryId,
      p_user_id: userId,
      p_actual_outcome: input.actualOutcome,
      p_outcome_score: input.outcomeScore,
      p_was_good_decision: input.wasGoodDecision,
      p_lesson: input.lesson,
      p_new_rating: result.newRating,
      p_delta: result.delta,
      p_brier: result.brier,
      p_k_factor: result.k,
      p_weight: weight,
    });
    if (rpcError) throw new BadRequestException(rpcError.message);

    return {
      reviewId: reviewId as string,
      ratingBefore: Number(ratingRow.rating),
      ratingAfter: result.newRating,
      delta: result.delta,
      isProvisional: ratingRow.graded_count + 1 < 10,
      gradedCount: ratingRow.graded_count + 1,
    };
  }

  async revise(userId: string, decisionEntryId: string, input: GradeInput): Promise<GradeResult> {
    const client = this.supabase.client;

    const { data: decision, error: decisionError } = await client
      .from('decision_entries')
      .select('id, confidence_pct, stakes_tier, user_id')
      .eq('id', decisionEntryId)
      .single();
    if (decisionError || !decision) throw new NotFoundException('Decision not found');
    if (decision.user_id !== userId) throw new ForbiddenException('Not your decision');

    const { data: review, error: reviewError } = await client
      .from('decision_reviews')
      .select('id, revised_after_reveal')
      .eq('decision_entry_id', decisionEntryId)
      .single();
    if (reviewError || !review) throw new NotFoundException('No grade to revise');
    if (review.revised_after_reveal) throw new BadRequestException('Already revised once -- no further revisions allowed');

    const { data: ratingRow, error: ratingError } = await client
      .from('rating_state')
      .select('rating, graded_count')
      .eq('user_id', userId)
      .single();
    if (ratingError || !ratingRow) throw new NotFoundException('Rating state not found for user');

    const result = updateRating({
      rating: Number(ratingRow.rating),
      gradedCount: ratingRow.graded_count,
      confidence: decision.confidence_pct,
      outcome: input.outcomeScore,
      kind: decision.stakes_tier as DecisionKind,
    });
    const weight = weightFor(decision.stakes_tier);

    const { error: rpcError } = await client.rpc('apply_grade_revision', {
      p_decision_review_id: review.id,
      p_user_id: userId,
      p_actual_outcome: input.actualOutcome,
      p_outcome_score: input.outcomeScore,
      p_was_good_decision: input.wasGoodDecision,
      p_lesson: input.lesson,
      p_new_rating: result.newRating,
      p_delta: result.delta,
      p_brier: result.brier,
      p_k_factor: result.k,
      p_weight: weight,
    });
    if (rpcError) throw new BadRequestException(rpcError.message);

    return {
      reviewId: review.id,
      ratingBefore: Number(ratingRow.rating),
      ratingAfter: result.newRating,
      delta: result.delta,
      isProvisional: ratingRow.graded_count + 1 < 10,
      gradedCount: ratingRow.graded_count + 1,
    };
  }
}
