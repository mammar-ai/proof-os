# Milestone 6 — Notifications & Trust — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Baseline (confirmed before writing this plan):** 27 `packages/shared` + 47 `apps/web` + 47 `apps/api` unit + 35 `apps/api` e2e tests passing; `pnpm -r build` clean.

**Goal:** Ship the notification system's trust mechanics for real — the artifact-only whitelist, the 1-push/day budget with digest collapse, quiet hours, per-trigger mute, and the "why this?" transparency requirement — plus Verdict Drops (the milestone's centerpiece appointment mechanic), the Comeback Protocol, the Monthly Proof Report, and one-click export/delete. `notification_outbox` (schema-complete since M0, unused by any app code until now) is the target; this plan builds against it, not a new schema.

**Architecture:**
- **No new queue infrastructure.** `apps/api` is a single long-running NestJS process (confirmed by M7's Render deployment choice); `@nestjs/schedule`'s in-process `@Cron` is the dispatcher, not Redis/BullMQ — consistent with this project's standing bias against building infrastructure ahead of real need (Receipts took the same stance in M5).
- **Producers and dispatch collapse into one periodic reconciliation tick**, not a scheduler that computes future timestamps. Every ~15 minutes, for each `notifications_enabled` user: if the current instant (in that user's timezone) is *not* in quiet hours and no outbox row already exists for "today," run one priority-ordered producer chain (Verdict Drop → Comeback Protocol → checklist-in-progress → ring-expiring) and insert **at most one** row with `scheduled_for = now()`; then immediately dispatch any `pending` row. This sidesteps a whole class of quiet-hours-across-midnight timestamp arithmetic entirely — a producer that finds itself inside quiet hours just does nothing this tick and is re-evaluated next tick, once quiet hours have passed.
- **`NotificationSender` is a pluggable interface** (`send(channel, templateKey, payload)`), with a default stub implementation that logs and reports success — there is no push-notification infrastructure (no service worker, no VAPID keys, no subscription storage in `apps/web`) and no email-provider account connected in this environment, the same class of external-account gap M7 hit for Render/Vercel/hosted Supabase. Every producer, the budget/whitelist/quiet-hours/mute rules, the dispatcher's retry/audit bookkeeping, and the manual dispatch endpoint are all real and live-tested; only the final "make an HTTP call to a real push/email provider" step is stubbed, exactly matching M7's "config built, account not connected" pattern rather than dropping the feature.
- **A manually-triggerable `POST /notifications/dispatch` endpoint exists alongside the in-process `@Cron`**, guarded by a shared secret (not a user JWT — this isn't a per-user action). This matters operationally: Render's free tier (M7's chosen host) spins the process down after ~15 minutes idle, and a sleeping process's in-process cron does not fire. An external free uptime-pinger hitting this endpoint is the real-world way this stays reliable on a free tier; the in-process `@Cron` alone is not sufficient once deployed, and this plan documents that explicitly rather than silently relying on it.

**Judgment calls made explicit (this project's established pattern — resolve ambiguity with a stated interpretation, not a silent guess):**
1. **Verdict Drops replace daily verdict-due pushes entirely** — section 7.5's "due decisions batch to a user-chosen ritual slot... maximum 2 drops per week" is ambiguous about what triggers a *second* weekly drop. Rather than guess a trigger condition that risks violating the "1 push/day, hard" budget in spirit, this plan implements exactly **one** evaluation point per week (the user's `verdict_drop_dow`/`verdict_drop_time`): all currently-due decisions collapse into it (T1 template if exactly one, T2 digest if two or more). A second mid-week catch-up drop for large backlogs is explicitly deferred, not guessed at.
2. **T3/T4 (weekly review ready) cannot be built for real** — `weekly_reviews` rows are never created by any existing code path; the AI-conducted weekly review UX is an M4-continuation item that doesn't exist yet. Deferred under that same, already-documented M4 deferral, not new scope lost here.
3. **Per-trigger mute storage doesn't exist yet** — `proof-os-schema.sql`'s own comment above `notification_outbox` anticipates "per-trigger mutes" as "application state layered on top of the template whitelist," but no column or table actually holds it. This plan adds `user_settings.muted_templates TEXT[]` (mirroring the existing `rest_days SMALLINT[]` convention) rather than inventing a new table for a simple per-user set of muted keys.
4. **Comeback Protocol's "day 7"** is measured from `user_streaks.last_qualifying_date` (the existing, already-correct source of "last real act" — not last app open, consistent with Product Law 1) — `today - last_qualifying_date >= 7` calendar days in the user's timezone.
5. **T7/T8's artifact reference**: `user_streaks` is one of the six schema-allowed `artifact_type` values specifically for cases like this — a comeback message isn't always anchored to one specific due decision, so it references the user's own `user_streaks` row (`artifact_type = 'user_streak'`, `artifact_id = user_streaks.user_id`).
6. **Real push/email delivery is out of scope for this plan** (see Architecture above) — building the account/provider integration itself (web push subscriptions + a service worker, or an email-provider API key) is a separate, external-account-gated decision, not a code gap.

**Tech Stack:** `@nestjs/schedule` (new dependency) for the in-process cron tick. No other new dependencies.

---

## File Structure

**supabase / schema:**
- Create: `supabase/migrations/0012_notification_mutes.sql`
- Modify: `proof-os-schema.sql`

**apps/api (new `notifications` module):**
- Create: `apps/api/src/modules/notifications/notification-sender.ts`
- Create: `apps/api/src/modules/notifications/notification-rules.ts` + `.spec.ts`
- Create: `apps/api/src/modules/notifications/notifications.service.ts`
- Create: `apps/api/src/modules/notifications/dispatcher.service.ts`
- Create: `apps/api/src/modules/notifications/notifications.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/src/main.ts` (nothing to change here structurally, but confirm `configureApp`/CORS still applies — read first)
- Create: `apps/api/test/notifications.e2e-spec.ts`

**apps/api (data export/delete):**
- Create: `apps/api/src/modules/account/account.service.ts` + `account.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/account.e2e-spec.ts`

**apps/web (settings — mute + constitution + data):**
- Modify: `apps/web/src/lib/actions/settings.ts`
- Modify: `apps/web/src/components/settings-form.tsx`
- Create: `apps/web/src/app/settings/constitution/page.tsx`
- Create: `apps/web/src/lib/actions/account.ts`
- Create: `apps/web/src/components/account-data-settings.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

**Docs (final):**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

---

### Task 1: Schema — `user_settings.muted_templates`

**Files:**
- Create: `supabase/migrations/0012_notification_mutes.sql`
- Modify: `proof-os-schema.sql`

- [x] **Step 1: Write the migration**

Create `supabase/migrations/0012_notification_mutes.sql`:

```sql
-- ============================================================================
-- Migration 0012: user_settings.muted_templates
--   - M6 (Notifications & Trust): notification_outbox's own schema comment
--     anticipates "per-trigger mutes" as application state layered on top of
--     the template whitelist, but no column ever materialized it. Mirrors
--     the existing rest_days SMALLINT[] convention: a simple per-user array
--     of muted template_keys (e.g. 'verdict_drop', 'checklist_run_in_progress'),
--     checked before any producer inserts an outbox row for that key.
-- ============================================================================

ALTER TABLE user_settings
  ADD COLUMN muted_templates TEXT[] NOT NULL DEFAULT '{}';
```

- [x] **Step 2: Apply it to the running local Supabase instance**

Run: `docker exec -i supabase_db_proof-os psql -U postgres -d postgres < supabase/migrations/0012_notification_mutes.sql`
Expected: `ALTER TABLE`, no errors. (No new GRANT needed — this is a column on an already-fully-granted table, per this project's established "GRANTs are table-level" understanding.)

- [x] **Step 3: Fold into the canonical schema file**

In `proof-os-schema.sql`, find `notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,` in the `user_settings` table and add directly after the `ring_expiry_push_enabled` line:

```sql
  -- Per-user muted template keys (M6). Checked by every producer before
  -- inserting an outbox row for that key -- muting verdict-due pushes never
  -- touches review pushes, per the experience doc's per-trigger mute rule.
  muted_templates TEXT[] NOT NULL DEFAULT '{}',
```

- [x] **Step 4: Commit**

```bash
git add supabase/migrations/0012_notification_mutes.sql proof-os-schema.sql
git commit -m "feat(schema): add user_settings.muted_templates for per-trigger notification mutes"
```

---

### Task 2: Notification core infrastructure — sender interface, rules, dispatcher

**Files:**
- Create: `apps/api/src/modules/notifications/notification-sender.ts`
- Create: `apps/api/src/modules/notifications/notification-rules.ts`
- Create: `apps/api/src/modules/notifications/notification-rules.spec.ts`
- Create: `apps/api/src/modules/notifications/dispatcher.service.ts`
- Create: `apps/api/src/modules/notifications/notifications.controller.ts`
- Modify: `apps/api/src/app.module.ts`

**Context:** This task builds the shared plumbing every producer (Tasks 3-6) will call. No producer logic lives here — just: is-it-quiet-hours-right-now, is-it-the-verdict-drop-window, the pluggable sender, and the dispatch loop. Read `apps/api/src/modules/ring/date-window.ts` first (`dateKeyInTimezone`/`todayKeyInTimezone` already exist — reuse them, don't reimplement).

- [x] **Step 1: Add `@nestjs/schedule`**

Run: `cd apps/api && corepack pnpm add @nestjs/schedule`
Expected: added to `apps/api/package.json` dependencies.

- [x] **Step 2: Write the failing unit tests for the pure rule functions**

Create `apps/api/src/modules/notifications/notification-rules.spec.ts`:

```ts
import { isWithinQuietHours, isVerdictDropWindow } from './notification-rules';

describe('isWithinQuietHours', () => {
  it('detects a normal (non-wrapping) window', () => {
    expect(isWithinQuietHours('23:00', '22:00', '23:30')).toBe(true);
    expect(isWithinQuietHours('12:00', '22:00', '23:30')).toBe(false);
  });

  it('detects a midnight-wrapping window', () => {
    expect(isWithinQuietHours('23:30', '22:00', '08:00')).toBe(true);
    expect(isWithinQuietHours('03:00', '22:00', '08:00')).toBe(true);
    expect(isWithinQuietHours('12:00', '22:00', '08:00')).toBe(false);
  });
});

describe('isVerdictDropWindow', () => {
  it('fires on the matching weekday within the hour after the drop time', () => {
    expect(isVerdictDropWindow(4, '18:15', 4, '18:00')).toBe(true);
    expect(isVerdictDropWindow(4, '19:01', 4, '18:00')).toBe(false); // past the 1h window
    expect(isVerdictDropWindow(4, '17:59', 4, '18:00')).toBe(false); // before the slot
  });

  it('does not fire on a non-matching weekday', () => {
    expect(isVerdictDropWindow(3, '18:15', 4, '18:00')).toBe(false);
  });
});
```

- [x] **Step 3: Run it to verify it fails**

Run: `cd apps/api && pnpm test -- notification-rules`
Expected: FAIL — module not found.

- [x] **Step 4: Implement the pure rule functions**

Create `apps/api/src/modules/notifications/notification-rules.ts`:

```ts
/** HH:MM string comparison is safe -- both operands are always zero-padded 24h times. */
export function isWithinQuietHours(timeOfDay: string, quietStart: string, quietEnd: string): boolean {
  if (quietStart <= quietEnd) {
    return timeOfDay >= quietStart && timeOfDay < quietEnd;
  }
  // Wraps past midnight (e.g. 22:00 -> 08:00 next day).
  return timeOfDay >= quietStart || timeOfDay < quietEnd;
}

const DROP_WINDOW_MINUTES = 60;

function minutesSinceMidnight(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * True once per week, for a ~1-hour window starting at the user's chosen
 * Verdict Drop slot -- a periodic reconciliation tick (Task 2's dispatcher,
 * ~every 15 min) will catch this window at least once as long as it runs
 * more often than DROP_WINDOW_MINUTES.
 */
export function isVerdictDropWindow(
  nowIsoWeekday: number,
  nowTimeOfDay: string,
  dropIsoWeekday: number,
  dropTime: string,
): boolean {
  if (nowIsoWeekday !== dropIsoWeekday) return false;
  const nowMin = minutesSinceMidnight(nowTimeOfDay);
  const dropMin = minutesSinceMidnight(dropTime);
  return nowMin >= dropMin && nowMin < dropMin + DROP_WINDOW_MINUTES;
}
```

- [x] **Step 5: Run the tests to verify they pass**

Run: `cd apps/api && pnpm test -- notification-rules`
Expected: PASS.

- [x] **Step 6: Write the sender interface + stub implementation**

Create `apps/api/src/modules/notifications/notification-sender.ts`:

```ts
export interface NotificationSendResult {
  ok: boolean;
  error?: string;
}

export interface NotificationToSend {
  channel: 'push' | 'email';
  templateKey: string;
  payload: Record<string, unknown>;
}

export const NOTIFICATION_SENDER = Symbol('NOTIFICATION_SENDER');

export interface NotificationSender {
  send(notification: NotificationToSend): Promise<NotificationSendResult>;
}

/**
 * No push-notification infrastructure (no service worker, no VAPID keys, no
 * subscription storage in apps/web) and no email-provider account exist in
 * this environment -- the same class of external-account gap M7 hit for
 * Render/Vercel/hosted Supabase. This stub logs and reports success so every
 * other part of the pipeline (budget tracking, retries, the audit trail,
 * status transitions) is exercised for real; only the actual "call a real
 * provider" step is deferred. A real implementation plugs in by implementing
 * NotificationSender and being registered under NOTIFICATION_SENDER instead
 * of this class in notifications.module's providers.
 */
export class ConsoleNotificationSender implements NotificationSender {
  async send(notification: NotificationToSend): Promise<NotificationSendResult> {
    // eslint-disable-next-line no-console
    console.log(`[notification:${notification.channel}] ${notification.templateKey}`, notification.payload);
    return { ok: true };
  }
}
```

- [x] **Step 7: Write the dispatcher service**

Create `apps/api/src/modules/notifications/dispatcher.service.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { NOTIFICATION_SENDER, type NotificationSender } from './notification-sender';

const MAX_ATTEMPTS = 5;

@Injectable()
export class DispatcherService {
  constructor(
    private readonly supabase: SupabaseService,
    @Inject(NOTIFICATION_SENDER) private readonly sender: NotificationSender,
  ) {}

  /**
   * Render's free tier (this project's chosen host, per M7) spins the
   * process down after ~15 min idle; a sleeping process's in-process cron
   * does not fire. This decorator keeps things working locally and on an
   * always-on host, but production reliability on a free tier also needs an
   * external pinger hitting POST /notifications/dispatch (see
   * notifications.controller.ts) -- documented in docs/deployment.md.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    await this.dispatchPending();
  }

  /** Sends every currently-pending, due outbox row. Idempotent to call repeatedly. */
  async dispatchPending(): Promise<{ sent: number; failed: number }> {
    const { data: rows } = await this.supabase.client
      .from('notification_outbox')
      .select('id, channel, template_key, payload, attempts')
      .eq('status', 'pending')
      .lte('scheduled_for', new Date().toISOString());

    let sent = 0;
    let failed = 0;
    for (const row of rows ?? []) {
      const result = await this.sender.send({
        channel: row.channel,
        templateKey: row.template_key,
        payload: row.payload,
      });

      if (result.ok) {
        await this.supabase.client
          .from('notification_outbox')
          .update({ status: 'sent', sent_at: new Date().toISOString() })
          .eq('id', row.id);
        sent++;
      } else {
        const attempts = row.attempts + 1;
        await this.supabase.client
          .from('notification_outbox')
          .update({
            attempts,
            last_error: result.error ?? 'unknown error',
            status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
          })
          .eq('id', row.id);
        failed++;
      }
    }
    return { sent, failed };
  }
}
```

- [x] **Step 8: Write the manual dispatch controller**

Create `apps/api/src/modules/notifications/notifications.controller.ts`:

```ts
import { Controller, Post, Headers, UnauthorizedException } from '@nestjs/common';
import { DispatcherService } from './dispatcher.service';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly dispatcher: DispatcherService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Guarded by a shared secret, not a user JWT -- this isn't a per-user
   * action, it's meant to be pinged by an external scheduler (see
   * dispatcher.service.ts's comment on why the in-process @Cron alone isn't
   * enough on Render's free tier).
   */
  @Post('dispatch')
  async dispatch(@Headers('x-dispatch-secret') secret: string) {
    const expected = process.env.NOTIFICATION_DISPATCH_SECRET;
    if (!expected || secret !== expected) {
      throw new UnauthorizedException();
    }
    await this.notifications.runProducersForAllUsers();
    return this.dispatcher.dispatchPending();
  }
}
```

- [x] **Step 9: Wire the module into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add the import, `ScheduleModule.forRoot()` to `imports`, and register the new controller/providers (read the file first to match its existing structure exactly before editing; append rather than reordering existing entries):

```ts
import { ScheduleModule } from '@nestjs/schedule';
import { DispatcherService } from './modules/notifications/dispatcher.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import { NotificationsController } from './modules/notifications/notifications.controller';
import { NOTIFICATION_SENDER, ConsoleNotificationSender } from './modules/notifications/notification-sender';
```

Add `ScheduleModule.forRoot()` to the `imports` array (alongside the existing `ConfigModule.forRoot({ isGlobal: true })`), `NotificationsController` to `controllers`, and to `providers`:

```ts
    DispatcherService,
    NotificationsService,
    { provide: NOTIFICATION_SENDER, useClass: ConsoleNotificationSender },
```

(`NotificationsService` itself is written in Task 3, since its full body depends on the producers — for this task, create a minimal placeholder so the module compiles: `apps/api/src/modules/notifications/notifications.service.ts` with just `@Injectable() export class NotificationsService { async runProducersForAllUsers(): Promise<void> {} }` — Task 3 replaces this with the real implementation.)

- [x] **Step 10: Run the full apps/api suite and build**

Run: `cd apps/api && pnpm test && pnpm test:e2e && pnpm build`
Expected: all green, clean build (the new module compiles and boots even with `NotificationsService` still a placeholder).

- [x] **Step 11: Commit**

```bash
git add apps/api/package.json apps/api/src/modules/notifications apps/api/src/app.module.ts
git commit -m "feat(api): add notification dispatcher, sender interface, and quiet-hours/verdict-drop-window rules"
```

---

### Task 3: Verdict Drop producer (T1/T2) — live e2e proving budget/whitelist/quiet-hours/mute

**Files:**
- Modify: `apps/api/src/modules/notifications/notifications.service.ts`
- Create: `apps/api/test/notifications.e2e-spec.ts`

**Context:** This is the milestone's centerpiece and the task whose e2e tests actually prove the trust rules (budget, whitelist, quiet hours, mute) can't be violated — the acceptance criterion for the whole plan. Read `apps/web/src/lib/actions/decisions.ts`'s `getDocket()` shape first (already known: `docket` view gives `decision_entry_id, decision_summary, decision_date, review_due_date, stakes_tier, tripwire, days_overdue`) — `tripwire` is the exact "quoted verbatim" text T1/T2's examples show ("You wrote: '...'").

- [x] **Step 1: Replace the placeholder `NotificationsService` with the real Verdict Drop producer**

Create/replace `apps/api/src/modules/notifications/notifications.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { dateKeyInTimezone, todayKeyInTimezone } from '../ring/date-window';
import { isWithinQuietHours, isVerdictDropWindow } from './notification-rules';

const ALLOWED_TEMPLATE_KEYS = [
  'verdict_drop_single',
  'verdict_drop_digest',
  'checklist_run_in_progress',
  'ring_expiring',
  'comeback_day_7',
  'comeback_month_boundary',
  'monthly_proof_report',
] as const;
export type TemplateKey = (typeof ALLOWED_TEMPLATE_KEYS)[number];

interface UserRow {
  id: string;
  timezone: string;
}
interface SettingsRow {
  verdict_drop_dow: number;
  verdict_drop_time: string;
  quiet_hours_start: string;
  quiet_hours_end: string;
  muted_templates: string[];
}

@Injectable()
export class NotificationsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Runs the priority-ordered producer chain for every notifications-enabled user, once per tick. */
  async runProducersForAllUsers(): Promise<void> {
    const { data: users } = await this.supabase.client
      .from('users')
      .select('id, timezone, user_settings!inner(verdict_drop_dow, verdict_drop_time, quiet_hours_start, quiet_hours_end, muted_templates, notifications_enabled)')
      .eq('user_settings.notifications_enabled', true);

    for (const row of (users ?? []) as unknown as (UserRow & { user_settings: SettingsRow })[]) {
      await this.runForUser(row.id, row.timezone, row.user_settings);
    }
  }

  async runForUser(userId: string, timezone: string, settings: SettingsRow): Promise<void> {
    const now = new Date();
    const nowTimeOfDay = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);

    if (isWithinQuietHours(nowTimeOfDay, settings.quiet_hours_start, settings.quiet_hours_end)) return;
    if (await this.hasBudgetForToday(userId, timezone)) return; // already has a row for "today" -- budget spent

    const nowIsoWeekday = Number(
      new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now) &&
        [7, 1, 2, 3, 4, 5, 6][new Date(now.toLocaleString('en-US', { timeZone: timezone })).getDay()],
    );

    if (
      isVerdictDropWindow(nowIsoWeekday, nowTimeOfDay, settings.verdict_drop_dow, settings.verdict_drop_time) &&
      !settings.muted_templates.includes('verdict_drop_single') &&
      !settings.muted_templates.includes('verdict_drop_digest')
    ) {
      await this.produceVerdictDrop(userId, timezone);
    }
    // Comeback Protocol, checklist-in-progress, ring-expiring: Tasks 4-5.
  }

  /** True if an outbox row already exists whose scheduled_for falls on "today" in the user's timezone. */
  private async hasBudgetForToday(userId: string, timezone: string): Promise<boolean> {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 2); // 2 days back is enough slack for any timezone offset
    const { data } = await this.supabase.client
      .from('notification_outbox')
      .select('scheduled_for')
      .eq('user_id', userId)
      .neq('status', 'failed')
      .gte('scheduled_for', since.toISOString());

    const today = todayKeyInTimezone(timezone);
    return (data ?? []).some((r) => dateKeyInTimezone(new Date(r.scheduled_for), timezone) === today);
  }

  private async produceVerdictDrop(userId: string, timezone: string): Promise<void> {
    const { data: due } = await this.supabase.client
      .from('docket')
      .select('decision_entry_id, decision_summary, tripwire, review_due_date')
      .eq('user_id', userId)
      .lte('review_due_date', todayKeyInTimezone(timezone))
      .order('review_due_date', { ascending: true });

    if (!due || due.length === 0) return; // nothing due -- silence is correct, not a bug

    const oldest = due[0];
    if (due.length === 1) {
      await this.insert(userId, 'push', 'verdict_drop_single', {
        decisionSummary: oldest.decision_summary,
        tripwire: oldest.tripwire,
        why: 'A decision you sealed is due for grading, at your chosen Verdict Drop slot.',
      }, 'decision_entry', oldest.decision_entry_id);
    } else {
      await this.insert(userId, 'push', 'verdict_drop_digest', {
        count: due.length,
        decisionSummary: oldest.decision_summary,
        tripwire: oldest.tripwire,
        why: `${due.length} decisions you sealed are due for grading, at your chosen Verdict Drop slot.`,
      }, 'decision_entry', oldest.decision_entry_id);
    }
  }

  private async insert(
    userId: string,
    channel: 'push' | 'email',
    templateKey: TemplateKey,
    payload: Record<string, unknown>,
    artifactType: string,
    artifactId: string,
  ): Promise<void> {
    await this.supabase.client.from('notification_outbox').insert({
      user_id: userId,
      channel,
      template_key: templateKey,
      payload,
      artifact_type: artifactType,
      artifact_id: artifactId,
      scheduled_for: new Date().toISOString(),
    });
  }
}
```

- [x] **Step 2: Write the live e2e tests**

Create `apps/api/test/notifications.e2e-spec.ts`:

```ts
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';
import { NotificationsService } from '../src/modules/notifications/notifications.service';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createTestUser(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true });
  if (error) throw error;
  return data.user!.id;
}

