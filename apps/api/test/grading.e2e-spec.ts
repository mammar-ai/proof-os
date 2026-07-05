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

async function sealDecision(
  admin: SupabaseClient,
  userId: string,
  overrides: Partial<{ confidence_pct: number; stakes_tier: string }> = {},
) {
  const { data, error } = await admin
    .from('decision_entries')
    .insert({
      user_id: userId,
      decision_date: new Date().toISOString().slice(0, 10),
      decision_summary: 'Test decision',
      chosen_option: 'Option A',
      expected_outcome: 'It works out',
      confidence_pct: overrides.confidence_pct ?? 85,
      review_due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      stakes_tier: overrides.stakes_tier ?? 'standard',
      sealed_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

describe('Grading (e2e, live local Supabase)', () => {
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

  it('grades a decision and moves the rating, persisting all three tables atomically', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId, { confidence_pct: 85 });

    const res = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'It worked', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    expect(res.status).toBe(201);
    expect(res.body.ratingAfter).toBeGreaterThan(res.body.ratingBefore);

    const { data: review } = await admin
      .from('decision_reviews')
      .select('id, outcome_score')
      .eq('decision_entry_id', decisionId)
      .single();
    expect(review).toBeTruthy();

    const { data: ratingState } = await admin.from('rating_state').select('rating, graded_count').eq('user_id', userId).single();
    expect(Number(ratingState!.rating)).toBeCloseTo(res.body.ratingAfter, 5);
    expect(ratingState!.graded_count).toBe(1);

    const { data: history } = await admin.from('rating_history').select('*').eq('decision_review_id', review!.id).single();
    expect(history).toBeTruthy();
    expect(Number(history!.delta)).toBeCloseTo(res.body.delta, 5);

    const { data: decisionRow } = await admin.from('decision_entries').select('status').eq('id', decisionId).single();
    expect(decisionRow!.status).toBe('reviewed');
  });

  it('rejects grading the same decision twice via /grade', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId);

    await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'It worked', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    const res = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'again', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    expect(res.status).toBe(400);
  });

  it('allows exactly one revision, appending a second rating_history row', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId, { confidence_pct: 85 });

    await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'Thought it worked', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    const reviseRes = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade/revise`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'Actually it missed', outcomeScore: 0, wasGoodDecision: false, lesson: 'Misremembered' });
    expect(reviseRes.status).toBe(201);

    const { data: review } = await admin
      .from('decision_reviews')
      .select('id, revised_after_reveal, outcome_score')
      .eq('decision_entry_id', decisionId)
      .single();
    expect(review!.revised_after_reveal).toBe(true);
    expect(Number(review!.outcome_score)).toBe(0);

    const { data: historyRows } = await admin
      .from('rating_history')
      .select('id')
      .eq('decision_review_id', review!.id);
    expect(historyRows).toHaveLength(2);

    const secondRevise = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade/revise`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'once more', outcomeScore: 1, wasGoodDecision: true, lesson: null });
    expect(secondRevise.status).toBe(400);
  });

  it('never breaches the -30 single-loss cap or the 1000 floor across a run of confident misses', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    for (let i = 0; i < 8; i++) {
      const decisionId = await sealDecision(admin, userId, { confidence_pct: 95 });
      const res = await request(app.getHttpServer())
        .post(`/decisions/${decisionId}/grade`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ actualOutcome: 'missed', outcomeScore: 0, wasGoodDecision: false, lesson: null });

      expect(res.body.delta).toBeGreaterThanOrEqual(-30);
      expect(res.body.ratingAfter).toBeGreaterThanOrEqual(1000);
    }

    const { data: ratingState } = await admin.from('rating_state').select('rating, graded_count').eq('user_id', userId).single();
    expect(Number(ratingState!.rating)).toBeGreaterThanOrEqual(1000);
    expect(ratingState!.graded_count).toBe(8);

    const { data: history } = await admin.from('rating_history').select('delta').eq('user_id', userId);
    for (const row of history!) {
      expect(Number(row.delta)).toBeGreaterThanOrEqual(-30);
    }
  });

  it('the DB trigger rejects a direct service-role edit of a sealed field, bypassing the API entirely', async () => {
    const { userId } = await createSignedInUser(admin, `grade-e-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId, { confidence_pct: 70 });

    const { error } = await admin
      .from('decision_entries')
      .update({ confidence_pct: 99 })
      .eq('id', decisionId);

    expect(error).toBeTruthy();
    expect(error!.message).toMatch(/immutable/i);

    const { data: unchanged } = await admin
      .from('decision_entries')
      .select('confidence_pct')
      .eq('id', decisionId)
      .single();
    expect(unchanged!.confidence_pct).toBe(70);
  });
});
