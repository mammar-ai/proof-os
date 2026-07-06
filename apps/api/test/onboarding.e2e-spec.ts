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
  return { userId, accessToken: signedIn.session!.access_token, client: anon };
}

describe('Onboarding (e2e, live local Supabase) -- replicates the exact Postgres operations the Server Actions perform', () => {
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

  it('a fresh signup has no archetype and onboarding_completed_at is null', async () => {
    const { userId, client } = await createSignedInUser(admin, `onboard-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data } = await client
      .from('users')
      .select('archetype, onboarding_completed_at')
      .eq('id', userId)
      .single();
    expect(data!.archetype).toBeNull();
    expect(data!.onboarding_completed_at).toBeNull();
  });

  it('completes the full Verdict Zero flow end to end and produces a real, checkable rating', async () => {
    const { userId, accessToken, client } = await createSignedInUser(
      admin,
      `onboard-b-${Date.now()}@example.com`,
    );
    createdUserIds.push(userId);
    const today = new Date().toISOString().slice(0, 10);

    // Step 1: Pick Your Proof
    await client.from('users').update({ archetype: "I trust my gut..." }).eq('id', userId);

    // Step 2: Verdict Zero -- seed decision, sealed at 85% confidence.
    const { data: seedDecision } = await client
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: today,
        decision_summary: 'Hired the agency',
        chosen_option: 'Hired them',
        expected_outcome: 'They ship on time',
        confidence_pct: 85,
        review_due_date: today,
        is_seed: true,
        stakes_tier: 'seed',
        sealed_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    // Grade it immediately via the EXISTING, unmodified grading endpoint.
    const gradeRes = await request(app.getHttpServer())
      .post(`/decisions/${seedDecision!.id}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'They missed the deadline', outcomeScore: 0, wasGoodDecision: null, lesson: null });
    expect(gradeRes.status).toBe(201);

    const { data: history } = await admin
      .from('rating_history')
      .select('weight, delta')
      .eq('decision_review_id', gradeRes.body.reviewId)
      .single();
    expect(Number(history!.weight)).toBe(0.25); // seed weight, proven live
    // 1200 confident-miss at 25% weight is a small negative delta, not the full -30 cap.
    expect(Number(history!.delta)).toBeLessThan(0);
    expect(Number(history!.delta)).toBeGreaterThan(-30);

    // Step 3: One Live Wire -- a real sealed decision, plus the 48h micro-decision.
    const reviewDate = new Date();
    reviewDate.setDate(reviewDate.getDate() + 14);
    const { data: liveWire } = await client
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: today,
        decision_summary: 'Raise prices 10%',
        chosen_option: 'Raise them',
        expected_outcome: 'Churn stays under 5%',
        confidence_pct: 70,
        review_due_date: reviewDate.toISOString().slice(0, 10),
        stakes_tier: 'standard',
        sealed_at: new Date().toISOString(),
      })
      .select('id, review_due_date')
      .single();
    expect(liveWire!.review_due_date).toBe(reviewDate.toISOString().slice(0, 10));

    const microDate = new Date();
    microDate.setDate(microDate.getDate() + 2);
    const { data: micro } = await client
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: today,
        decision_summary: 'Will the client sign by Friday?',
        chosen_option: '',
        expected_outcome: 'Will the client sign by Friday?',
        confidence_pct: 60,
        review_due_date: microDate.toISOString().slice(0, 10),
        stakes_tier: 'sprint',
        sealed_at: new Date().toISOString(),
      })
      .select('id, stakes_tier')
      .single();
    expect(micro!.stakes_tier).toBe('sprint');

    // Step 4: checklist from a confession.
    const { data: checklist } = await client
      .from('checklists')
      .insert({ user_id: userId, name: 'My checklist', checklist_type: 'do_confirm' })
      .select('id')
      .single();
    await client.from('checklist_items').insert([
      { checklist_id: checklist!.id, position: 1, content: 'Write the tripwire first', is_killer_item: true },
      { checklist_id: checklist!.id, position: 2, content: 'Set a review date', is_killer_item: false },
    ]);

    // Step 5: complete onboarding.
    await client.from('users').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', userId);

    const { data: finalUser } = await admin
      .from('users')
      .select('archetype, onboarding_completed_at')
      .eq('id', userId)
      .single();
    expect(finalUser!.archetype).toBe("I trust my gut...");
    expect(finalUser!.onboarding_completed_at).toBeTruthy();

    const { data: allDecisions } = await admin
      .from('decision_entries')
      .select('stakes_tier, is_seed')
      .eq('user_id', userId);
    expect(allDecisions).toHaveLength(3); // seed + live-wire + micro
    expect(allDecisions!.filter((d) => d.is_seed)).toHaveLength(1);
    expect(allDecisions!.filter((d) => d.stakes_tier === 'sprint')).toHaveLength(1);

    const { data: ratingCurrent } = await admin
      .from('rating_current')
      .select('rating, graded_count')
      .eq('user_id', userId)
      .single();
    expect(ratingCurrent!.graded_count).toBe(1); // only the seed decision has been graded so far
    expect(Number(ratingCurrent!.rating)).not.toBe(1200); // moved from the starting rating
  });
});
