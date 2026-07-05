import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * RLS shape coverage (see proof-os-schema.sql file header, convention 2):
 *   - owner-CRUD, direct user_id column      -> proven via `habits`
 *     (users, user_settings, checklists, metric_definitions, decision_entries,
 *      weekly_reviews share this identical policy shape)
 *   - owner-CRUD, via parent EXISTS          -> proven via `checklist_items`
 *     (checklist_run_items shares this identical policy shape)
 *   - owner-CRUD, denormalized user_id + composite FK -> proven via `habit_logs`
 *     (decision_reviews shares this identical policy shape)
 *   - owner-READ only, service-role writes   -> proven via `rating_state`
 *     (rating_history, user_streaks, streak_freezes, ai_review_sessions,
 *      week_cards, ai_insights, receipts, notification_outbox,
 *      ai_provider_configs share this identical policy shape)
 */

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createTestUser(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user!.id;
}

async function clientAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, ANON_KEY);
  const { error } = await client.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  if (error) throw error;
  return client;
}

describe('RLS proof (e2e, live local Supabase)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  let userAId: string;
  let userBId: string;
  let clientA: SupabaseClient;
  let clientB: SupabaseClient;

  beforeAll(async () => {
    const suffix = Date.now();
    userAId = await createTestUser(admin, `rls-a-${suffix}@example.com`);
    userBId = await createTestUser(admin, `rls-b-${suffix}@example.com`);
    clientA = await clientAs(`rls-a-${suffix}@example.com`);
    clientB = await clientAs(`rls-b-${suffix}@example.com`);
  }, 20000);

  afterAll(async () => {
    await admin.auth.admin.deleteUser(userAId);
    await admin.auth.admin.deleteUser(userBId);
  });

  it('owner-CRUD direct: user B cannot see user A row in `habits`', async () => {
    const { data: created, error: insertError } = await clientA
      .from('habits')
      .insert({ user_id: userAId, name: 'A-only habit' })
      .select()
      .single();
    expect(insertError).toBeNull();

    const { data: seenByB } = await clientB.from('habits').select('*').eq('id', created!.id);
    expect(seenByB).toEqual([]);

    const { data: seenByA } = await clientA.from('habits').select('*').eq('id', created!.id);
    expect(seenByA).toHaveLength(1);
  });

  it('owner-CRUD via parent EXISTS: user B cannot see user A row in `checklist_items`', async () => {
    const { data: checklist } = await clientA
      .from('checklists')
      .insert({ user_id: userAId, name: 'A checklist', checklist_type: 'do_confirm' })
      .select()
      .single();

    const { data: item } = await clientA
      .from('checklist_items')
      .insert({ checklist_id: checklist!.id, position: 1, content: 'step one' })
      .select()
      .single();

    const { data: seenByB } = await clientB.from('checklist_items').select('*').eq('id', item!.id);
    expect(seenByB).toEqual([]);
  });

  it('owner-CRUD denormalized user_id: user B cannot see user A row in `habit_logs`', async () => {
    const { data: habit } = await clientA
      .from('habits')
      .insert({ user_id: userAId, name: 'Another A habit' })
      .select()
      .single();

    const { data: log } = await clientA
      .from('habit_logs')
      .insert({ habit_id: habit!.id, user_id: userAId, log_date: '2026-07-05' })
      .select()
      .single();

    const { data: seenByB } = await clientB.from('habit_logs').select('*').eq('id', log!.id);
    expect(seenByB).toEqual([]);
  });

  it('owner-READ only: user B cannot see the service-role-written `rating_state` row for user A', async () => {
    await admin.from('rating_state').insert({ user_id: userAId, rating: 1250, graded_count: 3 });

    const { data: seenByB } = await clientB.from('rating_state').select('*').eq('user_id', userAId);
    expect(seenByB).toEqual([]);

    const { data: seenByA } = await clientA.from('rating_state').select('*').eq('user_id', userAId);
    expect(seenByA).toHaveLength(1);

    // Confirm the client (non-service-role) genuinely cannot write here either.
    const { error: writeError } = await clientA
      .from('rating_state')
      .update({ rating: 9999 })
      .eq('user_id', userAId);
    expect(writeError).not.toBeNull();
  });
});
