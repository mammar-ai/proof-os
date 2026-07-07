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
  const { data: created, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true });
  if (error) throw error;
  const userId = created.user!.id;
  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token };
}

describe('Week Card composition (e2e)', () => {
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
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
    await app.close();
  });

  it('composes a hard_week card when zero wins were logged', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `weekcard-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: review } = await admin
      .from('weekly_reviews')
      .insert({
        user_id: userId,
        week_start_date: '2026-02-02',
        wins: [],
        promises_kept: ['one thing'],
        promises_broken: [],
        top_3_next_week: ['try again'],
      })
      .select('id')
      .single();

    const res = await request(app.getHttpServer())
      .post('/week-cards/compose')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ weeklyReviewId: review!.id });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);

    const { data: card } = await admin.from('week_cards').select('*').eq('id', res.body.id).single();
    expect(card!.variant).toBe('hard_week');
    expect(card!.evidence.promises_kept).toBe(1);
  });

  it('composes a standard card for a genuinely good week', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `weekcard-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: review } = await admin
      .from('weekly_reviews')
      .insert({
        user_id: userId,
        week_start_date: '2026-02-09',
        wins: ['Shipped the feature', 'Ran every morning'],
        promises_kept: ['Daily standup', 'Code review'],
        promises_broken: [],
        top_3_next_week: ['Keep going'],
      })
      .select('id')
      .single();

    const res = await request(app.getHttpServer())
      .post('/week-cards/compose')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ weeklyReviewId: review!.id });

    expect(res.status).toBe(201);
    const { data: card } = await admin.from('week_cards').select('variant').eq('id', res.body.id).single();
    expect(card!.variant).toBe('standard');
  });
});
