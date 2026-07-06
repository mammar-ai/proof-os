import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createTestUser(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true });
  if (error) throw error;
  return data.user!.id;
}

describe('decision_calibration_by_domain (e2e, live local Supabase)', () => {
  let admin: SupabaseClient;
  const createdUserIds: string[] = [];

  beforeAll(() => {
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  });

  afterAll(async () => {
    for (const id of createdUserIds) {
      await admin.auth.admin.deleteUser(id);
    }
  });

  it('groups hit rate by domain across at least 2 different domains', async () => {
    const userId = await createTestUser(admin, `domain-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    // 2 "work" decisions, both hits; 1 "health" decision, a miss.
    const rows = [
      { domain: 'work', outcome: 1 },
      { domain: 'work', outcome: 1 },
      { domain: 'health', outcome: 0 },
    ];

    for (const row of rows) {
      const { data: decision } = await admin
        .from('decision_entries')
        .insert({
          user_id: userId,
          decision_date: '2026-01-01',
          decision_summary: 'test decision',
          chosen_option: 'A',
          expected_outcome: 'expected',
          confidence_pct: 70,
          review_due_date: '2026-01-15',
          domain: row.domain,
          sealed_at: new Date().toISOString(),
        })
        .select('id')
        .single();

      await admin.from('decision_reviews').insert({
        decision_entry_id: decision!.id,
        user_id: userId,
        actual_outcome: 'actual',
        outcome_score: row.outcome,
      });
    }

    const { data: breakdown, error } = await admin
      .from('decision_calibration_by_domain')
      .select('domain, n, hit_rate')
      .eq('user_id', userId)
      .order('domain', { ascending: true });

    expect(error).toBeNull();
    expect(breakdown).toHaveLength(2);
    const work = breakdown!.find((d) => d.domain === 'work');
    const health = breakdown!.find((d) => d.domain === 'health');
    expect(work!.n).toBe(2);
    expect(Number(work!.hit_rate)).toBeCloseTo(100, 5);
    expect(health!.n).toBe(1);
    expect(Number(health!.hit_rate)).toBeCloseTo(0, 5);
  });

  it('rejects changing domain after sealing (immutability trigger)', async () => {
    const userId = await createTestUser(admin, `domain-immutable-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: decision } = await admin
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: '2026-01-01',
        decision_summary: 'test decision',
        chosen_option: 'A',
        expected_outcome: 'expected',
        confidence_pct: 70,
        review_due_date: '2026-01-15',
        domain: 'work',
        sealed_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    const { error } = await admin.from('decision_entries').update({ domain: 'health' }).eq('id', decision!.id);
    expect(error).toBeTruthy();
    expect(error!.message).toContain('domain is immutable');
  });
});
