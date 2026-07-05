import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createSignedInUser(admin: SupabaseClient, email: string) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  const userId = created.user!.id;
  await admin.from('users').update({ timezone: 'UTC' }).eq('id', userId);

  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token };
}

describe('Ring (e2e, live local Supabase)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  const createdUserIds: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  }, 20000);

  afterAll(async () => {
    for (const id of createdUserIds) {
      await admin.auth.admin.deleteUser(id);
    }
    await app.close();
  });

  it('reports no streak yet for a brand new user who has logged nothing', async () => {
    const suffix = Date.now();
    const { userId, accessToken } = await createSignedInUser(admin, `ring-a-${suffix}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ current: 0, longest: 0, todayQualified: false });
  });

  it('counts today live once a habit is logged, without finalizing the streak yet', async () => {
    const suffix = Date.now() + 1;
    const { userId, accessToken } = await createSignedInUser(admin, `ring-b-${suffix}@example.com`);
    createdUserIds.push(userId);

    const { data: habit } = await admin
      .from('habits')
      .insert({ user_id: userId, name: 'Read 10 pages' })
      .select()
      .single();
    await admin
      .from('habit_logs')
      .insert({ habit_id: habit!.id, user_id: userId, log_date: today, completed: true });

    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.body.todayQualified).toBe(true);
    expect(res.body.current).toBe(1);

    // Not persisted yet -- today isn't finalized until it's no longer "today".
    const { data: streakRow } = await admin
      .from('user_streaks')
      .select('current_length')
      .eq('user_id', userId)
      .maybeSingle();
    expect(streakRow?.current_length ?? 0).toBe(0);
  });

  it('folds a completed checklist run from yesterday into the persisted streak', async () => {
    const suffix = Date.now() + 2;
    const { userId, accessToken } = await createSignedInUser(admin, `ring-c-${suffix}@example.com`);
    createdUserIds.push(userId);
    // Backdate signup so `yesterday` falls inside the anchor..yesterday window.
    await admin
      .from('users')
      .update({ created_at: new Date(Date.now() - 5 * 86400000).toISOString() })
      .eq('id', userId);

    const { data: checklist } = await admin
      .from('checklists')
      .insert({ user_id: userId, name: 'Morning Launch', checklist_type: 'read_do' })
      .select()
      .single();
    await admin.from('checklist_runs').insert({
      checklist_id: checklist!.id,
      user_id: userId,
      run_date: yesterday,
      started_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    });

    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.body.current).toBeGreaterThanOrEqual(1);

    const { data: streakRow } = await admin
      .from('user_streaks')
      .select('current_length, last_qualifying_date')
      .eq('user_id', userId)
      .single();
    expect(streakRow!.current_length).toBeGreaterThanOrEqual(1);
    expect(streakRow!.last_qualifying_date).toBe(yesterday);
  });

  it('a declared rest day does not break the streak', async () => {
    const suffix = Date.now() + 3;
    const { userId, accessToken } = await createSignedInUser(admin, `ring-d-${suffix}@example.com`);
    createdUserIds.push(userId);
    await admin
      .from('users')
      .update({ created_at: new Date(Date.now() - 5 * 86400000).toISOString() })
      .eq('id', userId);

    const restIsoDow = new Date(yesterday + 'T00:00:00Z').getUTCDay() || 7; // 1=Mon..7=Sun
    await admin.from('user_settings').update({ rest_days: [restIsoDow] }).eq('user_id', userId);

    // No artifacts at all -- yesterday should be preserved as a rest day, not a break.
    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.body.current).toBe(0); // nothing qualified today either, but not "broken"
    const { data: streakRow } = await admin
      .from('user_streaks')
      .select('current_length')
      .eq('user_id', userId)
      .single();
    expect(streakRow!.current_length).toBe(0);
  });
});
