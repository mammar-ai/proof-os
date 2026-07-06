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
}

@Injectable()
export class NotificationsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Runs the priority-ordered producer chain for every notifications-enabled user, once per tick. */
  async runProducersForAllUsers(): Promise<void> {
    const { data: users } = await this.supabase.client
      .from('users')
      .select(
        'id, timezone, user_settings!inner(verdict_drop_dow, verdict_drop_time, quiet_hours_start, quiet_hours_end, muted_templates, notifications_enabled)',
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
    if (await this.hasBudgetForToday(userId, timezone)) return; // already has a row for "today" -- budget spent

    const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
    const nowIsoWeekday = ISO_WEEKDAY_BY_SHORT_NAME[weekdayShort];

    if (
      isVerdictDropWindow(nowIsoWeekday, nowTimeOfDay, settings.verdict_drop_dow, settings.verdict_drop_time) &&
      !settings.muted_templates.includes('verdict_drop_single') &&
      !settings.muted_templates.includes('verdict_drop_digest')
    ) {
      await this.produceVerdictDrop(userId, timezone);
    }
    // Comeback Protocol, checklist-in-progress, ring-expiring: Tasks 4-5.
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

  private async produceVerdictDrop(userId: string, timezone: string): Promise<void> {
    const { data: due } = await this.supabase.client
      .from('docket')
      .select('decision_entry_id, decision_summary, tripwire, review_due_date')
      .eq('user_id', userId)
      .lte('review_due_date', todayKeyInTimezone(timezone))
      .order('review_due_date', { ascending: true });

    if (!due || due.length === 0) return; // nothing due -- silence is correct, not a bug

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
