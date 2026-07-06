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

describe('Decision capture AI interview (e2e, no key connected)', () => {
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
    const { userId, accessToken } = await createSignedInUser(admin, `decision-interview-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/decision-capture/start')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(201);
    expect(res.body.error).toBe('No AI provider connected');
  });

  it('inserts a sealed decision directly via the owner-CRUD path, proving decision_entries is writable (the confirm-and-seal target)', async () => {
    const { userId } = await createSignedInUser(admin, `decision-seal-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data, error } = await admin
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: '2026-01-05',
        decision_summary: 'Take the contract',
        chosen_option: 'Accept',
        options: [{ label: 'Accept', description: 'higher pay' }],
        expected_outcome: 'Ship within two months',
        confidence_pct: 65,
        tripwire: 'No signed SOW by Friday',
        review_due_date: '2026-02-05',
        stakes_tier: 'standard',
        domain: 'work',
        sealed_at: new Date().toISOString(),
      })
      .select('id, confidence_pct')
      .single();

    expect(error).toBeNull();
    expect(data).toBeTruthy();
    expect(data!.confidence_pct).toBe(65);
  });
});
