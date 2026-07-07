import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';

// Live-verification scaffolding for a custom (OpenAI-compatible) endpoint.
// Unlike the other four providers, a custom endpoint has NO fixed base URL or
// model, so BOTH TEST_CUSTOM_ENDPOINT_API_KEY and TEST_CUSTOM_ENDPOINT_BASE_URL
// must be set for this suite to run (plus TEST_CUSTOM_ENDPOINT_MODEL to name a
// model that endpoint actually serves; it falls back to a common default).
// Scaffolding, not proof -- see anthropic-live.e2e-spec.ts's header.
const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';
const CUSTOM_KEY = process.env.TEST_CUSTOM_ENDPOINT_API_KEY;
const CUSTOM_BASE_URL = process.env.TEST_CUSTOM_ENDPOINT_BASE_URL;
const CUSTOM_MODEL = process.env.TEST_CUSTOM_ENDPOINT_MODEL ?? 'gpt-4o-mini';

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

// Both the key AND the base URL are required for a custom endpoint.
const maybeDescribe = CUSTOM_KEY && CUSTOM_BASE_URL ? describe : describe.skip;

maybeDescribe('BYOK AI: custom endpoint live (e2e, real API + live local Supabase)', () => {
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

  it('connects a real custom endpoint and drafts a real checklist', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `ai-custom-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const connect = await request(app.getHttpServer())
      .post('/ai/provider-config')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ provider: 'custom', baseUrl: CUSTOM_BASE_URL, apiKey: CUSTOM_KEY, model: CUSTOM_MODEL, backgroundModel: null });
    expect(connect.status).toBe(201);

    const res = await request(app.getHttpServer())
      .post('/ai/checklist-draft')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ description: 'I keep shipping code on Friday afternoon and it breaks over the weekend.' });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
  }, 30000);
});
