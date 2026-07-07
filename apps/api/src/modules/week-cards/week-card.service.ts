import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { CitationVerificationService } from '../ai/citation-verification.service';
import { addDaysToKey } from '../ring/date-window';

const HARD_WEEK_KEPT_RATIO = 0.5;

@Injectable()
export class WeekCardService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly citations: CitationVerificationService,
  ) {}

  /**
   * Composes a week_cards row from an already-saved weekly_reviews row and
   * the same week's real evidence counts. `variant: 'hard_week'` fires when
   * fewer than half of kept+broken promises were kept, OR there were zero
   * wins -- either condition alone is enough to avoid a falsely upbeat
   * 'standard' card for a genuinely thin or difficult week (Integrity
   * Constitution: every celebratory moment needs real evidence behind it,
   * and a hard week deserves honest framing, not spin).
   */
  async composeFromReview(userId: string, weeklyReviewId: string): Promise<{ ok: boolean; id?: string; error?: string }> {
    const { data: review, error: reviewError } = await this.supabase.client
      .from('weekly_reviews')
      .select('week_start_date, wins, promises_kept, promises_broken, identity_sentence, identity_citations, ai_session_id')
      .eq('id', weeklyReviewId)
      .eq('user_id', userId)
      .maybeSingle();
    if (reviewError) throw new Error(`Failed to load weekly review: ${reviewError.message}`);
    if (!review) return { ok: false, error: 'Weekly review not found' };

    // week_start_date is the Monday of the card's week; the week is the 7
    // inclusive calendar days Mon..Sun. Derive both bounds with the app's own
    // DST-safe key helper (never server-local `new Date()`): an inclusive last
    // day for the DATE column run_date, and an exclusive next-day bound for the
    // TIMESTAMPTZ column reviewed_at so a Sunday grade after midnight still
    // counts (a bare `<= weekEnd` on a timestamptz drops same-day rows).
    const weekEndKey = addDaysToKey(review.week_start_date, 6);
    const weekEndExclusiveKey = addDaysToKey(review.week_start_date, 7);

    const { count: checklistRunsCompleted, error: runsError } = await this.supabase.client
      .from('checklist_runs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('run_date', review.week_start_date)
      .lte('run_date', weekEndKey)
      .not('completed_at', 'is', null);
    if (runsError) throw new Error(`Failed to count checklist runs: ${runsError.message}`);

    const { count: decisionsGraded, error: gradedError } = await this.supabase.client
      .from('decision_reviews')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('reviewed_at', review.week_start_date)
      .lt('reviewed_at', weekEndExclusiveKey);
    if (gradedError) throw new Error(`Failed to count graded decisions: ${gradedError.message}`);

    const wins: string[] = review.wins ?? [];
    const kept: string[] = review.promises_kept ?? [];
    const broken: string[] = review.promises_broken ?? [];
    const keptRatio = kept.length + broken.length > 0 ? kept.length / (kept.length + broken.length) : 1;
    const variant = wins.length === 0 || keptRatio < HARD_WEEK_KEPT_RATIO ? 'hard_week' : 'standard';

    const verifiedCitations = review.identity_citations?.length
      ? await this.citations.verifyCitations(userId, review.identity_citations)
      : [];
    const identitySentence = verifiedCitations.length >= 2 ? review.identity_sentence : null;

    const receiptQuote = wins[0] ?? kept[0] ?? null;

    const { data, error } = await this.supabase.client
      .from('week_cards')
      .upsert(
        {
          user_id: userId,
          week_start_date: review.week_start_date,
          evidence: {
            promises_kept: kept.length,
            promises_total: kept.length + broken.length,
            decisions_graded: decisionsGraded ?? 0,
            checklist_runs_completed: checklistRunsCompleted ?? 0,
          },
          receipt_quote: receiptQuote,
          identity_sentence: identitySentence,
          identity_citations: verifiedCitations,
          variant,
          ai_session_id: review.ai_session_id,
        },
        { onConflict: 'user_id,week_start_date' },
      )
      .select('id')
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? 'Failed to compose card' };
    return { ok: true, id: data.id };
  }
}
