import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { addDaysToKey, todayKeyInTimezone } from '../src/modules/ring/date-window';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createTestUser(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true });
  if (error) throw error;
  return data.user!.id;
}

/** Today's ISO weekday (1=Mon..7=Sun) and HH:MM, both in the given timezone -- for setting verdict_drop_dow/time to "right now" so the window matches unconditionally. */
function nowInTimezone(timezone: string): { isoWeekday: number; time: string } {
  const now = new Date();
  const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  return { isoWeekday: map[weekdayShort], time };
}

describe('Notifications (e2e, live local Supabase)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  let service: NotificationsService;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    service = moduleRef.get(NotificationsService);
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  }, 20000);

  afterAll(async () => {
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
    await app.close();
  });

  it('sends a Verdict Drop digest referencing a real, due decision (whitelist + artifact-only)', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);

    const { isoWeekday, time } = nowInTimezone(timezone);
    // quiet_hours_start === quiet_hours_end means "never quiet" (see
    // isWithinQuietHours) -- pin it so this positive assertion is independent
    // of the wall-clock time the suite runs at (the default 22:00-08:00 window
    // otherwise silences this producer for anyone running it overnight UTC).
    await admin
      .from('user_settings')
      .update({ verdict_drop_dow: isoWeekday, verdict_drop_time: time, quiet_hours_start: '00:00', quiet_hours_end: '00:00' })
      .eq('user_id', userId);

    for (let i = 0; i < 2; i++) {
      await admin.from('decision_entries').insert({
        user_id: userId,
        decision_date: '2026-01-01',
        decision_summary: `Decision ${i}`,
        chosen_option: 'A',
        expected_outcome: 'expected',
        confidence_pct: 70,
        review_due_date: '2026-01-15',
        tripwire: `Tripwire text ${i}`,
        sealed_at: new Date().toISOString(),
      });
    }

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('verdict_drop_digest');
    expect(rows![0].artifact_type).toBe('decision_entry');
    expect(rows![0].artifact_id).toBeTruthy();
    expect(rows![0].payload.tripwire).toContain('Tripwire text');
  });

  it('never inserts a second row the same day, even if run twice (1-push/day budget)', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    const { isoWeekday, time } = nowInTimezone(timezone);
    // Never-quiet window (start === end) so the budget assertion is time-independent.
    await admin
      .from('user_settings')
      .update({ verdict_drop_dow: isoWeekday, verdict_drop_time: time, quiet_hours_start: '00:00', quiet_hours_end: '00:00' })
      .eq('user_id', userId);
    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Solo decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      tripwire: 'the tripwire',
      sealed_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();
    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rows).toHaveLength(1);
  });

  it('stays silent during quiet hours, even with a real due decision', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    const { isoWeekday, time } = nowInTimezone(timezone);
    // Quiet hours set to a window that covers right now.
    await admin
      .from('user_settings')
      .update({ verdict_drop_dow: isoWeekday, verdict_drop_time: time, quiet_hours_start: '00:00', quiet_hours_end: '23:59' })
      .eq('user_id', userId);
    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Quiet-hours decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      tripwire: 'tripwire',
      sealed_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rows).toHaveLength(0);
  });

  it('respects a per-trigger mute on verdict_drop templates', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    const { isoWeekday, time } = nowInTimezone(timezone);
    await admin
      .from('user_settings')
      .update({
        verdict_drop_dow: isoWeekday,
        verdict_drop_time: time,
        muted_templates: ['verdict_drop_single', 'verdict_drop_digest'],
      })
      .eq('user_id', userId);
    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Muted decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      tripwire: 'tripwire',
      sealed_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rows).toHaveLength(0);
  });

  it('sends a checklist-in-progress notification for a started-but-not-completed run today', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-e-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    // Push the drop window far away so it doesn't pre-empt this check; and pin
    // a never-quiet window (start === end) so this positive assertion doesn't
    // depend on the wall-clock time the suite runs at.
    await admin
      .from('user_settings')
      .update({ verdict_drop_dow: (nowInTimezone(timezone).isoWeekday % 7) + 1, quiet_hours_start: '00:00', quiet_hours_end: '00:00' })
      .eq('user_id', userId);

    const { data: checklist } = await admin
      .from('checklists')
      .insert({ user_id: userId, name: 'Morning Launch', checklist_type: 'read_do' })
      .select('id')
      .single();
    const today = new Date().toISOString().slice(0, 10);
    await admin.from('checklist_runs').insert({
      checklist_id: checklist!.id,
      user_id: userId,
      run_date: today,
      started_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('checklist_run_in_progress');
    expect(rows![0].artifact_type).toBe('checklist_run');
  });

  it('sends exactly one comeback_day_7 push for a user absent 7 days, and does not repeat it the next run', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-f-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    // Never-quiet window (start === end) so this positive assertion is
    // independent of the wall-clock time the suite runs at.
    await admin
      .from('user_settings')
      .update({ quiet_hours_start: '00:00', quiet_hours_end: '00:00' })
      .eq('user_id', userId);

    // Computed via the same UTC-anchored date-key arithmetic the producer
    // itself uses (todayKeyInTimezone/addDaysToKey), not local Date.setDate()
    // -- this machine's local timezone (Asia/Calcutta, UTC+5:30) can shift a
    // local-time "7 days ago" onto the wrong UTC calendar date, which would
    // make the producer compute an off-by-one absenceDays and silently fail
    // this assertion instead of testing what it claims to.
    const sevenDaysAgoKey = addDaysToKey(todayKeyInTimezone(timezone), -7);
    // user_streaks has no signup-time auto-create row (this project's
    // documented "no auto-create row" bug class) -- a fresh test user has no
    // row yet, so .update(...).eq(...) would silently affect 0 rows. upsert
    // instead.
    await admin.from('user_streaks').upsert({ user_id: userId, last_qualifying_date: sevenDaysAgoKey });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('comeback_day_7');
    expect(rows![0].artifact_type).toBe('user_streak');

    // Running again (simulating the next tick, still the same absence episode) must not duplicate it.
    await service.runProducersForAllUsers();
    const { data: rowsAfter } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rowsAfter).toHaveLength(1);
  });

  it('sends a sparse-month Monthly Proof Report when a user has no graded decisions', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-g-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);

    // Calls the producer directly rather than going through runForUser's own
    // "is today the 1st" gate -- this test only makes sense to assert for
    // real on the 1st, so it exercises produceMonthlyProofReport
    // deterministically regardless of what day it actually is when the test
    // runs. It's a plain (non-underscored, non-`private`) method precisely
    // so tests can call it directly without an `as unknown` cast.
    await service.produceMonthlyProofReport(userId, timezone);

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('monthly_proof_report');
    expect(rows![0].channel).toBe('email');
    expect(rows![0].payload.sparse).toBe(true);
  });

  it('does not double-fire Comeback Protocol and Monthly Proof Report in the same tick', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-h-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);

    // Both producers are deliberately "ungated by the daily budget" (each
    // task's own plan section says so, independently) -- nothing stops them
    // from both firing in the same runForUser call whenever a user is
    // absent exactly 7 days AND today happens to be the 1st of the month.
    // Freeze the system clock onto exactly that coincidence (real Date, not
    // a hand-simulated guard) to exercise runForUser's actual code path.
    // Calls runForUser directly (fetching this one user's real settings row)
    // rather than runProducersForAllUsers, so the frozen clock doesn't also
    // perturb the other test users already created earlier in this suite.
    const frozenNow = new Date('2026-08-01T12:00:00.000Z');
    const sevenDaysAgoKey = addDaysToKey(todayKeyInTimezone(timezone, frozenNow), -7);
    await admin.from('user_streaks').upsert({ user_id: userId, last_qualifying_date: sevenDaysAgoKey });
    const { data: settingsRow } = await admin
      .from('user_settings')
      .select('verdict_drop_dow, verdict_drop_time, quiet_hours_start, quiet_hours_end, muted_templates, ring_expiry_push_enabled')
      .eq('user_id', userId)
      .single();

    jest.useFakeTimers({
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'clearImmediate',
        'nextTick',
        'queueMicrotask',
      ],
    });
    jest.setSystemTime(frozenNow);
    try {
      await service.runForUser(userId, timezone, settingsRow!);
    } finally {
      jest.useRealTimers();
    }

    const { data: rows } = await admin.from('notification_outbox').select('template_key').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('comeback_day_7');
  });
});