/** Today's ISO weekday (1=Mon..7=Sun) and HH:MM, both in the given timezone -- for setting verdict_drop_dow/time to "right now" so the window matches unconditionally. */
function nowInTimezone(timezone: string): { isoWeekday: number; time: string } {
  const now = new Date();
  const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  return { isoWeekday: map[weekdayShort], time };
}

describe('Notifications (e2e, live local Supabase)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  let service: NotificationsService;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    service = moduleRef.get(NotificationsService);
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  }, 20000);

  afterAll(async () => {
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
    await app.close();
  });

  it('sends a Verdict Drop digest referencing a real, due decision (whitelist + artifact-only)', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);

    const { isoWeekday, time } = nowInTimezone(timezone);
    await admin.from('user_settings').update({ verdict_drop_dow: isoWeekday, verdict_drop_time: time }).eq('user_id', userId);

    for (let i = 0; i < 2; i++) {
      await admin.from('decision_entries').insert({
        user_id: userId,
        decision_date: '2026-01-01',
        decision_summary: `Decision ${i}`,
        chosen_option: 'A',
        expected_outcome: 'expected',
        confidence_pct: 70,
        review_due_date: '2026-01-15',
        tripwire: `Tripwire text ${i}`,
        sealed_at: new Date().toISOString(),
      });
    }

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('verdict_drop_digest');
    expect(rows![0].artifact_type).toBe('decision_entry');
    expect(rows![0].artifact_id).toBeTruthy();
    expect(rows![0].payload.tripwire).toContain('Tripwire text');
  });

  it('never inserts a second row the same day, even if run twice (1-push/day budget)', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    const { isoWeekday, time } = nowInTimezone(timezone);
    await admin.from('user_settings').update({ verdict_drop_dow: isoWeekday, verdict_drop_time: time }).eq('user_id', userId);
    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Solo decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      tripwire: 'the tripwire',
      sealed_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();
    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rows).toHaveLength(1);
  });

  it('stays silent during quiet hours, even with a real due decision', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    const { isoWeekday, time } = nowInTimezone(timezone);
    // Quiet hours set to a window that covers right now.
    await admin
      .from('user_settings')
      .update({ verdict_drop_dow: isoWeekday, verdict_drop_time: time, quiet_hours_start: '00:00', quiet_hours_end: '23:59' })
      .eq('user_id', userId);
    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Quiet-hours decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      tripwire: 'tripwire',
      sealed_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rows).toHaveLength(0);
  });

  it('respects a per-trigger mute on verdict_drop templates', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    const { isoWeekday, time } = nowInTimezone(timezone);
    await admin
      .from('user_settings')
      .update({
        verdict_drop_dow: isoWeekday,
        verdict_drop_time: time,
        muted_templates: ['verdict_drop_single', 'verdict_drop_digest'],
      })
      .eq('user_id', userId);
    await admin.from('decision_entries').insert({
      user_id: userId,
      decision_date: '2026-01-01',
      decision_summary: 'Muted decision',
      chosen_option: 'A',
      expected_outcome: 'expected',
      confidence_pct: 70,
      review_due_date: '2026-01-15',
      tripwire: 'tripwire',
      sealed_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rows).toHaveLength(0);
  });
});
```

- [x] **Step 3: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- notifications.e2e-spec`
Expected: PASS (4/4). If `nowIsoWeekday` computation in `notifications.service.ts` looks fragile, replace it with a straightforward `Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' })` lookup mirroring the test helper's `map` table, rather than the inline expression shown — verify by actually running the test, don't just trust the arithmetic (this project has twice already found plan-prescribed arithmetic that needed hand-correction; check this one for real).

