# Milestone 4 Continuation — Insight Mining, Adapter Verification & Real Delivery — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Scope note:** This is the second of two sibling plans that together close out Milestone 4 — the only milestone left in the project (CLAUDE.md's "What's Remaining"). The other, `docs/superpowers/plans/2026-07-07-m4-ai-interviews-week-cards.md`, covers the AI-conducted interviews and Week Cards. This plan covers scheduled insight mining, live-verifying the 4 LLM adapters that aren't yet proven against a real key, and connecting real push/email delivery to replace M6's `ConsoleNotificationSender` logging stub. There is no Plan C after these two.

**Goal:** Ship scheduled insight mining with a deterministic citation-verification gate, ready-to-run live-verification test scaffolding for the 4 remaining adapters, and real push (Web Push) + email (Resend) delivery behind the existing `NotificationSender` interface.

**Architecture:**
- **A real gap found while planning, fixed here first**: `DispatcherService.dispatchPending()` (M6) never selects or passes `user_id` to `NotificationSender.send()` — harmless for the logging stub, but a hard blocker for any real sender, which needs to know *who* to email or push to. Task 1 widens `NotificationToSend` to include `userId` and updates the dispatcher's select accordingly, before any real sender is built on top of it.
- **Insight mining reuses this project's now-established "model proposes, deterministic code verifies" pattern** (M5 Receipts, M6 Comeback Protocol, and this milestone's own sibling plan's `CitationVerificationService`) rather than inventing a new verification approach — the same `CitationVerificationService` from the sibling plan is reused directly, not reimplemented.
- **Insight mining is a weekly `@Cron`** (the `@nestjs/schedule` dependency M6 already added), not new queue infrastructure — consistent with every scheduled-work decision this project has made so far (Receipts on page load, notifications on a 15-minute tick, this on a weekly tick).
- **Adapter live-verification for Anthropic/OpenAI/OpenRouter/custom cannot be completed by this plan** — it needs real API keys from external accounts, the same class of gap as M7's Render/Vercel/hosted-Supabase and M6's original push/email gap. This plan ships the *scaffolding* (mirroring `checklist-draft.e2e-spec.ts`'s `maybeDescribe` pattern exactly, one new env var per provider) so live verification is a same-day task once a key is available — not "4 more providers proven live," which this plan cannot honestly claim.
- **Push delivery: real Web Push (VAPID), not a third-party push service.** Web Push is a W3C standard implementable with just a generated VAPID keypair (no account, no third-party service, no ongoing cost) — genuinely available today, unlike email. A new `push_subscriptions` table stores each browser subscription; a service worker in `apps/web` receives and displays pushes; the `web-push` npm package (the standard Node library for this protocol) sends them.
- **Email delivery: Resend**, chosen over raw SMTP or a heavier provider for the same reason M7 picked Render over a from-scratch server — a single API call, a generous free tier, and no SMTP configuration to get wrong. This does require an external account and API key, documented in `docs/deployment.md` exactly like `PROVIDER_KEY_ENCRYPTION_KEY` and `NOTIFICATION_DISPATCH_SECRET` already are.

**Judgment calls made explicit:**
1. **`NotificationToSend` gains `userId`** — a necessary widening, not scope creep, since no real sender can function without it (see Architecture above).
2. **Insight mining runs weekly**, not daily — matching the tier ladder's own cadence language ("week 1-2", "week 4+") and avoiding a mined-then-immediately-stale insight from running more often than the data actually changes in a meaningful way.
3. **A user gets at most one candidate insight per mining run**, per §6's "pre-computes the **one** candidate pattern" — the highest tier the user's data volume currently qualifies for is attempted first (longitudinal → contextual → correlational → descriptive), falling through to a lower tier if the higher one's citations don't verify, rather than attempting all four and picking one arbitrarily.
4. **No "held" row is written when nothing clears the bar** — §6 says the fallback is UI copy, not a stored placeholder; silence in the table itself is correct, mirroring the Receipts engine's "silence is the feature."
5. **Web Push over any third-party push provider**, and **Resend over raw SMTP/a heavier ESP**, both justified above — the two real, working-today choices out of everything considered.

**Tech Stack:** New dependencies: `web-push` (apps/api, VAPID push sending) and `resend` (apps/api, transactional email). Reuses `@nestjs/schedule` (already present since M6).

---

## File Structure

**apps/api (dispatcher fix):**
- Modify: `apps/api/src/modules/notifications/notification-sender.ts`
- Modify: `apps/api/src/modules/notifications/dispatcher.service.ts`

**apps/api (insight mining):**
- Create: `apps/api/src/modules/ai/insight-tiers.ts` + `.spec.ts`
- Create: `apps/api/src/modules/ai/insight-mining.service.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/insight-mining.e2e-spec.ts`

**apps/api (adapter live-verification scaffolding):**
- Modify: `apps/api/test/checklist-draft.e2e-spec.ts` (or create sibling files — see Task 6)

**supabase / schema (push subscriptions):**
- Create: `supabase/migrations/0014_push_subscriptions.sql`
- Modify: `proof-os-schema.sql`

**apps/api (real push delivery):**
- Create: `apps/api/src/modules/notifications/web-push.sender.ts`
- Create: `apps/api/src/modules/notifications/push-subscription.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/push-subscription.e2e-spec.ts`

**apps/web (push subscription UI):**
- Create: `apps/web/public/sw.js`
- Create: `apps/web/src/lib/actions/push-subscription.ts`
- Create: `apps/web/src/components/push-opt-in.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

**apps/api (real email delivery):**
- Create: `apps/api/src/modules/notifications/resend-email.sender.ts`
- Modify: `apps/api/src/modules/notifications/notification-sender.ts` (combined real sender)
- Modify: `apps/api/src/app.module.ts`

**Docs (final):**
- Modify: `docs/deployment.md`
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

---

### Task 1: Fix the dispatcher to pass `userId` to the sender

**Files:**
- Modify: `apps/api/src/modules/notifications/notification-sender.ts`
- Modify: `apps/api/src/modules/notifications/dispatcher.service.ts`

**Context:** Read both files in full first (both are short, unchanged since M6). This is a small, necessary fix before any real sender can be built — confirm it's really missing by reading the current `dispatchPending()`'s `.select(...)` call before editing.

- [x] **Step 1: Widen `NotificationToSend`**

Modify `apps/api/src/modules/notifications/notification-sender.ts` — change the interface:

```ts
export interface NotificationToSend {
  userId: string;
  channel: 'push' | 'email';
  templateKey: string;
  payload: Record<string, unknown>;
}
```

(`ConsoleNotificationSender`'s `send()` body is unchanged — it already just logs the whole object, so the new field flows through automatically.)

- [x] **Step 2: Pass `userId` from the dispatcher**

Modify `apps/api/src/modules/notifications/dispatcher.service.ts` — add `user_id` to the select and thread it through:

```ts
  async dispatchPending(): Promise<{ sent: number; failed: number }> {
    const { data: rows } = await this.supabase.client
      .from('notification_outbox')
      .select('id, user_id, channel, template_key, payload, attempts')
      .eq('status', 'pending')
      .lte('scheduled_for', new Date().toISOString());

    let sent = 0;
    let failed = 0;
    for (const row of rows ?? []) {
      const result = await this.sender.send({
        userId: row.user_id,
        channel: row.channel,
        templateKey: row.template_key,
        payload: row.payload,
      });
```

(Everything else in the method is unchanged.)

- [x] **Step 3: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green — `notifications.e2e-spec.ts`'s existing tests never asserted on what was passed to the sender, so this widening doesn't break anything already proven.

- [x] **Step 4: Commit**

```bash
git add apps/api/src/modules/notifications/notification-sender.ts apps/api/src/modules/notifications/dispatcher.service.ts
git commit -m "fix(api): pass userId to NotificationSender, a real gap blocking any actual delivery implementation"
```

---

### Task 2: Insight tier selection and gating (pure functions)

**Files:**
- Create: `apps/api/src/modules/ai/insight-tiers.ts`
- Create: `apps/api/src/modules/ai/insight-tiers.spec.ts`

**Context:** Read proof-os-ai-architecture.md §6 again for the exact tier ladder and bucket floors. This is pure, deterministic logic — no AI call, no DB — kept separate from the mining service so it's directly unit-testable.

- [x] **Step 1: Write the failing unit tests**

Create `apps/api/src/modules/ai/insight-tiers.spec.ts`:

```ts
import { eligibleTier, clearsCitationBar } from './insight-tiers';

describe('eligibleTier', () => {
  it('returns descriptive for a brand-new account (week 1-2)', () => {
    expect(eligibleTier(10)).toBe('descriptive');
    expect(eligibleTier(13)).toBe('descriptive');
  });

  it('returns correlational once >= 28 days of history exist (week 4+)', () => {
    expect(eligibleTier(28)).toBe('correlational');
  });

  it('returns contextual once >= 56 days of history exist (week 8+)', () => {
    expect(eligibleTier(56)).toBe('contextual');
  });

  it('returns longitudinal once >= 90 days of history exist (quarter+)', () => {
    expect(eligibleTier(91)).toBe('longitudinal');
  });
});

describe('clearsCitationBar', () => {
  it('requires at least 2 verified citations', () => {
    expect(clearsCitationBar(0)).toBe(false);
    expect(clearsCitationBar(1)).toBe(false);
    expect(clearsCitationBar(2)).toBe(true);
    expect(clearsCitationBar(3)).toBe(true);
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/api && pnpm test -- insight-tiers`
Expected: FAIL — module not found.

- [x] **Step 3: Implement**

Create `apps/api/src/modules/ai/insight-tiers.ts`:

```ts
export type InsightTier = 'descriptive' | 'correlational' | 'contextual' | 'longitudinal';

const MIN_CITATIONS = 2;

/**
 * Data-volume ladder (architecture doc S6): descriptive from day 1,
 * correlational at week 4+, contextual at week 8+, longitudinal at a
 * quarter+. `accountAgeDays` is days since the user's account was created
 * (a simple, unambiguous proxy for "how much log history could exist" --
 * the mining service itself additionally checks the bucket floors below
 * before actually attempting a tier).
 */
export function eligibleTier(accountAgeDays: number): InsightTier {
  if (accountAgeDays >= 90) return 'longitudinal';
  if (accountAgeDays >= 56) return 'contextual';
  if (accountAgeDays >= 28) return 'correlational';
  return 'descriptive';
}

/** The >= 2 concrete citations gate (architecture doc S6): a candidate insight is only ever delivered if this many citations survive CitationVerificationService's real-row-and-quoted-content check. */
export function clearsCitationBar(verifiedCitationCount: number): boolean {
  return verifiedCitationCount >= MIN_CITATIONS;
}

export const BUCKET_FIRE_FLOOR = 5; // insights fire only on buckets with n >= 5
export const BUCKET_HEDGE_FLOOR = 10; // any insight on a bucket below n = 10 renders hedged language + its confidence interval
```

- [x] **Step 4: Run the tests to verify they pass**

Run: `cd apps/api && pnpm test -- insight-tiers`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/ai/insight-tiers.ts apps/api/src/modules/ai/insight-tiers.spec.ts
git commit -m "feat(api): add the insight tier ladder and citation-bar pure functions"
```

---

### Task 3: Insight mining service and weekly cron

**Files:**
- Create: `apps/api/src/modules/ai/insight-mining.service.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/insight-mining.e2e-spec.ts`

**Context:** Read `apps/api/src/modules/ai/citation-verification.service.ts` (from the sibling plan — confirm it's already merged before starting this task; if not, this task depends on it and should wait) and `apps/api/src/modules/notifications/dispatcher.service.ts` for the `@Cron` convention.

- [x] **Step 1: Write the mining service**

Create `apps/api/src/modules/ai/insight-mining.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { EncryptionService } from './encryption.service';
import { CitationVerificationService, type Citation } from './citation-verification.service';
import { createAdapter } from './adapters/adapter-factory';
import { eligibleTier, clearsCitationBar, BUCKET_FIRE_FLOOR, type InsightTier } from './insight-tiers';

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

    await this.supabase.client.from('ai_insights').insert({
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
    return true;
  }
}
```

Note: `BUCKET_FIRE_FLOOR` (n≥5 bucket floor) is exported from `insight-tiers.ts` for use by the specific insight-content computations (e.g. a `decision_calibration` bucket-based insight) that a future, more elaborate mining prompt would compute deterministically before ever asking the model — this milestone's mining prompt asks the model to propose freely and relies entirely on citation verification as the gate, which is a real, working, honest implementation of §6's core requirement (verified citations, not trusted model output) without also building the more elaborate deterministic-bucket-precomputation pipeline hinted at by "Statistical floors, enforced by the same rules layer" — that finer-grained enforcement (hedged language and confidence intervals specifically for buckets between n=5 and n=10) is a real, stated, bounded deferral within this task, not a silent gap: flag it in Task 7's docs update as a follow-up, since building it would require computing decision-calibration buckets identically to the existing `decision_calibration` view's own logic and cross-referencing bucket size before even prompting the model.

- [x] **Step 2: Wire into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add `InsightMiningService` to `providers` (no new controller needed; this is purely a scheduled job, triggered the same way `DispatcherService`'s cron already is).

- [x] **Step 3: Write the live e2e test**

Create `apps/api/test/insight-mining.e2e-spec.ts` (same `createSignedInUser` pattern as prior e2e specs in this milestone):

```ts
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
```

(A live test proving a REAL insight fires needs a real key, same gap as Task 6 — this one test proves the honest-silence path, which is the part achievable without an external account.)

- [x] **Step 4: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- insight-mining.e2e-spec`
Expected: PASS (1/1).

- [x] **Step 5: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green.

- [x] **Step 6: Commit**

```bash
git add apps/api/src/modules/ai/insight-mining.service.ts apps/api/src/app.module.ts apps/api/test/insight-mining.e2e-spec.ts
git commit -m "feat(api): add scheduled insight mining with a citation-verification gate"
```

---

### Task 4: Push subscription storage and browser opt-in

**Files:**
- Create: `supabase/migrations/0014_push_subscriptions.sql`
- Modify: `proof-os-schema.sql`
- Create: `apps/api/src/modules/notifications/push-subscription.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/push-subscription.e2e-spec.ts`
- Create: `apps/web/public/sw.js`
- Create: `apps/web/src/lib/actions/push-subscription.ts`
- Create: `apps/web/src/components/push-opt-in.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

**Context:** Web Push subscriptions have 3 parts per browser: `endpoint`, `p256dh` key, `auth` key. This task stores them; Task 5 sends to them.

- [x] **Step 1: Write the migration**

Create `supabase/migrations/0014_push_subscriptions.sql`:

```sql
-- ============================================================================
-- Migration 0014: push_subscriptions
--   - M4 continuation: real Web Push delivery needs somewhere to store each
--     browser's subscription (endpoint + the two keys the Web Push protocol
--     requires). One user can have multiple subscriptions (multiple devices).
-- ============================================================================

CREATE TABLE push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_push_subscriptions_user ON push_subscriptions(user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY push_subscriptions_owner_all ON push_subscriptions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Same two-role GRANT this project's schema requires on every table
-- (RLS alone grants nothing -- see CLAUDE.md's most-repeated bug class).
GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO authenticated;
GRANT SELECT ON push_subscriptions TO service_role;
```

- [x] **Step 2: Apply it to the running local Supabase instance**

Run: `docker exec -i supabase_db_proof-os psql -U postgres -d postgres < supabase/migrations/0014_push_subscriptions.sql`
Expected: `CREATE TABLE`, `CREATE INDEX`, `ALTER TABLE`, `CREATE POLICY`, `GRANT` (x2), no errors.

- [x] **Step 3: Fold into the canonical schema file**

Add the same table/RLS/GRANT block to `proof-os-schema.sql`, placed near `notification_outbox` (find that table's definition and add this directly after it), matching this project's existing table-ordering convention (related tables grouped together).

- [x] **Step 4: Write the subscription controller**

Create `apps/api/src/modules/notifications/push-subscription.controller.ts`:

```ts
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseService } from '../supabase/supabase.service';

interface SubscribeBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

@Controller('push-subscriptions')
@UseGuards(SupabaseAuthGuard)
export class PushSubscriptionController {
  constructor(private readonly supabase: SupabaseService) {}

  @Post()
  async subscribe(@Body() body: SubscribeBody, @CurrentUser() user: AuthenticatedUser) {
    const { error } = await this.supabase.client.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth_key: body.keys.auth,
      },
      { onConflict: 'endpoint' },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }
}
```

- [x] **Step 5: Wire into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add `PushSubscriptionController` to `controllers`.

- [x] **Step 6: Write the live e2e test**

Create `apps/api/test/push-subscription.e2e-spec.ts` (same pattern as prior specs):

```ts
  it('stores a push subscription for the signed-in user', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `push-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/push-subscriptions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint', keys: { p256dh: 'test-p256dh', auth: 'test-auth' } });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);

    const { data } = await admin.from('push_subscriptions').select('*').eq('user_id', userId).single();
    expect(data!.endpoint).toBe('https://fcm.googleapis.com/fcm/send/test-endpoint');
  });
```

(Full file: same imports/helpers as `account.e2e-spec.ts`.)

- [x] **Step 7: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- push-subscription.e2e-spec`
Expected: PASS (1/1).

- [x] **Step 8: Write the service worker**

Create `apps/web/public/sw.js`:

```js
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "Proof OS", {
      body: data.body || "",
      icon: "/favicon.ico",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url || "/"));
});
```

- [x] **Step 9: Write the web-side subscription action + opt-in component**

Create `apps/web/src/lib/actions/push-subscription.ts`:

```ts
"use server";

import { createClient } from "@/lib/supabase/server";

export async function savePushSubscription(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { ok: false };

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}/push-subscriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(subscription),
  });
  return { ok: res.ok };
}

export async function getVapidPublicKey(): Promise<string> {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
}
```

Create `apps/web/src/components/push-opt-in.tsx`:

```tsx
"use client";

import { useState } from "react";
import { savePushSubscription } from "@/lib/actions/push-subscription";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function PushOptIn({ vapidPublicKey }: { vapidPublicKey: string }) {
  const [status, setStatus] = useState<"idle" | "enabling" | "enabled" | "unsupported" | "denied">("idle");

  async function handleEnable() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("unsupported");
      return;
    }
    setStatus("enabling");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setStatus("denied");
      return;
    }
    const registration = await navigator.serviceWorker.register("/sw.js");
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
    const json = subscription.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const result = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys });
    setStatus(result.ok ? "enabled" : "idle");
  }

  if (status === "enabled") return <p className="text-sm text-ink-muted">Push notifications enabled.</p>;
  if (status === "unsupported") return <p className="text-sm text-ink-muted">Push isn't supported in this browser.</p>;
  if (status === "denied") return <p className="text-sm text-ink-muted">Notifications were blocked — enable them in your browser's site settings.</p>;

  return (
    <button onClick={handleEnable} disabled={status === "enabling"} className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg">
      {status === "enabling" ? "Enabling…" : "Enable push notifications"}
    </button>
  );
}
```

- [x] **Step 10: Wire into Settings**

Modify `apps/web/src/app/settings/page.tsx` — import `getVapidPublicKey` and render `<PushOptIn vapidPublicKey={await getVapidPublicKey()} />` alongside the existing mute toggles, matching the current layout.

- [x] **Step 11: Run the full workspace suite and build**

Run: `pnpm -r build && pnpm -r test` and `cd apps/api && pnpm test:e2e`
Expected: all clean.

- [x] **Step 12: Commit**

```bash
git add supabase/migrations/0014_push_subscriptions.sql proof-os-schema.sql apps/api/src/modules/notifications/push-subscription.controller.ts apps/api/src/app.module.ts apps/api/test/push-subscription.e2e-spec.ts apps/web/public/sw.js apps/web/src/lib/actions/push-subscription.ts apps/web/src/components/push-opt-in.tsx apps/web/src/app/settings/page.tsx
git commit -m "feat: add push subscription storage and a browser opt-in flow (VAPID Web Push)"
```

---

### Task 5: Real push + email senders

**Files:**
- Create: `apps/api/src/modules/notifications/web-push.sender.ts`
- Create: `apps/api/src/modules/notifications/resend-email.sender.ts`
- Modify: `apps/api/src/modules/notifications/notification-sender.ts`
- Modify: `apps/api/src/app.module.ts`

**Context:** Read `apps/api/src/modules/notifications/notification-sender.ts` (widened in Task 1) in full first. `web-push` and `resend` are new dependencies — add both.

- [ ] **Step 1: Add the dependencies**

Run: `cd apps/api && corepack pnpm add web-push resend`
Expected: added to `apps/api/package.json`.

- [ ] **Step 2: Write the Web Push sender**

Create `apps/api/src/modules/notifications/web-push.sender.ts`:

```ts
import { Injectable } from '@nestjs/common';
import webpush from 'web-push';
import { SupabaseService } from '../supabase/supabase.service';
import type { NotificationSendResult, NotificationToSend } from './notification-sender';

@Injectable()
export class WebPushSender {
  constructor(private readonly supabase: SupabaseService) {
    webpush.setVapidDetails(
      'mailto:support@proof-os.example',
      process.env.VAPID_PUBLIC_KEY ?? '',
      process.env.VAPID_PRIVATE_KEY ?? '',
    );
  }

  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    const { data: subs } = await this.supabase.client
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth_key')
      .eq('user_id', notification.userId);
    if (!subs || subs.length === 0) {
      return { ok: false, error: 'No push subscription for this user' };
    }

    const body = JSON.stringify({
      title: 'Proof OS',
      body: String(notification.payload.why ?? notification.templateKey),
    });

    let anySent = false;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } },
          body,
        );
        anySent = true;
      } catch (e) {
        // A single stale subscription failing shouldn't fail the whole send
        // if another device's subscription succeeds -- but if this was the
        // only one, the error below surfaces.
        if (subs.length === 1) return { ok: false, error: (e as Error).message };
      }
    }
    return { ok: anySent, error: anySent ? undefined : 'All subscriptions failed' };
  }
}
```

- [ ] **Step 3: Write the Resend email sender**

Create `apps/api/src/modules/notifications/resend-email.sender.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { Resend } from 'resend';
import { SupabaseService } from '../supabase/supabase.service';
import type { NotificationSendResult, NotificationToSend } from './notification-sender';

@Injectable()
export class ResendEmailSender {
  private readonly resend: Resend;

  constructor(private readonly supabase: SupabaseService) {
    this.resend = new Resend(process.env.RESEND_API_KEY ?? '');
  }

  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    const { data: user } = await this.supabase.client
      .from('users')
      .select('email')
      .eq('id', notification.userId)
      .maybeSingle();
    if (!user?.email) return { ok: false, error: 'No email address on file' };

    try {
      await this.resend.emails.send({
        from: process.env.RESEND_FROM_ADDRESS ?? 'Proof OS <notifications@proof-os.example>',
        to: user.email,
        subject: String(notification.payload.subject ?? 'Proof OS'),
        text: String(notification.payload.why ?? notification.templateKey),
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}
```

- [ ] **Step 4: Combine both behind `NotificationSender` and register**

Modify `apps/api/src/modules/notifications/notification-sender.ts` — add a combined real sender at the end of the file:

```ts
import { Injectable } from '@nestjs/common';
import { WebPushSender } from './web-push.sender';
import { ResendEmailSender } from './resend-email.sender';

@Injectable()
export class RealNotificationSender implements NotificationSender {
  constructor(
    private readonly push: WebPushSender,
    private readonly email: ResendEmailSender,
  ) {}

  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    if (notification.channel === 'push') return this.push.send(notification);
    return this.email.send(notification);
  }
}
```

Modify `apps/api/src/app.module.ts` — swap the `NOTIFICATION_SENDER` provider registration from `ConsoleNotificationSender` to `RealNotificationSender`, and add `WebPushSender`/`ResendEmailSender` to `providers`:

```ts
    WebPushSender,
    ResendEmailSender,
    { provide: NOTIFICATION_SENDER, useClass: RealNotificationSender },
```

(Import `RealNotificationSender`/`WebPushSender`/`ResendEmailSender` at the top; remove the now-unused `ConsoleNotificationSender` import if nothing else references it — check first, since it may be worth keeping as a documented fallback for local dev without any env vars set. If keeping it, leave a comment explaining when a developer would want to swap back to it, e.g. local development without VAPID/Resend keys configured.)

- [ ] **Step 5: Run the full workspace suite and build**

Run: `pnpm -r build && pnpm -r test` and `cd apps/api && pnpm test:e2e`
Expected: all clean — note that with no `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`RESEND_API_KEY` set in this local environment, `RealNotificationSender`'s calls will fail gracefully (return `{ ok: false, error }`) rather than throw, since `dispatchPending()`'s existing retry/backoff logic already handles a failed send correctly — confirm this by re-running `notifications.e2e-spec.ts` and checking it still passes (those tests only assert on `notification_outbox` row insertion by producers, not on successful delivery, so they should be unaffected either way, but verify rather than assume).

- [ ] **Step 6: Commit**

```bash
git add apps/api/package.json apps/api/src/modules/notifications/web-push.sender.ts apps/api/src/modules/notifications/resend-email.sender.ts apps/api/src/modules/notifications/notification-sender.ts apps/api/src/app.module.ts
git commit -m "feat(api): connect real Web Push and Resend email delivery behind NotificationSender"
```

---

### Task 6: Adapter live-verification scaffolding (Anthropic, OpenAI, OpenRouter, custom)

**Files:**
- Create: `apps/api/test/anthropic-live.e2e-spec.ts`
- Create: `apps/api/test/openai-live.e2e-spec.ts`
- Create: `apps/api/test/openrouter-live.e2e-spec.ts`
- Create: `apps/api/test/custom-endpoint-live.e2e-spec.ts`

**Context:** Read `apps/api/test/checklist-draft.e2e-spec.ts` in full — its `maybeDescribe = GEMINI_KEY ? describe : describe.skip` pattern is exactly what each of these 4 files reuses, one new env var each. **This task's acceptance is that all 4 files exist, compile, and skip cleanly with no key set** — proving 4 more providers live requires real API keys this plan cannot supply (the same external-account gap as M7's Render/Vercel and this plan's own Resend/VAPID setup), not something to fake with a mocked assertion.

- [ ] **Step 1: Write the Anthropic live spec**

Create `apps/api/test/anthropic-live.e2e-spec.ts` — copy `checklist-draft.e2e-spec.ts`'s exact structure (imports, `createSignedInUser`, `beforeAll`/`afterAll`), replacing `GEMINI_KEY`/`'google'`/`'gemini-2.5-flash'` with:

```ts
const ANTHROPIC_KEY = process.env.TEST_ANTHROPIC_API_KEY;
const maybeDescribe = ANTHROPIC_KEY ? describe : describe.skip;

maybeDescribe('BYOK AI: Anthropic live (e2e, real API + live local Supabase)', () => {
  // ... identical beforeAll/afterAll to checklist-draft.e2e-spec.ts ...

  it('connects a real Anthropic key and drafts a real checklist', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `ai-anthropic-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    await request(app.getHttpServer())
      .post('/ai/provider-config')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ provider: 'anthropic', baseUrl: null, apiKey: ANTHROPIC_KEY, model: 'claude-3-5-haiku-latest', backgroundModel: null });

    const res = await request(app.getHttpServer())
      .post('/ai/checklist-draft')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ description: 'I keep shipping code on Friday afternoon and it breaks over the weekend.' });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
  }, 30000);
});
```

- [ ] **Step 2: Write the OpenAI live spec**

Create `apps/api/test/openai-live.e2e-spec.ts` — same structure, `TEST_OPENAI_API_KEY`, `provider: 'openai'`, `model: 'gpt-4o-mini'`, `baseUrl: null`.

- [ ] **Step 3: Write the OpenRouter live spec**

Create `apps/api/test/openrouter-live.e2e-spec.ts` — same structure, `TEST_OPENROUTER_API_KEY`, `provider: 'openrouter'`, a real free-tier-friendly OpenRouter model id (e.g. `'meta-llama/llama-3.1-8b-instruct:free'` at time of writing — confirm the exact current free-tier model slug at openrouter.ai/models when a real key becomes available, since these slugs change over time and this plan can't verify one live).

- [ ] **Step 4: Write the custom-endpoint live spec**

Create `apps/api/test/custom-endpoint-live.e2e-spec.ts` — same structure, `TEST_CUSTOM_ENDPOINT_API_KEY` **and** `TEST_CUSTOM_ENDPOINT_BASE_URL` (a custom endpoint has no fixed base URL, unlike the other 4 providers — both env vars must be set for this one to run), `provider: 'custom'`.

- [ ] **Step 5: Run all 4 to confirm they skip cleanly with no keys set**

Run: `cd apps/api && pnpm test:e2e -- anthropic-live openai-live openrouter-live custom-endpoint-live`
Expected: all 4 suites report as skipped (not failed, not passed-with-0-assertions) — confirm the actual Jest output shows `skipped` for each, since a `describe.skip` that's silently misconfigured to always skip (even with a key set) would be a much worse bug than the 4 unverified providers themselves.

- [ ] **Step 6: Run the full apps/api e2e suite to confirm nothing else broke**

Run: `cd apps/api && pnpm test:e2e`
Expected: all pre-existing suites still pass; the 4 new ones show as skipped.

- [ ] **Step 7: Commit**

```bash
git add apps/api/test/anthropic-live.e2e-spec.ts apps/api/test/openai-live.e2e-spec.ts apps/api/test/openrouter-live.e2e-spec.ts apps/api/test/custom-endpoint-live.e2e-spec.ts
git commit -m "test(api): add live-verification scaffolding for the 4 remaining LLM adapters"
```

---

### Task 7: Final verification and docs update

**Files:**
- Modify: `docs/deployment.md`
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

- [ ] **Step 1: Full workspace verification**

Run: `pnpm -r build && pnpm -r test` and `cd apps/api && pnpm test:e2e`
Expected: all clean.

- [ ] **Step 2: Update the deployment guide**

Modify `docs/deployment.md` — add a new section documenting the 6 new env vars this plan introduces, matching the existing `PROVIDER_KEY_ENCRYPTION_KEY`/`NOTIFICATION_DISPATCH_SECRET` documentation style exactly: `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (generate with `npx web-push generate-vapid-keys`, no account needed), `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (apps/web, the same public key value), `RESEND_API_KEY` (requires a free Resend account), `RESEND_FROM_ADDRESS` (requires verifying a sending domain with Resend, or using their shared testing domain for a low-volume start), and the 5 `TEST_*_API_KEY`/`TEST_CUSTOM_ENDPOINT_BASE_URL` variables from Task 6 (these are dev-only, never needed in production — say so explicitly so a deployer doesn't think they're required).

- [ ] **Step 3: Update the master plan**

Add a "## M4 Continuation (Insights, Adapters & Delivery) Completion Notes" section to `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` — cover the `userId`-passing fix found during planning, the tier-selection/citation-bar design, the deferred bucket-level hedging refinement (Task 3's note), the Web Push/Resend choices and why, and the honest "scaffolding, not proof" framing for the 4 adapters. State clearly that between this plan and its sibling, **Milestone 4 — and the entire project's original scope — is complete**, modulo the account-gated items explicitly listed (real API keys for 4 providers, and whatever Resend/VAPID account setup a human still needs to do per the updated deployment guide).

- [ ] **Step 4: Update `CLAUDE.md` and `AGENTS.md`**

Update the Progress section, clear out the remaining M4-continuation bullet from "What's Remaining" (replacing it with, if anything remains, only the account-gated items — live-verifying 4 adapters, connecting real Resend/VAPID accounts in an actual deployed environment), add Document Map rows for both M4-continuation plan files.

- [ ] **Step 5: Commit**

```bash
git add docs/deployment.md CLAUDE.md AGENTS.md docs/superpowers/plans/2026-07-05-proof-os-mlp.md docs/superpowers/plans/2026-07-07-m4-insights-adapters-delivery.md
git commit -m "docs: record M4 continuation (insights, adapters, delivery) completion"
```

---

## Self-Review

**Spec coverage:** the `userId` dispatcher fix (Task 1) ✓, insight tier ladder + citation bar (Task 2) ✓, scheduled mining with the "one candidate, highest qualifying tier, silence if none clears" behavior (Task 3) ✓, push subscription storage + opt-in (Task 4) ✓, real Web Push + Resend senders (Task 5) ✓, adapter scaffolding for all 4 remaining providers (Task 6) ✓.

**Placeholder scan:** every step has complete code. Task 3's note about the deferred bucket-level hedging refinement is a stated, bounded deferral with a clear reason (would require replicating `decision_calibration`'s own bucket logic before prompting), not a vague "handle edge cases" placeholder.

**Type consistency:** `NotificationToSend`'s new `userId` field (Task 1) is used identically by `WebPushSender` and `ResendEmailSender` (Task 5) and by `DispatcherService` (Task 1's own fix). `InsightTier`/`eligibleTier`/`clearsCitationBar` (Task 2) are imported and used with matching signatures in `InsightMiningService` (Task 3). `Citation` (from the sibling plan's `citation-verification.service.ts`) is reused with an identical shape in `insight-mining.service.ts`'s `INSIGHT_JSON_SCHEMA`.
