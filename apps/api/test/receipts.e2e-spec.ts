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

  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token };
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

describe('Receipts (e2e, live local Supabase)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  const createdUserIds: string[] = [];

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

  it('fires a 90-day-max receipt when a metric genuinely beats its own baseline', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Deep work', unit: 'hours' })
      .select('id')
      .single();

    const steady = [10, 11, 9, 10, 12, 9, 10, 11, 10];
    for (let i = 0; i < steady.length; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(steady.length - i),
        value: steady[i],
      });
    }
    await admin.from('metric_entries').insert({
      metric_definition_id: metric!.id,
      entry_date: daysAgo(0),
      value: 20,
    });

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].kind).toBe('90_day_max');
    expect(res.body[0].evidenceRefs).toHaveLength(1);
    expect(res.body[0].evidenceRefs[0].type).toBe('metric_entry');

    const { data: stored } = await admin.from('receipts').select('*').eq('user_id', userId);
    expect(stored).toHaveLength(1);
    expect(stored![0].evidence_refs).toBeTruthy();
  });

  it('stays silent when nothing genuine happened', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Net worth', unit: 'USD' })
      .select('id')
      .single();

    for (let i = 0; i < 12; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(12 - i),
        value: 100 + (i % 2),
      });
    }

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it('enforces the monthly cap of 2 receipts per metric while still resurfacing the already-fired, unacknowledged ones', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Sales', unit: 'count' })
      .select('id')
      .single();

    // Pre-seed 2 receipts already fired this month for this metric, left
    // unacknowledged -- evaluate() is now expected to resurface exactly
    // these 2 (per the documented "acknowledged_at IS NULL = still queued"
    // contract), but must NOT insert a 3rd despite a genuine new signal.
    for (let i = 0; i < 2; i++) {
      await admin.from('receipts').insert({
        user_id: userId,
        kind: '90_day_max',
        headline: 'Pre-seeded',
        evidence_refs: [{ type: 'metric_entry', id: '00000000-0000-0000-0000-00000000000' + i }],
        source_type: 'metric',
        source_id: metric!.id,
      });
    }

    const steady = [10, 11, 9, 10, 12, 9, 10, 11, 10];
    for (let i = 0; i < steady.length; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(steady.length - i),
        value: steady[i],
      });
    }
    await admin.from('metric_entries').insert({
      metric_definition_id: metric!.id,
      entry_date: daysAgo(0),
      value: 30,
    });

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    // The 2 pre-seeded, still-unacknowledged receipts are resurfaced ...
    expect(res.body).toHaveLength(2);
    expect(res.body.every((r: { headline: string }) => r.headline === 'Pre-seeded')).toBe(true);

    // ... but the genuine new signal does NOT get a 3rd receipt inserted,
    // because the monthly cap (2/metric/month) is already exhausted.
    const { count } = await admin
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    expect(count).toBe(2);
  });

  it('does not insert a duplicate receipt when evaluate() is called twice for the same fresh signal, but keeps resurfacing it until acknowledged', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-e-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Revenue', unit: 'USD' })
      .select('id')
      .single();

    const steady = [10, 11, 9, 10, 12, 9, 10, 11, 10];
    for (let i = 0; i < steady.length; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(steady.length - i),
        value: steady[i],
      });
    }
    await admin.from('metric_entries').insert({
      metric_definition_id: metric!.id,
      entry_date: daysAgo(0),
      value: 25,
    });

    const first = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(first.body).toHaveLength(1);

    const second = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);
    // Still resurfaced (not yet acknowledged) -- but it's the SAME receipt,
    // proving the dedupe check prevented a second insert for the same signal.
    expect(second.body).toHaveLength(1);
    expect(second.body[0].id).toBe(first.body[0].id);

    const { count } = await admin
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    expect(count).toBe(1);
  });

  it('lists and acknowledges receipts', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: receipt } = await admin
      .from('receipts')
      .insert({
        user_id: userId,
        kind: 'personal_record',
        headline: 'Test receipt',
        evidence_refs: [{ type: 'habit_log', id: '00000000-0000-0000-0000-000000000000' }],
      })
      .select('id')
      .single();

    const listRes = await request(app.getHttpServer())
      .get('/receipts')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].acknowledgedAt).toBeNull();

    const ackRes = await request(app.getHttpServer())
      .post(`/receipts/${receipt!.id}/acknowledge`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(ackRes.status).toBe(201);

    const { data: updated } = await admin.from('receipts').select('acknowledged_at').eq('id', receipt!.id).single();
    expect(updated!.acknowledged_at).toBeTruthy();
  });

  it('fires a personal-record receipt when a habit sets a genuine new best streak', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-f-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: habit } = await admin
      .from('habits')
      .insert({ user_id: userId, name: 'Morning pages' })
      .select('id')
      .single();

    // First run: a 10-day streak, then a 25-day gap, then today's run reaching
    // 12 consecutive days -- a genuine new best (beats the prior best of 10).
    // Total history spans well over 30 days, satisfying the min-history gate.
    for (let i = 0; i < 10; i++) {
      await admin.from('habit_logs').insert({
        habit_id: habit!.id,
        user_id: userId,
        log_date: daysAgo(45 - i),
        completed: true,
      });
    }
    for (let i = 0; i < 12; i++) {
      await admin.from('habit_logs').insert({
        habit_id: habit!.id,
        user_id: userId,
        log_date: daysAgo(11 - i),
        completed: true,
      });
    }

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].kind).toBe('personal_record');
    expect(res.body[0].evidenceRefs).toHaveLength(1);
    expect(res.body[0].evidenceRefs[0].type).toBe('habit_log');
  });
});