Done: the inline expression shown in this task's own code block was replaced with a clean `ISO_WEEKDAY_BY_SHORT_NAME` lookup table (identical in shape to the test helper's `map`) before ever running the tests — it was visibly fragile on inspection (a `&&`-chained boolean feeding a `Number()` call, discarding the left operand's truthiness and re-deriving the weekday a second, different way via `.getDay()`).

**A real bug this task's live e2e run caught (the tests did their job):** the first two tests failed with 0 rows instead of 1 — not a logic bug in the producer, but this project's most-repeated bug class recurring a fourth time: **`docket` had no `service_role` GRANT**. 0008's own migration comment explicitly said "docket/decision_calibration/habit_completion_7d have no service_role reader yet" — true when written, false the moment this task's `produceVerdictDrop` became the first service-role reader of `docket`. Confirmed live: a service-role `SELECT` against `docket` returned Postgres error 42501 ("permission denied for view docket") before the fix. Fixed via `supabase/migrations/0013_grant_service_role_docket.sql` (`GRANT SELECT ON docket TO service_role;`), folded into `proof-os-schema.sql` next to the `rating_current` grant, and applied directly to the running local Postgres instance. **Any new service-role reader of `docket`, `decision_calibration`, `habit_completion_7d`, or `decision_calibration_by_domain` needs to check for this same gap before assuming the read will work.**

- [x] **Step 4: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green. Confirmed: 51/51 unit, 39/39 e2e (includes the 4 new notification tests); `pnpm -r build` also clean across all three workspace packages.

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/notifications/notifications.service.ts apps/api/test/notifications.e2e-spec.ts
git commit -m "feat(api): add the Verdict Drop producer, proving budget/whitelist/quiet-hours/mute live"
```

(Actual commit also included `supabase/migrations/0013_grant_service_role_docket.sql`, the matching `proof-os-schema.sql` edit, and this plan-checkbox update — all load-bearing for the same fix, not separable from it.)

---

### Task 4: Checklist-in-progress (T5) + ring-expiring opt-in (T6) producers

**Files:**
- Modify: `apps/api/src/modules/notifications/notifications.service.ts`
- Modify: `apps/api/test/notifications.e2e-spec.ts`

**Context:** Both slot into `runForUser`'s priority chain after the Verdict Drop check, each still gated by the same `hasBudgetForToday`/mute checks already proven in Task 3. T5: a checklist run started (has `started_at`) but not completed (`completed_at IS NULL`) today. T6 is opt-in (`ring_expiry_push_enabled`) and fires when the user's day is ending soon with the Ring not yet closed.

- [x] **Step 1: Extend `runForUser` with both producers**

Modify `apps/api/src/modules/notifications/notifications.service.ts` — replace the `runForUser` method's trailing comment with real calls, and add the two new private methods:

```ts
  async runForUser(userId: string, timezone: string, settings: SettingsRow): Promise<void> {
    const now = new Date();
    const nowTimeOfDay = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);

    if (isWithinQuietHours(nowTimeOfDay, settings.quiet_hours_start, settings.quiet_hours_end)) return;
    if (await this.hasBudgetForToday(userId, timezone)) return;

    const weekdayShort = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
    const weekdayMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
    const nowIsoWeekday = weekdayMap[weekdayShort];

    if (
      isVerdictDropWindow(nowIsoWeekday, nowTimeOfDay, settings.verdict_drop_dow, settings.verdict_drop_time) &&
      !settings.muted_templates.includes('verdict_drop_single') &&
      !settings.muted_templates.includes('verdict_drop_digest') &&
      (await this.produceVerdictDrop(userId, timezone))
    ) {
      return;
    }

    if (
      !settings.muted_templates.includes('checklist_run_in_progress') &&
      (await this.produceChecklistInProgress(userId, timezone))
    ) {
      return;
    }

    // ring_expiring is opt-in and read from user_settings.ring_expiry_push_enabled,
    // fetched by the caller and passed in -- see runProducersForAllUsers's select.
  }
