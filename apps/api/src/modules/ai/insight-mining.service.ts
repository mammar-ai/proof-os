import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { EncryptionService } from './encryption.service';
import { CitationVerificationService, type Citation } from './citation-verification.service';
import { createAdapter } from './adapters/adapter-factory';
import { eligibleTier, clearsCitationBar, type InsightTier } from './insight-tiers';

// Note: `BUCKET_FIRE_FLOOR`/`BUCKET_HEDGE_FLOOR` are exported from
// insight-tiers.ts for the deferred, finer-grained deterministic bucket
// precomputation (hedged language + confidence intervals for buckets between
// n=5 and n=10), a bounded follow-up documented in the plan's Task 3 note.
// This milestone's mining prompt asks the model to propose freely and relies
// entirely on citation verification as the gate, so the floors are not
// imported here yet -- doing so would be a dead import until that follow-up
// lands.

const INSIGHT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    content: { type: 'string' },
    citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          entry_type: { type: 'string', enum: ['checklist_run', 'habit_log', 'metric_entry', 'decision_entry', 'decision_review'] },
          entry_id: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['entry_type', 'entry_id', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['content', 'citations'],
  additionalProperties: false,
};

const TIER_ORDER: InsightTier[] = ['longitudinal', 'contextual', 'correlational', 'descriptive'];

@Injectable()
export class InsightMiningService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly encryption: EncryptionService,
    private readonly citations: CitationVerificationService,
  ) {}

  @Cron(CronExpression.EVERY_WEEK)
  async mineForAllUsers(): Promise<void> {
    const { data: users } = await this.supabase.client.from('users').select('id, created_at');
    for (const user of users ?? []) {
      await this.mineForUser(user.id, user.created_at);
    }
  }

  async mineForUser(userId: string, createdAt: string): Promise<void> {
    const accountAgeDays = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000);
    const startingTier = eligibleTier(accountAgeDays);
    const startIndex = TIER_ORDER.indexOf(startingTier);

    const { data: config } = await this.supabase.client
      .from('ai_provider_configs')
      .select('provider, base_url, encrypted_key, background_model, model')
      .eq('user_id', userId)
      .eq('is_default', true)
      .maybeSingle();
    if (!config) return; // no key connected -- mining is silent, not an error

    const adapter = createAdapter({
      provider: config.provider,
      apiKey: this.encryption.decrypt(config.encrypted_key),
      model: config.background_model ?? config.model,
      baseUrl: config.base_url,
    });

    // Try the highest tier this account's age qualifies for first, falling
    // through to lower tiers if a higher one's citations don't verify --
    // "the one candidate pattern," picking the strongest one that actually
    // clears the evidence bar rather than the first one attempted.
    for (let i = startIndex; i < TIER_ORDER.length; i++) {
      const tier = TIER_ORDER[i];
      const fired = await this.attemptTier(userId, tier, adapter);
      if (fired) return;
    }
    // No candidate cleared the bar this week -- silence is correct (Receipts
    // engine precedent). No row is written; the UI's own fallback copy runs.
  }

  private async attemptTier(
    userId: string,
    tier: InsightTier,
    adapter: ReturnType<typeof createAdapter>,
  ): Promise<boolean> {
    const now = new Date();
    const periodStart = new Date(now);
    periodStart.setDate(periodStart.getDate() - 7);

    let raw: unknown;
    try {
      raw = await adapter.extract(
        `Propose one ${tier}-tier pattern from this user's recent logged decisions, habits, checklists, and metrics, citing specific entry ids and verbatim quotes. If nothing genuine stands out, respond with an empty citations array.`,
        INSIGHT_JSON_SCHEMA,
      );
    } catch {
      return false;
    }

    const parsed = raw as { content?: string; citations?: Citation[] };
    if (!parsed?.content || !parsed.citations?.length) return false;

    const verified = await this.citations.verifyCitations(userId, parsed.citations);
    if (!clearsCitationBar(verified.length)) return false;

    // Never let a failed INSERT read as a delivered insight -- this project
    // has been bitten repeatedly by swallowed Supabase errors reading as
    // success (see CLAUDE.md's bug log). Capture and throw on error.
    const { error } = await this.supabase.client.from('ai_insights').insert({
      user_id: userId,
      insight_type: 'weekly_pattern',
      tier,
      period_start: periodStart.toISOString().slice(0, 10),
      period_end: now.toISOString().slice(0, 10),
      content: parsed.content,
      receipts: verified,
      model_used: adapter.constructor.name,
      delivered_at: now.toISOString(),
    });
    if (error) throw new Error(`Failed to persist ai_insights row: ${error.message}`);
    return true;
  }
}
