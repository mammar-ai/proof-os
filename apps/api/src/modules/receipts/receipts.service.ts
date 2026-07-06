import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { todayKeyInTimezone } from '../ring/date-window';
import {
  detectsNewMax,
  longestRun,
  detectsTrendCrossing,
  TREND_SUSTAIN_DAYS,
  detectsChecklistPersonalRecord,
} from './stats';

export interface ReceiptRecord {
  id: string;
  kind: string;
  headline: string;
  mathDetail: string | null;
  evidenceRefs: { type: string; id: string }[];
  firedAt: string;
  acknowledgedAt: string | null;
}

const MONTHLY_RECEIPT_CAP = 2;
const NEW_MAX_MIN_ENTRIES = 10;
const PERSONAL_RECORD_MIN_HISTORY_DAYS = 30;
const WINDOW_DAYS = 90;

function startOfMonthIso(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

function daysAgoIso(now: Date, days: number): string {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class ReceiptsService {
  constructor(private readonly supabase: SupabaseService) {}

  /**
   * Evaluates every metric/habit for genuine milestones and persists any
   * that fire. This is called on every Today-page load, so it must be
   * idempotent for a given entry/log -- two guards make that true:
   * (1) both loops require "the defining entry/log is dated TODAY (in the
   * user's timezone)", so a signal that fired on a prior day never
   * re-fires just because the page is reopened; (2) `alreadyFiredFor`
   * checks whether a receipt already exists whose `evidence_refs` contains
   * this exact entry/log id, so re-evaluating the SAME today's entry/log
   * multiple times in one day (e.g. repeated page loads) fires at most
   * once. The monthly cap (`underMonthlyCap`) is a separate rate limit on
   * genuinely distinct new signals -- it is not a substitute for either
   * dedupe check above.
   */
  async evaluate(userId: string): Promise<ReceiptRecord[]> {
    const client = this.supabase.client;
    const now = new Date();

    // Any receipt that fired on a prior call but was never acknowledged (e.g.
    // the user closed the tab mid-takeover, or a network failure dropped the
    // acknowledge call) is still "queued for the next full-screen takeover"
    // per the schema's own contract on `acknowledged_at`. Resurface it here
    // rather than only ever returning newly-detected receipts -- there's no
    // risk of double-firing the same signal, since `alreadyFiredFor` below
    // would skip re-detecting/re-inserting it while the row is still pending.
    const { data: pendingRows } = await client
      .from('receipts')
      .select('id, kind, headline, math_detail, evidence_refs, fired_at, acknowledged_at')
      .eq('user_id', userId)
      .is('acknowledged_at', null)
      .order('fired_at', { ascending: true });
    const fired: ReceiptRecord[] = (pendingRows ?? []).map((r) => ({
      id: r.id,
      kind: r.kind,
      headline: r.headline,
      mathDetail: r.math_detail,
      evidenceRefs: r.evidence_refs,
      firedAt: r.fired_at,
      acknowledgedAt: r.acknowledged_at,
    }));

    const { data: userRow } = await client.from('users').select('timezone').eq('id', userId).single();
    const today = todayKeyInTimezone(userRow?.timezone ?? 'UTC', now);

    const { data: metrics } = await client
      .from('metric_definitions')
      .select('id, name, unit')
      .eq('user_id', userId);

    for (const metric of metrics ?? []) {
      const { data: entries } = await client
        .from('metric_entries')
        .select('id, entry_date, value')
        .eq('metric_definition_id', metric.id)
        .gte('entry_date', daysAgoIso(now, WINDOW_DAYS))
        .order('entry_date', { ascending: true });
      if (!entries || entries.length < NEW_MAX_MIN_ENTRIES) continue;

      const latest = entries[entries.length - 1];
      if (latest.entry_date !== today) continue; // no new log today -- nothing new to report

      const values = entries.map((e) => Number(e.value));
      // NOTE: this is an `if` block, not an early `continue`, deliberately --
      // a metric can independently qualify for new-max AND trend-crossing on
      // the same day's entry (proven by the e2e test asserting both kinds
      // fire together), and a metric can ALSO qualify for trend-crossing
      // alone when new-max does not fire (e.g. a sustained-but-flat
      // elevation that never beats the all-time max). An early `continue`
      // here would wrongly skip the trend-crossing check below whenever
      // new-max didn't fire.
      if (detectsNewMax(values)) {
        const alreadyFired = await this.alreadyFiredFor(userId, '90_day_max', 'metric', metric.id, {
          type: 'metric_entry',
          id: latest.id,
        });
        if (!alreadyFired) {
          const withinCap = await this.underMonthlyCap(userId, 'metric', metric.id, now);
          if (withinCap) {
            const priorMax = Math.max(...values.slice(0, -1));
            const pctAbove = ((Number(latest.value) - priorMax) / priorMax) * 100;

            const receipt = await this.insertReceipt(userId, {
              kind: '90_day_max',
              headline: `${metric.name}: highest entry in 90 days`,
              mathDetail: `${pctAbove.toFixed(1)}% above the previous max, logged ${latest.entry_date}`,
              evidenceRefs: [{ type: 'metric_entry', id: latest.id }],
              sourceType: 'metric',
              sourceId: metric.id,
            });
            fired.push(receipt);
          }
        }
      }

      // Trend crossing needs an extra (TREND_SUSTAIN_DAYS - 1) days of
      // history beyond the 90-day window, since the sustain check
      // independently computes a full trailing-90-day window ending on each
      // of the last 3 days -- reusing the new-max query's narrower window
      // would silently truncate the 2 earlier days' 90-day baselines.
      const { data: trendEntries } = await client
        .from('metric_entries')
        .select('id, entry_date, value')
        .eq('metric_definition_id', metric.id)
        .gte('entry_date', daysAgoIso(now, WINDOW_DAYS + TREND_SUSTAIN_DAYS - 1))
        .order('entry_date', { ascending: true });

      if (trendEntries && trendEntries.length > 0) {
        const latestTrendEntry = trendEntries[trendEntries.length - 1];
        if (latestTrendEntry.entry_date === today) {
          const points = trendEntries.map((e) => ({ date: e.entry_date, value: Number(e.value) }));
          if (detectsTrendCrossing(points, today)) {
            const alreadyFiredTrend = await this.alreadyFiredFor(userId, 'trend_crossing', 'metric', metric.id, {
              type: 'metric_entry',
              id: latestTrendEntry.id,
            });
            if (!alreadyFiredTrend) {
              const withinCapTrend = await this.underMonthlyCap(userId, 'metric', metric.id, now);
              if (withinCapTrend) {
                const trendReceipt = await this.insertReceipt(userId, {
                  kind: 'trend_crossing',
                  headline: `${metric.name}: trending up`,
                  mathDetail: `Trailing 7-day average has been running hot above your 90-day baseline for 3 days running`,
                  evidenceRefs: [{ type: 'metric_entry', id: latestTrendEntry.id }],
                  sourceType: 'metric',
                  sourceId: metric.id,
                });
                fired.push(trendReceipt);
              }
            }
          }
        }
      }
    }

    const { data: habits } = await client.from('habits').select('id, name').eq('user_id', userId);
    for (const habit of habits ?? []) {
      const { data: logs } = await client
        .from('habit_logs')
        .select('id, log_date')
        .eq('habit_id', habit.id)
        .eq('completed', true)
        .order('log_date', { ascending: true });
      if (!logs || logs.length === 0) continue;

      const lastLog = logs[logs.length - 1];
      if (lastLog.log_date !== today) continue; // no new log today -- the streak hasn't changed since it last fired

      const firstLogAgeDays =
        (now.getTime() - new Date(logs[0].log_date).getTime()) / 86_400_000;
      if (firstLogAgeDays < PERSONAL_RECORD_MIN_HISTORY_DAYS) continue;

      const dates = logs.map((l) => l.log_date);
      const { current, best } = longestRun(dates, today);
      const priorBest = longestRun(dates.slice(0, -current || undefined), today).best;
      if (current === 0 || current < best || current <= priorBest) continue;

      const alreadyFired = await this.alreadyFiredFor(userId, 'personal_record', 'habit', habit.id, {
        type: 'habit_log',
        id: lastLog.id,
      });
      if (alreadyFired) continue;

      const withinCap = await this.underMonthlyCap(userId, 'habit', habit.id, now);
      if (!withinCap) continue;

      const receipt = await this.insertReceipt(userId, {
        kind: 'personal_record',
        headline: `${habit.name}: longest run yet`,
        mathDetail: `${current} days in a row, beating the previous best of ${priorBest}`,
        evidenceRefs: [{ type: 'habit_log', id: lastLog.id }],
        sourceType: 'habit',
        sourceId: habit.id,
      });
      fired.push(receipt);
    }

    const { data: checklists } = await client
      .from('checklists')
      .select('id, name, created_at')
      .eq('user_id', userId)
      .eq('is_archived', false);

    for (const checklist of checklists ?? []) {
      const { data: runs } = await client
        .from('checklist_runs')
        .select('id, run_date, completed_at')
        .eq('checklist_id', checklist.id)
        .not('completed_at', 'is', null)
        .order('run_date', { ascending: true });
      if (!runs || runs.length === 0) continue;

      const lastRun = runs[runs.length - 1];
      if (lastRun.run_date !== today) continue; // no new completion today -- the rate hasn't changed since it last fired

      const completedDates = runs.map((r) => r.run_date);
      const createdAtKey = String(checklist.created_at).slice(0, 10);
      const result = detectsChecklistPersonalRecord(completedDates, createdAtKey, today);
      if (!result.isRecord) continue;

      const alreadyFiredChecklist = await this.alreadyFiredFor(userId, 'checklist_personal_record', 'checklist', checklist.id, {
        type: 'checklist_run',
        id: lastRun.id,
      });
      if (alreadyFiredChecklist) continue;

      const withinCapChecklist = await this.underMonthlyCap(userId, 'checklist', checklist.id, now);
      if (!withinCapChecklist) continue;

      const checklistReceipt = await this.insertReceipt(userId, {
        kind: 'checklist_personal_record',
        headline: `${checklist.name}: best completion rate yet`,
        mathDetail: `${result.currentRate.toFixed(0)}% this month, beating the previous best of ${result.priorBestRate.toFixed(0)}%`,
        evidenceRefs: [{ type: 'checklist_run', id: lastRun.id }],
        sourceType: 'checklist',
        sourceId: checklist.id,
      });
      fired.push(checklistReceipt);
    }

    return fired;
  }

  async list(userId: string): Promise<ReceiptRecord[]> {
    const { data } = await this.supabase.client
      .from('receipts')
      .select('id, kind, headline, math_detail, evidence_refs, fired_at, acknowledged_at')
      .eq('user_id', userId)
      .order('fired_at', { ascending: false });

    return (data ?? []).map((r) => ({
      id: r.id,
      kind: r.kind,
      headline: r.headline,
      mathDetail: r.math_detail,
      evidenceRefs: r.evidence_refs,
      firedAt: r.fired_at,
      acknowledgedAt: r.acknowledged_at,
    }));
  }

  async acknowledge(userId: string, receiptId: string): Promise<void> {
    await this.supabase.client
      .from('receipts')
      .update({ acknowledged_at: new Date().toISOString() })
      .eq('id', receiptId)
      .eq('user_id', userId);
  }

  private async alreadyFiredFor(
    userId: string,
    kind: string,
    sourceType: 'metric' | 'habit' | 'checklist',
    sourceId: string,
    evidenceRef: { type: string; id: string },
  ): Promise<boolean> {
    // supabase-js's `.contains()` serializes a *JS array* argument using
    // Postgres native-array literal syntax (`{el1,el2}`), which is correct
    // for `text[]`/`int[]` columns but wrong for a `jsonb` column storing a
    // JSON array -- `[evidenceRef].join(',')` would stringify the object via
    // `.toString()` into the literal text "[object Object]", which Postgres
    // then rejects as invalid JSON (error 22P02). Passing the value as an
    // already-serialized JSON *string* instead hits `.contains()`'s string
    // branch, which passes it through untouched and produces valid `cs.`
    // JSON-containment syntax. Confirmed against the live local Supabase
    // instance that the array form errors and is silently swallowed here
    // (leaving `alreadyFiredFor` always returning false), while this string
    // form works.
    //
    // `kind` is now part of the match: adding a second metric-level rule
    // (trend crossing, alongside new-90-day-max) means two different rule
    // types can reference the SAME day's entry as evidence -- without a
    // `kind` filter, one rule firing would make `alreadyFiredFor` wrongly
    // report the OTHER rule as already-fired too, since both would match on
    // (user, source_type, source_id, evidence_ref) alone.
    const { data, error } = await this.supabase.client
      .from('receipts')
      .select('id')
      .eq('user_id', userId)
      .eq('kind', kind)
      .eq('source_type', sourceType)
      .eq('source_id', sourceId)
      .contains('evidence_refs', JSON.stringify([evidenceRef]))
      .limit(1);
    if (error) throw new Error(`alreadyFiredFor query failed: ${error.message}`);
    return (data?.length ?? 0) > 0;
  }

  private async underMonthlyCap(
    userId: string,
    sourceType: 'metric' | 'habit' | 'checklist',
    sourceId: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.supabase.client
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('source_type', sourceType)
      .eq('source_id', sourceId)
      .gte('fired_at', startOfMonthIso(now));
    return (count ?? 0) < MONTHLY_RECEIPT_CAP;
  }

  private async insertReceipt(
    userId: string,
    input: {
      kind: string;
      headline: string;
      mathDetail: string;
      evidenceRefs: { type: string; id: string }[];
      sourceType: 'metric' | 'habit' | 'checklist';
      sourceId: string;
    },
  ): Promise<ReceiptRecord> {
    const { data, error } = await this.supabase.client
      .from('receipts')
      .insert({
        user_id: userId,
        kind: input.kind,
        headline: input.headline,
        math_detail: input.mathDetail,
        evidence_refs: input.evidenceRefs,
        source_type: input.sourceType,
        source_id: input.sourceId,
      })
      .select('id, kind, headline, math_detail, evidence_refs, fired_at, acknowledged_at')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'Failed to insert receipt');

    return {
      id: data.id,
      kind: data.kind,
      headline: data.headline,
      mathDetail: data.math_detail,
      evidenceRefs: data.evidence_refs,
      firedAt: data.fired_at,
      acknowledgedAt: data.acknowledged_at,
    };
  }
}
