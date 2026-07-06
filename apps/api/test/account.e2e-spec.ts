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

describe('Account export/delete (e2e, live local Supabase)', () => {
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
      await admin.auth.admin.deleteUser(id).catch(() => {});
    }
    await app.close();
  });

  it('exports every user-owned row, including decisions and settings', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `acct-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Exportable decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      sealed_at: new Date().toISOString(),
    });

    // checklist_items and metric_entries have no direct user_id column
    // (only checklist_id / metric_definition_id) -- covered explicitly
    // here because a naive .eq('user_id', ...) export query against either
    // fails with Postgres 42703 and, if the failure is swallowed, silently
    // reads as "this user has none" instead of erroring.
    const { data: checklist } = await admin
      .from('checklists')
      .insert({ user_id: userId, name: 'Exportable checklist', checklist_type: 'do_confirm' })
      .select('id')
      .single();
    await admin.from('checklist_items').insert({ checklist_id: checklist!.id, position: 1, content: 'Exportable item' });

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Exportable metric' })
      .select('id')
      .single();
    await admin.from('metric_entries').insert({ metric_definition_id: metric!.id, entry_date: '2026-01-01', value: 5 });

    const res = await request(app.getHttpServer()).get('/account/export').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.decision_entries).toHaveLength(1);
    expect(res.body.decision_entries[0].decision_summary).toBe('Exportable decision');
    expect(res.body.user_settings).toHaveLength(1);
    expect(res.body.checklist_items).toHaveLength(1);
    expect(res.body.checklist_items[0].content).toBe('Exportable item');
    expect(res.body.metric_entries).toHaveLength(1);
    expect(Number(res.body.metric_entries[0].value)).toBe(5);
  });

  it('deletes a single decision without touching the account', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `acct-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: decision } = await admin
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: '2026-01-01',
        decision_summary: 'Deletable decision',
        chosen_option: 'A',
        expected_outcome: 'expected',
        confidence_pct: 70,
        review_due_date: '2026-01-15',
        sealed_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    const res = await request(app.getHttpServer())
      .delete(`/account/decisions/${decision!.id}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const { data: remaining } = await admin.from('decision_entries').select('id').eq('user_id', userId);
    expect(remaining).toHaveLength(0);

    const { data: stillThere } = await admin.from('users').select('id').eq('id', userId).maybeSingle();
    expect(stillThere).toBeTruthy();
  });

  it('deleting the account cascades to every owned row (proving the FK ON DELETE CASCADE chain live, not just reading the schema)', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `acct-c-${Date.now()}@example.com`);

    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Will be cascaded away',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      sealed_at: new Date().toISOString(),
    });
    const { data: checklist } = await admin
      .from('checklists')
      .insert({ user_id: userId, name: 'Will be cascaded', checklist_type: 'do_confirm' })
      .select('id')
      .single();

    const res = await request(app.getHttpServer()).delete('/account/me').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const { data: userRow } = await admin.from('users').select('id').eq('id', userId).maybeSingle();
    expect(userRow).toBeNull();
    const { data: decisions } = await admin.from('decision_entries').select('id').eq('user_id', userId);
    expect(decisions).toHaveLength(0);
    const { data: checklists } = await admin.from('checklists').select('id').eq('id', checklist!.id);
    expect(checklists).toHaveLength(0);
    // Not added to createdUserIds -- already deleted by the test itself; afterAll's cleanup no-ops safely via .catch(() => {}).
  });
});
