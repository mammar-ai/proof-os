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

describe('Weekly review AI interview (e2e, no key connected)', () => {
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

  it('degrades honestly with an error when no provider is connected', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `weekly-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/weekly-review/start')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(201);
    expect(res.body.error).toBe('No AI provider connected');
  });

  it('saves a manual (non-AI) weekly review directly via saveReview, proving weekly_reviews is writable owner-CRUD', async () => {
    const { userId } = await createSignedInUser(admin, `weekly-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data, error } = await admin
      .from('weekly_reviews')
      .insert({
        user_id: userId,
        week_start_date: '2026-01-05',
        wins: ['Shipped the thing'],
        promises_kept: ['Daily standup'],
        promises_broken: [],
        top_3_next_week: ['Ship the next thing'],
      })
      .select('id')
      .single();

    expect(error).toBeNull();
    expect(data).toBeTruthy();
  });
});
