import { Injectable } from '@nestjs/common';
import type { DayRecord } from '@proof-os/shared';
import { SupabaseService } from '../supabase/supabase.service';
import { addDaysToKey, dateKeyInTimezone, eachDateKey, todayKeyInTimezone } from './date-window';

export interface RingToday {
  current: number;
  longest: number;
  todayQualified: boolean;
  freezesAvailable: number;
}

// Safety valve: a gap this long is treated as an unrecoverable break rather
// than walked day-by-day. Matches the cap in date-window.ts's eachDateKey.
const MAX_WINDOW_DAYS = 370;

@Injectable()
export class RingService {
  constructor(private readonly supabase: SupabaseService) {}

  async getToday(userId: string): Promise<RingToday> {
    // Dynamic import: @proof-os/shared is a pure-ESM package; apps/api
    // compiles to CommonJS. A static `import { computeStreak }` would
    // transpile to a top-level require() and throw ERR_REQUIRE_ESM on any
    // Node version without require(esm) enabled (CI runs Node 20). Dynamic
    // import() of ESM from CJS has always worked, regardless of Node
    // version -- see the M2 plan's header for the full reasoning.
    const { computeStreak } = await import('@proof-os/shared');
    const client = this.supabase.client;

    const { data: userRow, error: userError } = await client
      .from('users')
      .select('timezone, created_at')
      .eq('id', userId)
      .single();
    if (userError || !userRow) throw new Error('User not found');

    const { data: settingsRow } = await client
      .from('user_settings')
      .select('rest_days')
      .eq('user_id', userId)
      .single();
    const restDays: number[] = settingsRow?.rest_days ?? [];

    const { data: streakRow } = await client
      .from('user_streaks')
      .select('current_length, longest_length, last_qualifying_date')
      .eq('user_id', userId)
      .maybeSingle();

    let persistedCurrent = streakRow?.current_length ?? 0;
    let persistedLongest = streakRow?.longest_length ?? 0;
    const lastQualifyingDate: string | null = streakRow?.last_qualifying_date ?? null;

    const today = todayKeyInTimezone(userRow.timezone);
    const yesterday = addDaysToKey(today, -1);
    const signupDate = dateKeyInTimezone(new Date(userRow.created_at), userRow.timezone);

    let anchor = lastQualifyingDate ? addDaysToKey(lastQualifyingDate, 1) : signupDate;
    if (anchor < addDaysToKey(today, -MAX_WINDOW_DAYS)) {
      anchor = yesterday;
      persistedCurrent = 0;
    }

    let qualifyingDates: Set<string>;

    if (anchor <= yesterday) {
      qualifyingDates = await this.getQualifyingDates(userId, anchor, today);
      const windowDays = eachDateKey(anchor, yesterday);
      const dayRecords: DayRecord[] = windowDays.map((date) => ({
        date,
        qualified: qualifyingDates.has(date),
      }));

      const { data: freezeRows } = await client
        .from('streak_freezes')
        .select('id, earned_at')
        .eq('user_id', userId)
        .is('consumed_on', null)
        .order('earned_at', { ascending: true });
      const freezesAvailableForWindow = freezeRows?.length ?? 0;

      const result = computeStreak(dayRecords, { restDays }, freezesAvailableForWindow);

      const newCurrent = result.brokenOn ? result.current : persistedCurrent + result.current;
      const newLongest = Math.max(persistedLongest, newCurrent);

      for (let i = 0; i < result.freezesConsumed.length; i++) {
        const freezeId = freezeRows![i].id;
        await client
          .from('streak_freezes')
          .update({ consumed_on: result.freezesConsumed[i] })
          .eq('id', freezeId);
      }

      await client.from('user_streaks').upsert(
        {
          user_id: userId,
          current_length: newCurrent,
          longest_length: newLongest,
          last_qualifying_date: yesterday,
        },
        { onConflict: 'user_id' },
      );

      persistedCurrent = newCurrent;
      persistedLongest = newLongest;
    } else {
      qualifyingDates = await this.getQualifyingDates(userId, today, today);
    }

    const todayQualified = qualifyingDates.has(today);
    const displayCurrent = persistedCurrent + (todayQualified ? 1 : 0);

    const { count: freezesAvailable } = await client
      .from('streak_freezes')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('consumed_on', null);

    return {
      current: displayCurrent,
      longest: Math.max(persistedLongest, displayCurrent),
      todayQualified,
      freezesAvailable: freezesAvailable ?? 0,
    };
  }

  /** Every user-timezone date in [from, to] on which at least one real act happened. */
  private async getQualifyingDates(userId: string, from: string, to: string): Promise<Set<string>> {
    const client = this.supabase.client;
    const dates = new Set<string>();

    const { data: runs } = await client
      .from('checklist_runs')
      .select('run_date')
      .eq('user_id', userId)
      .not('completed_at', 'is', null)
      .gte('run_date', from)
      .lte('run_date', to);
    runs?.forEach((r) => dates.add(r.run_date));

    const { data: logs } = await client
      .from('habit_logs')
      .select('log_date')
      .eq('user_id', userId)
      .eq('completed', true)
      .gte('log_date', from)
      .lte('log_date', to);
    logs?.forEach((l) => dates.add(l.log_date));

    const { data: entries } = await client
      .from('metric_entries')
      .select('entry_date, metric_definitions!inner(user_id)')
      .eq('metric_definitions.user_id', userId)
      .gte('entry_date', from)
      .lte('entry_date', to);
    entries?.forEach((e) => dates.add(e.entry_date));

    return dates;
  }
}
