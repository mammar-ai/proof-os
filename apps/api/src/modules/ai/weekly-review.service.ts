import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { ConversationService } from './conversation.service';
import { CitationVerificationService } from './citation-verification.service';
import { WEEKLY_REVIEW_JSON_SCHEMA, WeeklyReviewDraftSchema } from './weekly-review-schema';
import { todayKeyInTimezone, addDaysToKey } from '../ring/date-window';

const SYSTEM_PROMPT = `You are conducting a calm, honest weekly review interview. Ask about: wins, promises kept, promises broken, what's next week (max 3 items), what to say no to, what drained/energized them, and whether a one-sentence "I'm someone who ___" identity claim is earned by the week's real actions. Never invent achievements. When you have enough to draft a complete review, end your final message with the exact text [READY_TO_EXTRACT].`;

export type WeeklyReviewOutcome =
  | { ok: true; draft: unknown }
  | { ok: false; kind: 'no_key' | 'refusal' | 'schema' | 'provider_error'; message: string };

@Injectable()
export class WeeklyReviewService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly conversation: ConversationService,
    private readonly citations: CitationVerificationService,
  ) {}

  async startInterview(userId: string) {
    return this.conversation.startSession(userId, 'weekly_review');
  }

  async sendTurn(sessionId: string, userId: string, message: string) {
    return this.conversation.sendTurn(sessionId, userId, message, SYSTEM_PROMPT);
  }

  /** Monday of the current week, user timezone -- the week this review covers. */
  private weekStart(timezone: string): string {
    const today = todayKeyInTimezone(timezone);
    const isoWeekday = new Date(today).getUTCDay() || 7; // 1=Mon..7=Sun
    return addDaysToKey(today, -(isoWeekday - 1));
  }

  private async buildManifest(userId: string, timezone: string): Promise<string> {
    const weekStartKey = this.weekStart(timezone);
    const lines: string[] = [];

    const { data: runs } = await this.supabase.client
      .from('checklist_runs')
      .select('id, run_date, checklists(name)')
      .eq('user_id', userId)
      .gte('run_date', weekStartKey)
      .not('completed_at', 'is', null);
    for (const r of runs ?? []) {
      const name = Array.isArray(r.checklists) ? r.checklists[0]?.name : (r.checklists as { name: string } | null)?.name;
      lines.push(`checklist_run ${r.id} (${r.run_date}): completed "${name}"`);
    }

    const { data: habitLogs } = await this.supabase.client
      .from('habit_logs')
      .select('id, log_date, habits(name)')
      .eq('user_id', userId)
      .gte('log_date', weekStartKey)
      .eq('completed', true);
    for (const h of habitLogs ?? []) {
      const name = Array.isArray(h.habits) ? h.habits[0]?.name : (h.habits as { name: string } | null)?.name;
      lines.push(`habit_log ${h.id} (${h.log_date}): completed "${name}"`);
    }

    // metric_entries has no direct user_id column (per M6's export-bug notes) --
    // fetch the user's metric_definitions first, then their entries via the
    // definition ids, matching that same documented fix.
    const { data: metricDefs } = await this.supabase.client
      .from('metric_definitions')
      .select('id, name, unit')
      .eq('user_id', userId);
    const metricDefIds = (metricDefs ?? []).map((m) => m.id);
    if (metricDefIds.length > 0) {
      const { data: entries } = await this.supabase.client
        .from('metric_entries')
        .select('id, entry_date, value, metric_definition_id')
        .in('metric_definition_id', metricDefIds)
        .gte('entry_date', weekStartKey);
      for (const e of entries ?? []) {
        const def = metricDefs!.find((d) => d.id === e.metric_definition_id);
        lines.push(`metric_entry ${e.id} (${e.entry_date}): ${def?.name} = ${e.value}${def?.unit ?? ''}`);
      }
    }

    const { data: decisions } = await this.supabase.client
      .from('decision_entries')
      .select('id, decision_date, decision_summary')
      .eq('user_id', userId)
      .gte('decision_date', weekStartKey);
    for (const d of decisions ?? []) {
      lines.push(`decision_entry ${d.id} (${d.decision_date}): sealed "${d.decision_summary}"`);
    }

    const { data: reviews } = await this.supabase.client
      .from('decision_reviews')
      .select('id, reviewed_at, actual_outcome')
      .eq('user_id', userId)
      .gte('reviewed_at', weekStartKey);
    for (const r of reviews ?? []) {
      lines.push(`decision_review ${r.id} (${r.reviewed_at}): graded "${r.actual_outcome}"`);
    }

    return `This week's real log entries (cite these exact ids in identity_citations, never invent an id):\n${lines.join('\n')}`;
  }

  async completeInterview(sessionId: string, userId: string, timezone: string): Promise<WeeklyReviewOutcome> {
    const manifest = await this.buildManifest(userId, timezone);
    const outcome = await this.conversation.completeAndExtract(sessionId, userId, WEEKLY_REVIEW_JSON_SCHEMA, manifest);
    if (!outcome.ok) return outcome;

    const parsed = WeeklyReviewDraftSchema.safeParse(outcome.draft);
    if (!parsed.success) return { ok: false, kind: 'schema', message: 'Draft failed validation' };

    const verifiedCitations = await this.citations.verifyCitations(userId, parsed.data.identity_citations);
    const identitySentence = verifiedCitations.length >= 2 ? parsed.data.identity_sentence : null;

    return {
      ok: true,
      draft: { ...parsed.data, identity_sentence: identitySentence, identity_citations: verifiedCitations },
    };
  }

  async saveReview(
    userId: string,
    timezone: string,
    sessionId: string | null,
    review: {
      wins: string[];
      promisesKept: string[];
      promisesBroken: string[];
      top3NextWeek: string[];
      sayingNoTo: string | null;
      drainedBy: string | null;
      energizedBy: string | null;
      identitySentence: string | null;
      identityCitations: unknown[];
    },
  ): Promise<{ ok: boolean; id?: string; error?: string }> {
    const { data, error } = await this.supabase.client
      .from('weekly_reviews')
      .upsert(
        {
          user_id: userId,
          week_start_date: this.weekStart(timezone),
          wins: review.wins,
          promises_kept: review.promisesKept,
          promises_broken: review.promisesBroken,
          top_3_next_week: review.top3NextWeek,
          saying_no_to: review.sayingNoTo,
          drained_by: review.drainedBy,
          energized_by: review.energizedBy,
          identity_sentence: review.identitySentence,
          identity_citations: review.identityCitations,
          ai_session_id: sessionId,
        },
        { onConflict: 'user_id,week_start_date' },
      )
      .select('id')
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? 'Failed to save' };
    return { ok: true, id: data.id };
  }
}
