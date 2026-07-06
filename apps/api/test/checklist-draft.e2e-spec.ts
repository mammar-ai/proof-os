import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';
const GEMINI_KEY = process.env.TEST_GEMINI_API_KEY;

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

const maybeDescribe = GEMINI_KEY ? describe : describe.skip;

maybeDescribe('BYOK AI: Gemini live (e2e, real API + live local Supabase)', () => {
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

  it('connects a real Gemini key (verify-on-save actually calls the live API)', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `ai-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/provider-config')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ provider: 'google', baseUrl: null, apiKey: GEMINI_KEY, model: 'gemini-2.5-flash', backgroundModel: null });

    expect(res.status).toBe(201);
    expect(res.body.keyLast4).toBe(GEMINI_KEY!.slice(-4));

    const { data: row } = await admin
      .from('ai_provider_configs')
      .select('encrypted_key, verified_at')
      .eq('user_id', userId)
      .single();
    expect(row!.encrypted_key).not.toContain(GEMINI_KEY);
    expect(row!.verified_at).toBeTruthy();
  }, 30000);

  it('rejects an invalid key at verify-on-save without persisting it', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `ai-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/provider-config')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ provider: 'google', baseUrl: null, apiKey: 'not-a-real-key', model: 'gemini-2.5-flash', backgroundModel: null });

    expect(res.status).toBe(400);

    const { data: row } = await admin.from('ai_provider_configs').select('id').eq('user_id', userId).maybeSingle();
    expect(row).toBeNull();
  }, 30000);

  it('drafts a real checklist from a real Gemini call, persisting the transcript and passing zod validation', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `ai-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    await request(app.getHttpServer())
      .post('/ai/provider-config')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ provider: 'google', baseUrl: null, apiKey: GEMINI_KEY, model: 'gemini-2.5-flash', backgroundModel: null });

    const res = await request(app.getHttpServer())
      .post('/ai/checklist-draft')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ description: 'I keep shipping code on Friday afternoon and it breaks over the weekend with nobody around to fix it.' });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    if (res.body.ok) {
      expect(res.body.draft.items.length).toBeGreaterThanOrEqual(5);
      expect(res.body.draft.items.length).toBeLessThanOrEqual(9);
      expect(res.body.draft.items.filter((i: { is_killer_item: boolean }) => i.is_killer_item)).toHaveLength(1);
    }

    const { data: session } = await admin
      .from('ai_review_sessions')
      .select('status, transcript, structured_extraction, provider, model_used')
      .eq('user_id', userId)
      .single();
    expect(session!.status).toBe('completed');
    expect(session!.provider).toBe('google');
    expect(session!.structured_extraction).toBeTruthy();
  }, 30000);

  it('degrades honestly with kind "no_key" when no provider is connected', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `ai-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/checklist-draft')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ description: 'anything' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: false, kind: 'no_key', message: 'No AI provider connected' });
  });
});
