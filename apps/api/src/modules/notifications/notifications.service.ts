import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { dateKeyInTimezone, todayKeyInTimezone } from '../ring/date-window';
import { isWithinQuietHours, isVerdictDropWindow } from './notification-rules';

const ALLOWED_TEMPLATE_KEYS = [
  'verdict_drop_single',
  'verdict_drop_digest',
  'checklist_run_in_progress',
  'ring_expiring',
  'comeback_day_7',
  'comeback_month_boundary',
  'monthly_proof_report',
] as const;
export type TemplateKey = (typeof ALLOWED_TEMPLATE_KEYS)[number];

const ISO_WEEKDAY_BY_SHORT_NAME: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

interface UserRow {
  id: string;
  timezone: string;
}
interface SettingsRow {
  verdict_drop_dow: number;
  verdict_drop_time: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
  muted_templates: string[];
  ring_expiry_push_enabled: boolean;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Runs the priority-ordered producer chain for every notifications-enabled user, once per tick. */
  async runProducersForAllUsers(): Promise<void> {
    const { data: users } = await this.supabase.client
      .from('users')
      .select(
        'id, timezone, user_settings!inner(verdict_drop_dow, verdict_drop_time, quiet_hours_start, quiet_hours_end, muted_templates, notifications_enabled, ring_expiry_push_enabled)',
      )
      .eq('user_settings.notifications_enabled', true);

    for (const row of (users ?? []) as unknown as (UserRow & { user_settings: SettingsRow })[]) {
      await this.runForUser(row.id, row.timezone, row.user_settings);
    }
  }

  async runForUser(userId: string, timezone: string, settings: SettingsRow): Promise<void> {
    const now = new Date();
    const nowTimeOfDay = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);

    if (isWithinQuietHours(nowTimeOfDay, settings.quiet_hours_start, settings.quiet_hours_end)) return;

    // Comeback Protocol runs independently of the daily budget gate below --
    // it only ever fires for a genuinely absent user, who by definition has
    // no other same-day producer competing for the day's one push. It still
    // respects quiet hours (checked above) and each of its two templates'
    // own per-trigger mute (checked inside produceComebackProtocol, since a
    // single call can produce either template and muting one must never
    // silently suppress the other -- see user_settings.muted_templates'
    // schema comment: "muting verdict-due pushes never touches review
    // pushes").
    const comebackFired = await this.produceComebackProtocol(userId, timezone, settings.muted_templates);

    // Monthly Proof Report: a monthly, not daily, cadence -- deduped via its
    // own alreadySentSince check inside the producer, so it also runs
    // ungated by the daily budget below (same reasoning as Comeback Protocol
    // above: it only ever fires once, on the 1st, and doesn't compete with a
    // same-day producer in practice). Skipped THIS tick if Comeback Protocol
    // just fired above -- both being "ungated by the daily budget" means
    // nothing else stops them from both inserting a row in the same
    // runForUser call (e.g. a user absent exactly 7 days on the 1st of the
    // month), which would violate the "insert at most one row per tick"
    // invariant this whole architecture is built on. A later tick the same
    // day still lets Monthly Proof Report through once Comeback's own
    // alreadySentSince dedupe stops it from re-firing.
    if (
      !comebackFired &&
      todayKeyInTimezone(timezone).endsWith('-01') &&
      !settings.muted_templates.includes('monthly_proof_report')
    ) {
      await this.produceMonthlyProofReport(userId, timezone);
    }

    if (await this.hasBudgetForToday(userId, timezone)) return; // already has a row for "today" -- budget spent

    const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
    const nowIsoWeekday = ISO_WEEKDAY_BY_SHORT_NAME[weekdayShort];

    if (
      isVerdictDropWindow(nowIsoWeekday, nowTimeOfDay, settings.verdict_drop_dow, settings.verdict_drop_time) &&
      !settings.muted_templates.includes('verdict_drop_single') &&
      !settings.muted_templates.includes('verdict_drop_digest') &&
      (await this.produceVerdictDrop(userId, timezone))
    ) {
      return;
    }

    if (
      !settings.muted_templates.includes('checklist_run_in_progress') &&
      (await this.produceChecklistInProgress(userId, timezone))
    ) {
      return;
    }