```

(Note: `produceVerdictDrop` now needs to return `boolean` — whether it actually inserted a row — so the priority chain can fall through correctly. Update its signature and final lines to `return true;`/`return false;` at each exit point instead of bare `return;`, and update Task 3's own call site accordingly if this task is executed as a continuation rather than from scratch.)

Add the checklist-in-progress producer:

```ts
  private async produceChecklistInProgress(userId: string, timezone: string): Promise<boolean> {
    const today = todayKeyInTimezone(timezone);
    const { data: runs } = await this.supabase.client
      .from('checklist_runs')
      .select('id, checklist_id, started_at, checklists(name)')
      .eq('user_id', userId)
      .eq('run_date', today)
      .is('completed_at', null)
      .not('started_at', 'is', null)
      .order('started_at', { ascending: true })
      .limit(1);

    const run = (runs ?? [])[0] as { id: string; checklists: { name: string } | { name: string }[] } | undefined;
    if (!run) return false;

    const checklistName = Array.isArray(run.checklists) ? run.checklists[0]?.name : run.checklists?.name;
    await this.insert(
      userId,
      'push',
      'checklist_run_in_progress',
      { checklistName, why: 'A checklist run you started today is still open.' },
      'checklist_run',
      run.id,
    );
    return true;
  }
```

Add the ring-expiring producer, and update `runProducersForAllUsers`'s select + the call in `runForUser` to pass `ring_expiry_push_enabled` through:

```ts
  private async produceRingExpiring(userId: string, timezone: string): Promise<boolean> {
    const now = new Date();
    const localHour = Number(
      new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(now),
    );
    if (localHour < 21) return false; // only in the last ~3 hours of the local day

    const { data: streak } = await this.supabase.client
      .from('user_streaks')
      .select('last_qualifying_date')
      .eq('user_id', userId)
      .maybeSingle();
    const today = todayKeyInTimezone(timezone);
    if (streak?.last_qualifying_date === today) return false; // Ring already closed today

    await this.insert(
      userId,
      'push',
      'ring_expiring',
      { why: 'Your ring closes soon and no qualifying act has happened yet today.' },
      'user_streak',
      userId, // user_streaks' PK is user_id itself
    );
    return true;
  }
