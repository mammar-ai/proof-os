import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';
import { InsightMiningService } from '../src/modules/ai/insight-mining.service';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createTestUser(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true });
  if (error) throw error;
  return data.user!.id;
}

describe('Insight mining (e2e, live local Supabase)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  let service: InsightMiningService;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    service = moduleRef.get(InsightMiningService);
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  }, 20000);

  afterAll(async () => {
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
    await app.close();
  });

  it('writes no ai_insights row when the user has no AI provider connected (silence is correct)', async () => {
    const userId = await createTestUser(admin, `insight-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    await service.mineForUser(userId, new Date().toISOString());

    const { data: insights } = await admin.from('ai_insights').select('id').eq('user_id', userId);
    expect(insights).toHaveLength(0);
  });
});