    if (
      settings.ring_expiry_push_enabled &&
      !settings.muted_templates.includes('ring_expiring') &&
      (await this.produceRingExpiring(userId, timezone))
    ) {
      return;
    }
  }

  /** True if an outbox row already exists whose scheduled_for falls on "today" in the user's timezone. */
  private async hasBudgetForToday(userId: string, timezone: string): Promise<boolean> {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 2); // 2 days back is enough slack for any timezone offset
    const { data } = await this.supabase.client
      .from('notification_outbox')
      .select('scheduled_for')
      .eq('user_id', userId)
      .neq('status', 'failed')
      .gte('scheduled_for', since.toISOString());

    const today = todayKeyInTimezone(timezone);
    return (data ?? []).some((r) => dateKeyInTimezone(new Date(r.scheduled_for), timezone) === today);
  }

  /** Returns true if it actually inserted a row, so the priority chain can fall through when it didn't. */
  private async produceVerdictDrop(userId: string, timezone: string): Promise<boolean> {
    const { data: due } = await this.supabase.client
      .from('docket')
      .select('decision_entry_id, decision_summary, tripwire, review_due_date')
      .eq('user_id', userId)
      .lte('review_due_date', todayKeyInTimezone(timezone))
      .order('review_due_date', { ascending: true });

    if (!due || due.length === 0) return false; // nothing due -- silence is correct, not a bug

    const oldest = due[0];
    if (due.length === 1) {
      await this.insert(
        userId,
        'push',
        'verdict_drop_single',
        {
          decisionSummary: oldest.decision_summary,
          tripwire: oldest.tripwire,
          why: 'A decision you sealed is due for grading, at your chosen Verdict Drop slot.',
        },
        'decision_entry',
        oldest.decision_entry_id,
      );
    } else {
      await this.insert(
        userId,
        'push',
        'verdict_drop_digest',
        {
          count: due.length,
          decisionSummary: oldest.decision_summary,
          tripwire: oldest.tripwire,
          why: `${due.length} decisions you sealed are due for grading, at your chosen Verdict Drop slot.`,
        },
        'decision_entry',
        oldest.decision_entry_id,
      );
    }
    return true;
  }

  /** A checklist run started today but not yet completed -- T5. */
  private async produceChecklistInProgress(userId: string, timezone: string): Promise<boolean> {
    const today = todayKeyInTimezone(timezone);
    const { data: runs } = await this.supabase.client
      .from('checklist_runs')
      .select('id, checklist_id, started_at, checklists(name)')
      .eq('user_id', userId)
      .eq('run_date', today)
      .is('completed_at', null)
      .not('started_at', 'is', null)
      .order('started_at', { ascending: true })
      .limit(1);

    const run = (runs ?? [])[0] as { id: string; checklists: { name: string } | { name: string }[] } | undefined;
    if (!run) return false;

    const checklistName = Array.isArray(run.checklists) ? run.checklists[0]?.name : run.checklists?.name;
    await this.insert(
      userId,
      'push',
      'checklist_run_in_progress',
      { checklistName, why: 'A checklist run you started today is still open.' },
      'checklist_run',
      run.id,
    );
    return true;
  }

  /** Opt-in (user_settings.ring_expiry_push_enabled). Fires in the last ~3 local hours of the day if the Ring hasn't closed yet -- T6. */
  private async produceRingExpiring(userId: string, timezone: string): Promise<boolean> {
    const now = new Date();
    const localHour = Number(
      new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(now),
    );
    if (localHour < 21) return false; // only in the last ~3 hours of the local day

    const { data: streak } = await this.supabase.client
      .from('user_streaks')
      .select('last_qualifying_date')
      .eq('user_id', userId)
      .maybeSingle();
    const today = todayKeyInTimezone(timezone);
    if (streak?.last_qualifying_date === today) return false; // Ring already closed today

    await this.insert(
      userId,
      'push',
      'ring_expiring',
      { why: 'Your ring closes soon and no qualifying act has happened yet today.' },
      'user_streak',
      userId, // user_streaks' PK is user_id itself
    );
    return true;
  }

  /**
   * T7 (day-7 push) / T8 (month-boundary email content). Each template's own
   * mute is checked independently right before its insert -- see the call
   * site's comment on why a single producer function covering two templates
   * can't rely on one outer mute check. Returns true if it actually inserted
   * a row, so the caller can avoid also firing Monthly Proof Report in the
   * same tick (see that call site's comment).
   */
  private async produceComebackProtocol(
    userId: string,
    timezone: string,
    mutedTemplates: string[],
  ): Promise<boolean> {
    const { data: streak } = await this.supabase.client
      .from('user_streaks')
      .select('last_qualifying_date')
      .eq('user_id', userId)
      .maybeSingle();
    if (!streak?.last_qualifying_date) return false;

    const today = todayKeyInTimezone(timezone);
    const absenceDays = Math.floor(
      (new Date(today).getTime() - new Date(streak.last_qualifying_date).getTime()) / 86_400_000,
    );

    const { data: due } = await this.supabase.client
      .from('docket')
      .select('decision_entry_id')
      .eq('user_id', userId)
      .lte('review_due_date', today);
    const { count: ledgerCount } = await this.supabase.client
      .from('decision_entries')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (
      absenceDays === 7 &&
      !mutedTemplates.includes('comeback_day_7') &&
      !(await this.alreadySentSince('comeback_day_7', userId, 6))
    ) {
      await this.insert(
        userId,
        'push',
        'comeback_day_7',
        {
          dueCount: due?.length ?? 0,
          ledgerCount: ledgerCount ?? 0,
          why: 'It has been 7 days since your last qualifying act.',
        },
        'user_streak',
        userId,
      );
      return true;
    }

    // Month boundary: today is the 1st, and the absence spans back before this month started.
    if (
      today.endsWith('-01') &&
      absenceDays >= 1 &&
      !mutedTemplates.includes('comeback_month_boundary') &&
      !(await this.alreadySentSince('comeback_month_boundary', userId, 27))
    ) {
      await this.insert(
        userId,
        'email',
        'comeback_month_boundary',
        {
          dueCount: due?.length ?? 0,
          ledgerCount: ledgerCount ?? 0,
          why: 'A new month has started while you were away.',
        },
        'user_streak',
        userId,
      );
      return true;
    }
    return false;
  }

  /**
   * Fires once, on the 1st of the month, for every user (not gated by
   * absence). Number-first subject in the real template; a sparse-month
   * variant when there isn't enough graded data for an honest number.
   * Deliberately not `private` (just excluded from the public producer-chain
   * surface by convention) so the e2e test can call it directly and exercise
   * this deterministically regardless of what day it actually is when the
   * test runs, rather than only via runForUser's own "is today the 1st" gate.
   */
  async produceMonthlyProofReport(userId: string, timezone: string): Promise<void> {
    if (await this.alreadySentSince('monthly_proof_report', userId, 27)) return;

    const today = todayKeyInTimezone(timezone);
    const monthStart = today.slice(0, 8) + '01';
    const prevMonthEnd = new Date(monthStart);
    prevMonthEnd.setUTCDate(prevMonthEnd.getUTCDate() - 1);
    const prevMonthStart = prevMonthEnd.toISOString().slice(0, 8) + '01';
    const prevMonthEndKey = prevMonthEnd.toISOString().slice(0, 10);

    const { count: gradedCount } = await this.supabase.client
      .from('decision_reviews')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('reviewed_at', prevMonthStart)
      .lte('reviewed_at', prevMonthEndKey);

    const { data: rating } = await this.supabase.client
      .from('rating_current')
      .select('rating')
      .eq('user_id', userId)
      .maybeSingle();

    const SPARSE_THRESHOLD = 1;
    const sparse = (gradedCount ?? 0) < SPARSE_THRESHOLD;

    await this.insert(
      userId,
      'email',
      'monthly_proof_report',
      sparse
        ? { sparse: true, why: 'Not enough graded decisions last month for an honest number.' }
        : { sparse: false, gradedCount, rating: rating?.rating ?? null, why: "Last month's ledger." },
      'user_streak',
      userId,
    );
  }

  /** True if this exact template has already fired for this user within the last `withinDays` days -- prevents re-sending the same Comeback stage repeatedly for one absence episode. */
  private async alreadySentSince(templateKey: string, userId: string, withinDays: number): Promise<boolean> {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - withinDays);
    const { count } = await this.supabase.client
      .from('notification_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('template_key', templateKey)
      .gte('scheduled_for', since.toISOString());
    return (count ?? 0) > 0;
  }

  private async insert(
    userId: string,
    channel: 'push' | 'email',
    templateKey: TemplateKey,
    payload: Record<string, unknown>,
    artifactType: string,
    artifactId: string,
  ): Promise<void> {
    await this.supabase.client.from('notification_outbox').insert({
      user_id: userId,
      channel,
      template_key: templateKey,
      payload,
      artifact_type: artifactType,
      artifact_id: artifactId,
      scheduled_for: new Date().toISOString(),
    });
  }
}