```

Wire it into `runForUser` (append after the checklist-in-progress check, before the closing brace) and thread `ring_expiry_push_enabled` through `SettingsRow`/`runProducersForAllUsers`'s select list:

```ts
    if (
      settings.ring_expiry_push_enabled &&
      !settings.muted_templates.includes('ring_expiring') &&
      (await this.produceRingExpiring(userId, timezone))
    ) {
      return;
    }
```

Add `ring_expiry_push_enabled: boolean;` to the `SettingsRow` interface and `, ring_expiry_push_enabled` to the `user_settings!inner(...)` select string in `runProducersForAllUsers`.

- [x] **Step 2: Add live e2e tests**

Modify `apps/api/test/notifications.e2e-spec.ts` — add:

```ts
  it('sends a checklist-in-progress notification for a started-but-not-completed run today', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-e-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);
    // Push the drop window far away so it doesn't pre-empt this check.
    await admin.from('user_settings').update({ verdict_drop_dow: ((nowInTimezone(timezone).isoWeekday % 7) + 1) }).eq('user_id', userId);

    const { data: checklist } = await admin
      .from('checklists')
      .insert({ user_id: userId, name: 'Morning Launch', checklist_type: 'read_do' })
      .select('id')
      .single();
    const today = new Date().toISOString().slice(0, 10);
    await admin.from('checklist_runs').insert({
      checklist_id: checklist!.id,
      user_id: userId,
      run_date: today,
      started_at: new Date().toISOString(),
    });

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('checklist_run_in_progress');
    expect(rows![0].artifact_type).toBe('checklist_run');
  });
```

- [x] **Step 3: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- notifications.e2e-spec`
Expected: PASS (5/5). Confirmed: 5/5 passing.

- [x] **Step 4: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green. Confirmed: 51/51 unit, 40/40 e2e.

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/notifications/notifications.service.ts apps/api/test/notifications.e2e-spec.ts
git commit -m "feat(api): add checklist-in-progress and opt-in ring-expiring notification producers"
```

---

### Task 5: Comeback Protocol producer (T7 push, T8 email-content)

**Files:**
- Modify: `apps/api/src/modules/notifications/notifications.service.ts`
- Modify: `apps/api/test/notifications.e2e-spec.ts`

**Context:** Read section 7.6 of the experience doc again: days 1-2 of absence are silent; day 7 gets exactly one push (T7); the next month boundary gets exactly one email (T8); then silence, permanently, for that absence period. This means T7/T8 need their own "have we already sent this for this absence episode" check distinct from the daily budget (an absent user, by definition, has no same-day competing producer anyway, so this doesn't interact with `hasBudgetForToday`).

- [x] **Step 1: Add the Comeback Protocol producer**

Done, with one deliberate deviation from this task's literal code: the outer
gate shown here (`if (!settings.muted_templates.includes('comeback_day_7'))`)
only checks ONE of the two templates `produceComebackProtocol` can send.
Left as literally written, muting `comeback_month_boundary` alone would do
nothing -- the outer gate would still let the call through (since
`comeback_day_7` isn't muted), and the function would still insert the
month-boundary email. That directly contradicts this same migration's own
schema comment ("muting verdict-due pushes never touches review pushes" --
i.e. each trigger's mute must be independent). Fixed by calling
`produceComebackProtocol` unconditionally from `runForUser` and instead
checking each template's own mute right before its own `insert(...)` call,
inside the producer (passed `settings.muted_templates` in as a parameter).

Modify `apps/api/src/modules/notifications/notifications.service.ts` — add to `runForUser` (this check runs independently of the daily-budget/quiet-hours gate above it, since an absent user's day-7/month-boundary message is the one exception that should still land even if, say, `ring_expiry_push_enabled` logic would otherwise be silent — but still respects quiet hours and mute):

```ts
    if (!settings.muted_templates.includes('comeback_day_7')) {
      await this.produceComebackProtocol(userId, timezone);
    }
```

(Call this from `runForUser` after the existing quiet-hours check but it can run alongside — i.e. not gated by `hasBudgetForToday`, since Comeback Protocol messages only ever fire for genuinely absent users who have no other same-day producer competing. Add the call right after the quiet-hours early return, before the `hasBudgetForToday` check.)

Add the producer itself:

```ts
  private async produceComebackProtocol(userId: string, timezone: string): Promise<void> {
    const { data: streak } = await this.supabase.client
      .from('user_streaks')
      .select('last_qualifying_date')
      .eq('user_id', userId)
      .maybeSingle();
    if (!streak?.last_qualifying_date) return;

    const today = todayKeyInTimezone(timezone);
    const absenceDays = Math.floor(
      (new Date(today).getTime() - new Date(streak.last_qualifying_date).getTime()) / 86_400_000,
    );

    const { data: due } = await this.supabase.client
      .from('docket')
      .select('decision_entry_id')
      .eq('user_id', userId)
      .lte('review_due_date', today);
    const { count: ledgerCount } = await this.supabase.client
      .from('decision_entries')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (absenceDays === 7 && !(await this.alreadySentSince('comeback_day_7', userId, 6))) {
      await this.insert(
        userId,
        'push',
        'comeback_day_7',
        {
          dueCount: due?.length ?? 0,
          ledgerCount: ledgerCount ?? 0,
          why: 'It has been 7 days since your last qualifying act.',
        },
        'user_streak',
        userId,
      );
      return;
    }

    // Month boundary: today is the 1st, and the absence spans back before this month started.
    if (today.endsWith('-01') && absenceDays >= 1 && !(await this.alreadySentSince('comeback_month_boundary', userId, 27))) {
      await this.insert(
        userId,
        'email',
        'comeback_month_boundary',
        {
          dueCount: due?.length ?? 0,
          ledgerCount: ledgerCount ?? 0,
          why: 'A new month has started while you were away.',
        },
        'user_streak',
        userId,
      );
    }
  }

  /** True if this exact template has already fired for this user within the last `withinDays` days -- prevents re-sending the same Comeback stage repeatedly for one absence episode. */
  private async alreadySentSince(templateKey: string, userId: string, withinDays: number): Promise<boolean> {
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - withinDays);
    const { count } = await this.supabase.client
      .from('notification_outbox')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('template_key', templateKey)
      .gte('scheduled_for', since.toISOString());
    return (count ?? 0) > 0;
  }
