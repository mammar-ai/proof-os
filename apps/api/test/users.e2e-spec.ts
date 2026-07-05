import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

describe('UsersController (e2e)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  let userId: string;
  let accessToken: string;
  let email: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    // A real, live-Supabase-issued token, not a fabricated one -- the guard
    // validates tokens via supabase.auth.getUser(), which only ever accepts
    // tokens Supabase itself issued. See supabase-auth.guard.ts's doc
    // comment for why a manually signed HS256 token (this test's old
    // approach) can no longer be used to prove this guard works.
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    email = `users-e2e-${Date.now()}@example.com`;
    const { data: created } = await admin.auth.admin.createUser({
      email,
      password: TEST_PASSWORD,
      email_confirm: true,
    });
    userId = created!.user!.id;

    const anon = createClient(SUPABASE_URL, ANON_KEY);
    const { data: signedIn } = await anon.auth.signInWithPassword({
      email,
      password: TEST_PASSWORD,
    });
    accessToken = signedIn!.session!.access_token;
  }, 20000);

  afterAll(async () => {
    await admin.auth.admin.deleteUser(userId);
    await app.close();
  });

  it('rejects requests with no token', () => {
    return request(app.getHttpServer()).get('/users/me').expect(401);
  });

  it('returns the authenticated user for a real Supabase-issued token', async () => {
    const res = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: userId, email, role: 'authenticated' });
  });
});