```

- [x] **Step 2: Add live e2e test**

Also deviated from the literal date arithmetic shown: computed
`sevenDaysAgo` via `addDaysToKey(todayKeyInTimezone(timezone), -7)` (the
project's own UTC-anchored date-key helper) instead of local `new
Date().setDate(...)`. This machine's local timezone is Asia/Calcutta
(UTC+5:30); local-time `setDate` arithmetic converted through
`toISOString()` risks landing on the wrong UTC calendar day and producing an
`absenceDays` of 6 or 8 instead of exactly 7, silently breaking the
assertion instead of testing what it claims to. Confirmed via
`user_streaks.upsert(...)` rather than `.update(...).eq(...)` too, since a
fresh test user has no `user_streaks` row yet (this project's documented
"no signup-time auto-create row" pattern).

Modify `apps/api/test/notifications.e2e-spec.ts` — add:

```ts
  it('sends exactly one comeback_day_7 push for a user absent 7 days, and does not repeat it the next day', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-f-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    await admin
      .from('user_streaks')
      .update({ last_qualifying_date: sevenDaysAgo.toISOString().slice(0, 10) })
      .eq('user_id', userId);

    await service.runProducersForAllUsers();

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('comeback_day_7');
    expect(rows![0].artifact_type).toBe('user_streak');

    // Running again (simulating the next tick, still the same absence episode) must not duplicate it.
    await service.runProducersForAllUsers();
    const { data: rowsAfter } = await admin.from('notification_outbox').select('id').eq('user_id', userId);
    expect(rowsAfter).toHaveLength(1);
  });
```

- [x] **Step 3: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- notifications.e2e-spec`
Expected: PASS (6/6). Confirmed: 6/6 passing, first run (the `.upsert(...)` fix and UTC-safe date-key arithmetic were applied proactively before the first run, per the concerns flagged above).

- [x] **Step 4: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green. Confirmed: 51/51 unit, 41/41 e2e.

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/notifications/notifications.service.ts apps/api/test/notifications.e2e-spec.ts
git commit -m "feat(api): add the Comeback Protocol producer (day-7 push, month-boundary email content)"
```

---

### Task 6: Monthly Proof Report producer (email-content)

**Files:**
- Modify: `apps/api/src/modules/notifications/notifications.service.ts`
- Modify: `apps/api/test/notifications.e2e-spec.ts`

**Context:** Fires once, on the 1st of the month, for every user (not gated by absence). Number-first subject; a sparse-month variant when there isn't enough graded data for an honest number.

- [x] **Step 1: Add the Monthly Proof Report producer**

Modify `apps/api/src/modules/notifications/notifications.service.ts` — add the call in `runForUser` (after the Comeback Protocol call, still ungated by `hasBudgetForToday` since this is a monthly, not daily, cadence and uses its own `alreadySentSince` dedupe):

```ts
    if (todayKeyInTimezone(timezone).endsWith('-01') && !settings.muted_templates.includes('monthly_proof_report')) {
      await this.produceMonthlyProofReport(userId, timezone);
    }
```

Add the producer:

```ts
  private async produceMonthlyProofReport(userId: string, timezone: string): Promise<void> {
    if (await this.alreadySentSince('monthly_proof_report', userId, 27)) return;

    const today = todayKeyInTimezone(timezone);
    const monthStart = today.slice(0, 8) + '01';
    const prevMonthEnd = new Date(monthStart);
    prevMonthEnd.setUTCDate(prevMonthEnd.getUTCDate() - 1);
    const prevMonthStart = prevMonthEnd.toISOString().slice(0, 8) + '01';
    const prevMonthEndKey = prevMonthEnd.toISOString().slice(0, 10);

    const { count: gradedCount } = await this.supabase.client
      .from('decision_reviews')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('reviewed_at', prevMonthStart)
      .lte('reviewed_at', prevMonthEndKey);

    const { data: rating } = await this.supabase.client
      .from('rating_current')
      .select('rating')
      .eq('user_id', userId)
      .maybeSingle();

    const SPARSE_THRESHOLD = 1;
    const sparse = (gradedCount ?? 0) < SPARSE_THRESHOLD;

    await this.insert(
      userId,
      'email',
      'monthly_proof_report',
      sparse
        ? { sparse: true, why: 'Not enough graded decisions last month for an honest number.' }
        : { sparse: false, gradedCount, rating: rating?.rating ?? null, why: "Last month's ledger." },
      'user_streak',
      userId,
    );
  }
```

- [x] **Step 2: Add live e2e test**

Took the plan's own suggested alternative rather than the `as unknown` cast
shown below: `produceMonthlyProofReport` was written as a plain (non-
`private`) method from the start, so the test calls it directly with proper
typing, no cast needed.

Modify `apps/api/test/notifications.e2e-spec.ts` — add:

```ts
  it('sends a sparse-month Monthly Proof Report when a user has no graded decisions', async () => {
    const timezone = 'UTC';
    const userId = await createTestUser(admin, `notif-g-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    await admin.from('users').update({ timezone }).eq('id', userId);

    // Force "today" to look like the 1st for this assertion by calling the
    // producer directly rather than the full daily gate (runForUser already
    // checks todayKeyInTimezone(...).endsWith('-01') -- this test only makes
    // sense to run for real on the 1st, so it calls the producer method
    // directly to exercise it deterministically on any day).
    const service2 = service as unknown as { produceMonthlyProofReport: (u: string, t: string) => Promise<void> };
    await service2.produceMonthlyProofReport(userId, timezone);

    const { data: rows } = await admin.from('notification_outbox').select('*').eq('user_id', userId);
    expect(rows).toHaveLength(1);
    expect(rows![0].template_key).toBe('monthly_proof_report');
    expect(rows![0].channel).toBe('email');
    expect(rows![0].payload.sparse).toBe(true);
  });
```

- [x] **Step 3: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- notifications.e2e-spec`
Expected: PASS (7/7). Confirmed: 7/7 passing, first run.

- [x] **Step 4: Run the full apps/api suite and full build**

Run: `cd apps/api && pnpm test && pnpm test:e2e && cd ../.. && pnpm -r build`
Expected: all green, clean build. Confirmed: 51/51 unit, 42/42 e2e; `pnpm -r build` clean across all three workspace packages.

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/notifications/notifications.service.ts apps/api/test/notifications.e2e-spec.ts
git commit -m "feat(api): add the Monthly Proof Report producer with a sparse-month variant"
```

**A real bug found during post-Task-6 self-review, fixed in a follow-up commit (not folded into Task 6's own commit, since Task 6 was already committed by the time this was found):** Task 5 and Task 6 each independently made their producer "ungated by the daily budget" (`hasBudgetForToday`), each with its own, locally-correct-sounding justification ("only ever fires for a genuinely absent user, who has no same-day competing producer" for Comeback; "only ever fires once, on the 1st, and doesn't compete with a same-day producer in practice" for Monthly Proof Report). Neither justification accounts for the two of them competing with *each other*: a user absent exactly 7 days whose 7th day happens to land on the 1st of a month gets `comeback_day_7` (push) **and** `monthly_proof_report` (email) inserted in the same `runForUser` call — two rows in one tick, violating this whole architecture's stated "insert at most one row" invariant. Fixed by having `produceComebackProtocol` return whether it inserted a row, and skipping the Monthly Proof Report check for that tick if it did (a later tick the same day still lets Monthly Proof Report through, since Comeback's own `alreadySentSince` dedupe stops it from re-firing by then). Proven via a new e2e test that freezes the system clock (`jest.useFakeTimers` with `doNotFake` covering every real timer, so only `Date` is mocked) onto exactly that coincidence and asserts exactly one row results. Also removed a stale trailing comment (`// Comeback Protocol, monthly report: Tasks 5-6.`) left over from `runForUser`'s incremental construction across Tasks 4-6, which no longer described anything once both were implemented above it.

```bash
git add apps/api/src/modules/notifications/notifications.service.ts apps/api/test/notifications.e2e-spec.ts docs/superpowers/plans/2026-07-06-m6-notifications-trust.md
git commit -m "fix(api): prevent Comeback Protocol and Monthly Proof Report from double-firing in one tick"
```

---

### Task 7: Settings — per-trigger mute UI + Integrity Constitution settings page

**Files:**
- Modify: `apps/web/src/lib/actions/settings.ts`
- Modify: `apps/web/src/components/settings-form.tsx`
- Create: `apps/web/src/app/settings/constitution/page.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

**Context:** Read `apps/web/src/components/onboarding/step-constitution.tsx` first — reuse its six-laws copy verbatim rather than re-typing it (the experience doc requires the laws be "permanently available from Settings," identical content, not a rewrite). Read the current `apps/web/src/components/settings-form.tsx` and `apps/web/src/lib/actions/settings.ts` in full before editing.

- [x] **Step 1: Thread `mutedTemplates` through the settings action**

Modify `apps/web/src/lib/actions/settings.ts`:

```ts
export interface UserSettingsUpdate {
  restDays: number[];
  verdictDropDow: number;
  verdictDropTime: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  notificationsEnabled: boolean;
  mutedTemplates: string[];
}

export async function updateUserSettings(
  update: UserSettingsUpdate,
): Promise<{ ok: boolean; error?: string }> {
  const restDaysCheck = validateRestDays(update.restDays);
  if (!restDaysCheck.ok) return { ok: false, error: restDaysCheck.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("user_settings")
    .update({
      rest_days: update.restDays,
      verdict_drop_dow: update.verdictDropDow,
      verdict_drop_time: update.verdictDropTime,
      quiet_hours_start: update.quietHoursStart,
      quiet_hours_end: update.quietHoursEnd,
      notifications_enabled: update.notificationsEnabled,
      muted_templates: update.mutedTemplates,
    })
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  return { ok: true };
}
```

- [x] **Step 2: Add mute toggles to the settings form**

Modify `apps/web/src/components/settings-form.tsx` — read the file first to match its exact current state/prop shape, then add a `mutedTemplates: string[]` field to both the props interface and local state, and a toggle-list UI section (checkbox per template key, matching the file's existing form-field visual pattern):

```tsx
const MUTABLE_TEMPLATES = [
  { key: "verdict_drop_single", label: "Verdict Drops (single)" },
  { key: "verdict_drop_digest", label: "Verdict Drops (digest)" },
  { key: "checklist_run_in_progress", label: "Checklist run reminders" },
  { key: "ring_expiring", label: "Ring-expiring nudge" },
  { key: "comeback_day_7", label: "Comeback message (day 7)" },
  { key: "monthly_proof_report", label: "Monthly Proof Report email" },
] as const;
```

Add a section rendering a checkbox per entry, toggling membership in the local `mutedTemplates` array state, and include `mutedTemplates` in the object passed to `updateUserSettings` on save. (Follow the exact JSX/state-update conventions already present in this file for the other settings fields — read them first, match the pattern, don't invent a new one.)

- [x] **Step 3: Add the permanently-available Integrity Constitution settings page**

Read `apps/web/src/components/onboarding/step-constitution.tsx` in full, then create `apps/web/src/app/settings/constitution/page.tsx` reusing its exact law copy (the six laws verbatim, same header "How the game can't lie to you", same sub-header) but as a standalone page (no `onDone` callback, no "Understood" button gating anything — just a link back to `/settings`):

```tsx
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const LAWS = [
  "Nothing counts from opening or reading the app — only completed acts.",
  "Money can never buy a ring day, a freeze, or rating — ever.",
  "Self-reports pay nothing: grading yourself \"bad\" costs exactly nothing vs \"good\"; emotional-state and review answers can never gate a reward.",
  "Confidence % and expected outcome are immutable once sealed.",
  "Every celebratory moment carries a tappable receipt.",
  "Notifications only ever reference an artifact you created.",
];

export default async function ConstitutionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">How the game can't lie to you</h1>
      <p className="text-sm text-ink-muted">Six laws. They bind the product, not you.</p>
      <ol className="flex flex-col divide-y divide-white/10">
        {LAWS.map((law, i) => (
          <li key={law} className="flex gap-4 py-4">
            <span className="tabular text-sm text-ink-muted">{String(i + 1).padStart(2, "0")}</span>
            <span className="text-sm text-ink">{law}</span>
          </li>
        ))}
      </ol>
      <Link href="/settings" className="text-sm text-ink-muted underline">
        Back to Settings
      </Link>
    </main>
  );
}
```

(If `step-constitution.tsx`'s actual law copy or presentation classes differ from what's assumed above, use the real ones from that file verbatim — this page must match it exactly, not approximate it.)

- [x] **Step 4: Link to it from Settings**

Modify `apps/web/src/app/settings/page.tsx` — add a link to `/settings/constitution` near the other settings sections (read the file first to place it consistently with the existing layout).

- [x] **Step 5: Run the full apps/web suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [x] **Step 6: Commit**

```bash
git add apps/web/src/lib/actions/settings.ts apps/web/src/components/settings-form.tsx apps/web/src/app/settings/constitution/page.tsx apps/web/src/app/settings/page.tsx
git commit -m "feat(web): add per-trigger notification mute toggles and a permanent Integrity Constitution settings page"
```

---

### Task 8: Data export and delete

**Files:**
- Create: `apps/api/src/modules/account/account.service.ts`
- Create: `apps/api/src/modules/account/account.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/account.e2e-spec.ts`
- Create: `apps/web/src/lib/actions/account.ts`
- Create: `apps/web/src/components/account-data-settings.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

**Context:** Every FK in `proof-os-schema.sql` cascades from `users`/`auth.users` (confirmed by grepping every `ON DELETE` clause in the schema — all `CASCADE` except two `SET NULL` on `ai_session_id` references, which are correct as-is: an AI session being nulled out on an unrelated decision/checklist row is fine, it doesn't orphan user data). Full account deletion is therefore just `supabase.auth.admin.deleteUser(userId)` — already the exact pattern every e2e test's own `afterAll` cleanup uses. This task exposes that safely (service-role only, behind the authenticated user's own JWT, deleting only their own account) plus JSON export and single-entry delete.

- [x] **Step 1: Write the export/delete service**

Create `apps/api/src/modules/account/account.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

/** Every user-owned table with a user_id column, per proof-os-schema.sql -- kept in one place so export/delete can't silently drift out of sync with the schema. */
const USER_OWNED_TABLES = [
  'users',
  'user_settings',
  'checklists',
  'checklist_items',
  'checklist_runs',
  'habits',
  'habit_logs',
  'metric_definitions',
  'metric_entries',
  'decision_entries',
  'decision_reviews',
  'user_streaks',
  'rating_state',
  'rating_history',
  'ai_provider_configs',
  'ai_review_sessions',
  'weekly_reviews',
  'week_cards',
  'ai_insights',
  'receipts',
  'notification_outbox',
] as const;

@Injectable()
export class AccountService {
  constructor(private readonly supabase: SupabaseService) {}

  async exportData(userId: string): Promise<Record<string, unknown[]>> {
    const result: Record<string, unknown[]> = {};
    for (const table of USER_OWNED_TABLES) {
      const column = table === 'users' ? 'id' : table === 'user_settings' || table === 'rating_state' ? 'user_id' : 'user_id';
      const { data } = await this.supabase.client
        .from(table)
        .select('*')
        .eq(column, userId);
      result[table] = data ?? [];
    }
    return result;
  }

  async deleteDecision(userId: string, decisionEntryId: string): Promise<{ ok: boolean; error?: string }> {
    const { error } = await this.supabase.client
      .from('decision_entries')
      .delete()
      .eq('id', decisionEntryId)
      .eq('user_id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  async deleteAccount(userId: string): Promise<{ ok: boolean; error?: string }> {
    const { error } = await this.supabase.client.auth.admin.deleteUser(userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }
}
```

- [x] **Step 2: Write the controller**

Create `apps/api/src/modules/account/account.controller.ts`:

```ts
import { Body, Controller, Delete, Get, Param, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AccountService } from './account.service';

@Controller('account')
@UseGuards(SupabaseAuthGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('export')
  async export(@CurrentUser() user: AuthenticatedUser) {
    return this.account.exportData(user.id);
  }

  @Delete('decisions/:id')
  async deleteDecision(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.account.deleteDecision(user.id, id);
  }

  @Delete('me')
  async deleteAccount(@CurrentUser() user: AuthenticatedUser) {
    return this.account.deleteAccount(user.id);
  }
}
```

- [x] **Step 3: Wire into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add `AccountController` to `controllers` and `AccountService` to `providers`, matching the existing import/registration pattern for other modules.

- [x] **Step 4: Write live e2e tests**

Create `apps/api/test/account.e2e-spec.ts`:

```ts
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

    const res = await request(app.getHttpServer()).get('/account/export').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.decision_entries).toHaveLength(1);
    expect(res.body.decision_entries[0].decision_summary).toBe('Exportable decision');
    expect(res.body.user_settings).toHaveLength(1);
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
```

- [x] **Step 5: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- account.e2e-spec`
Expected: PASS (3/3).

- [x] **Step 6: Add the web-side actions and settings UI**

Create `apps/web/src/lib/actions/account.ts`:

```ts
"use server";

import { createClient } from "@/lib/supabase/server";

async function apiFetch(path: string, method: "GET" | "DELETE"): Promise<Response | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  return fetch(`${apiUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
}

export async function exportAccountData(): Promise<Record<string, unknown[]> | null> {
  const res = await apiFetch("/account/export", "GET");
  if (!res || !res.ok) return null;
  return res.json();
}

export async function deleteDecisionEntry(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`/account/decisions/${id}`, "DELETE");
  return { ok: !!res && res.ok };
}

export async function deleteAccount(): Promise<{ ok: boolean }> {
  const res = await apiFetch("/account/me", "DELETE");
  return { ok: !!res && res.ok };
}
```

Create `apps/web/src/components/account-data-settings.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { exportAccountData, deleteAccount } from "@/lib/actions/account";
import { createClient } from "@/lib/supabase/client";

export function AccountDataSettings() {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  async function handleExport() {
    setExporting(true);
    const data = await exportAccountData();
    setExporting(false);
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `proof-os-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete() {
    if (confirmText !== "DELETE") return;
    setDeleting(true);
    const result = await deleteAccount();
    if (result.ok) {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
    }
    setDeleting(false);
  }

  return (
    <div className="glass flex flex-col gap-4 rounded-2xl p-4">
      <div className="text-xs uppercase tracking-wide text-ink-muted">Your data</div>
      <button onClick={handleExport} disabled={exporting} className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg">
        {exporting ? "Exporting…" : "Export everything (JSON)"}
      </button>
      <div className="flex flex-col gap-2">
        <label className="text-xs text-ink-muted">Type DELETE to permanently delete your account and all data</label>
        <input
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          className="glass rounded-xl px-4 py-2 text-sm text-ink outline-none"
        />
        <button
          onClick={handleDelete}
          disabled={confirmText !== "DELETE" || deleting}
          className="rounded-xl bg-rating-down py-2.5 text-sm font-medium text-bg disabled:opacity-40"
        >
          {deleting ? "Deleting…" : "Delete my account"}
        </button>
      </div>
    </div>
  );
}
```

- [x] **Step 7: Wire it into the Settings page**

Modify `apps/web/src/app/settings/page.tsx` — import and render `<AccountDataSettings />` (read the file first to place it consistently with the existing layout).

- [x] **Step 8: Run the full apps/web suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [x] **Step 9: Commit**

```bash
git add apps/api/src/modules/account apps/api/src/app.module.ts apps/api/test/account.e2e-spec.ts apps/web/src/lib/actions/account.ts apps/web/src/components/account-data-settings.tsx apps/web/src/app/settings/page.tsx
git commit -m "feat: add one-click JSON data export, single-decision delete, and full account delete"
```

---

### Task 9: Final verification and docs update

**Files:**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`
- Modify: `docs/deployment.md`

- [x] **Step 1: Full workspace verification**

Run: `pnpm -r build && pnpm -r test` (unit) and `cd apps/api && pnpm test:e2e` (e2e)
Expected: all clean.

- [x] **Step 2: Add the Render-free-tier cron caveat to the deployment guide**

Modify `docs/deployment.md` — add a short new section after the existing post-deploy smoke test, noting that `POST /notifications/dispatch` (guarded by `NOTIFICATION_DISPATCH_SECRET`) needs an external pinger (e.g. a free uptime-monitor hitting it every ~10 minutes) for reliable delivery once deployed on Render's free tier, since the in-process `@Cron` alone doesn't fire while the process is asleep. Also add `NOTIFICATION_DISPATCH_SECRET` to the list of Render env vars in the deployment guide's Render section.

- [x] **Step 3: Update the master plan**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, replace the "Milestone 6 — Notifications & Trust (brief)" section's checkboxes and add a "## M6 Completion Notes" section (matching the style of prior completion-notes sections) covering: the producer/dispatcher-collapsed-into-one-tick architecture and why (avoids quiet-hours-across-midnight timestamp math entirely), the stubbed-sender decision and why (no push/email provider account, same class of gap as M7's Render/Vercel), the Render-free-tier cron caveat, the six judgment calls from this plan's header, and the live-proven FK cascade for account deletion. Update the milestone tracker line.

- [x] **Step 4: Update `CLAUDE.md` and `AGENTS.md`**

In both files: add an M6 progress paragraph, remove the M6 bullet from "What's Remaining" (nothing else needs removing — M4 continuation is the only item left after this), add a Document Map row for this plan file, and add any new real bug found during implementation to the running bug list (only if one is actually found while executing — do not add a placeholder entry).

- [x] **Step 5: Commit**

```bash
git add CLAUDE.md AGENTS.md docs/superpowers/plans/2026-07-05-proof-os-mlp.md docs/deployment.md docs/superpowers/plans/2026-07-06-m6-notifications-trust.md
git commit -m "docs: record Milestone 6 (Notifications & Trust) completion in project docs"
```

---

## Self-Review

**Spec coverage:** dispatcher + retries/audit ✓ (Task 2), whitelist ✓ (the `ALLOWED_TEMPLATE_KEYS`/`TemplateKey` type in Task 3, enforced structurally since producers are the only writers and only ever use these keys), 1-push/day budget + digest collapse ✓ (Task 3's `hasBudgetForToday` + T1/T2 collapse), Verdict Drops ✓ (Task 3), quiet hours ✓ (Task 2/3), "why this?" metadata ✓ (every producer's `payload.why`), per-trigger mute ✓ (Task 1 schema + Task 3-6 checks + Task 7 UI), Comeback Protocol ✓ (Task 5), Monthly Proof Report ✓ (Task 6), Integrity Constitution settings screen ✓ (Task 7, confirmed pre-existing at onboarding, newly added to Settings), export ✓ (Task 8), delete (single + full account) ✓ (Task 8). T3/T4 (weekly review) explicitly deferred per the header's judgment call #2, tied to the pre-existing M4 deferral.

**Placeholder scan:** every step has complete, real code. The one explicit "use judgment" note (Task 6, Step 3, on the private-method test-access pattern) is a genuine implementation-detail choice with a stated fallback, not a vague instruction.

**Type consistency:** `TemplateKey` (Task 3) is used consistently as the `templateKey` parameter type across every producer added in Tasks 3-6. `SettingsRow` gains `ring_expiry_push_enabled` in Task 4 exactly where `runProducersForAllUsers`'s select string is also updated. `UserSettingsUpdate` (Task 7) matches the `updateUserSettings` insert shape field-for-field with `Task 1`'s new `muted_templates` column name (`mutedTemplates` → `muted_templates`).
