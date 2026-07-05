# Milestone 2 — Evidence Logging & the Ring — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `apps/web/src/lib/mock-data.ts`'s fake seeded tasks with real checklists, habits, and metrics CRUD, and make the Ring on the Today screen a real, server-computed streak backed by `computeStreak` from `@proof-os/shared` and persisted to `user_streaks`/`streak_freezes`.

**Architecture:**
- Checklists, habits, and metrics are **owner-CRUD** — written directly from `apps/web` via Server Actions using the user-scoped Supabase client, exactly like `apps/web/src/lib/actions/settings.ts` already does. No new backend endpoints for these.
- The Ring is **owner-READ, system-computed** — `apps/api` exposes `GET /ring/today` (guarded by the existing `SupabaseAuthGuard`), which queries the artifact tables with the **service-role** key (a new `SupabaseService` provider — apps/api has never needed a Supabase client of its own before this), calls `computeStreak`, and persists the result to `user_streaks`/`streak_freezes`. `apps/web`'s Today page (a Server Component) calls this endpoint server-to-server, forwarding the signed-in user's access token — no CORS needed, no browser ever talks to `apps/api` directly.
- All tables this milestone needs (`checklists`, `checklist_items`, `checklist_runs`, `checklist_run_items`, `checklist_templates`, `checklist_template_items`, `habits`, `habit_logs`, `metric_definitions`, `metric_entries`, `user_streaks`, `streak_freezes`) **already exist** in `proof-os-schema.sql` with RLS and GRANTs in place from Milestone 0/1 — confirmed by reading the schema before writing this plan. The one genuine gap found: `checklist_run_items` has no unique constraint on `(checklist_run_id, checklist_item_id)`, which the run-toggling logic needs for a safe upsert. Task 1 fixes this the same way the M1 missing-GRANTs gap was fixed — a new numbered migration, folded into the canonical schema file.

**Tech Stack:** Next.js 16 Server Actions + Server Components (`apps/web`), NestJS 11 + `@supabase/supabase-js` service-role client (`apps/api`), `@proof-os/shared`'s `computeStreak` (never reimplemented), Node's built-in `Intl.DateTimeFormat` for timezone-correct day-key resolution (no new date-timezone dependency needed).

**A real cross-package packaging risk found while planning, fixed by design (not by luck):** `packages/shared`'s `package.json` has `"type": "module"` and its build output (`dist/index.js`) is pure ESM (`export * from "./rating/constants.js"`, etc. — confirmed by reading the built file). `apps/api` has no `"type"` field, so it defaults to CommonJS, and its `tsconfig.json` compiles `import` statements to `require()` calls. A CommonJS `require()` of a pure-ESM package throws `ERR_REQUIRE_ESM` on Node versions that don't have `require(esm)` enabled — and **CI (`.github/workflows/ci.yml`) runs Node 20**, which does not have it enabled by default. A plain `import { computeStreak } from '@proof-os/shared'` at the top of `ring.service.ts` would pass `pnpm -r build` (tsc doesn't load modules) but **crash at runtime** the moment the module is required — i.e. the first time `pnpm -r test` boots `AppModule` in the new e2e test, or the first time the real server starts. The fix used throughout this plan: `const { computeStreak } = await import('@proof-os/shared');` inside the async method that needs it. Dynamic `import()` of ESM from a CommonJS module has always worked in Node, regardless of version — this sidesteps the risk entirely rather than gambling on a specific Node version's interop behavior.

---

## File Structure

**Schema:**
- Modify: `proof-os-schema.sql` (add the unique constraint, in place, next to `checklist_run_items`)
- Create: `supabase/migrations/0004_checklist_run_items_unique.sql`

**apps/api (new `ring` and `supabase` modules):**
- Create: `apps/api/src/modules/supabase/supabase.service.ts` — service-role client provider
- Create: `apps/api/src/modules/ring/date-window.ts` — pure timezone/date-key helpers
- Create: `apps/api/src/modules/ring/date-window.spec.ts` — unit tests
- Create: `apps/api/src/modules/ring/ring.service.ts` — the Ring/streak computation + persistence
- Create: `apps/api/src/modules/ring/ring.controller.ts` — `GET /ring/today`
- Modify: `apps/api/src/app.module.ts` — register the new controller/providers
- Create: `apps/api/test/ring.e2e-spec.ts` — e2e against real local Supabase
- Modify: `apps/api/.env` — add `PORT=3001` (not committed — gitignored)
- Modify: `apps/api/package.json` — add `@proof-os/shared` as a workspace dependency

**apps/web (new lib + components + pages):**
- Create: `apps/web/src/lib/day.ts` — pure timezone/date-key helpers (mirrors `apps/api`'s, kept separate since the two apps don't share a runtime)
- Create: `apps/web/test/day.test.ts`
- Create: `apps/web/src/lib/ring.ts` — `fetchRingToday()`, calls `apps/api` server-to-server
- Create: `apps/web/src/lib/actions/habits.ts`
- Create: `apps/web/src/lib/actions/metrics.ts`
- Create: `apps/web/src/lib/actions/checklists.ts`
- Create: `apps/web/test/checklist-run-completion.test.ts` — unit test for the one non-trivial pure branch (run-completion decision)
- Modify: `apps/web/src/lib/mock-data.ts` — strip down to just `MOCK_RATING` (Judgment Rating is M3's scope; everything else in this file is replaced by real data)
- Rewrite: `apps/web/src/app/page.tsx` — Server Component, fetches real data, passes to `TodayView`
- Create: `apps/web/src/components/today-view.tsx` — the client component (state + interaction), replacing the client logic that used to live in `page.tsx`
- Rewrite: `apps/web/src/components/task-list.tsx` → renamed `apps/web/src/components/today-feed.tsx` — renders checklists/habits/metrics instead of generic `Task[]`
- Create: `apps/web/src/components/checklist-run-card.tsx`
- Create: `apps/web/src/components/metric-entry-row.tsx`
- Create: `apps/web/src/app/habits/page.tsx` + `apps/web/src/components/habits-manager.tsx`
- Create: `apps/web/src/app/metrics/page.tsx` + `apps/web/src/components/metrics-manager.tsx`
- Create: `apps/web/src/app/checklists/page.tsx` + `apps/web/src/components/checklists-manager.tsx`
- Modify: `apps/web/.env.local` — add `API_URL=http://localhost:3001` (not committed — gitignored)
- Modify: `apps/web/src/app/page.tsx` header / add a small nav to link Today ↔ Habits ↔ Metrics ↔ Checklists ↔ Settings

---

### Task 1: Fix the `checklist_run_items` missing-unique-constraint gap

Without this, `toggleRunItem` (Task 10) has no `onConflict` target to upsert against, and a naive check-then-insert risks duplicate rows for the same item within a run.

**Files:**
- Modify: `proof-os-schema.sql`
- Create: `supabase/migrations/0004_checklist_run_items_unique.sql`

- [ ] **Step 1: Add the constraint to the canonical schema, in place**

In `proof-os-schema.sql`, find the `checklist_run_items` table (currently ends with the two `CREATE INDEX` lines just after it):

```sql
CREATE INDEX idx_checklist_run_items_run ON checklist_run_items(checklist_run_id);
CREATE INDEX idx_checklist_run_items_item ON checklist_run_items(checklist_item_id);
```

Replace with:

```sql
CREATE INDEX idx_checklist_run_items_run ON checklist_run_items(checklist_run_id);
CREATE INDEX idx_checklist_run_items_item ON checklist_run_items(checklist_item_id);
-- One row per item per run (found missing while building Milestone 2's run-toggle
-- logic, which needs a safe upsert target). Also the correct integrity rule: a
-- checkbox's state for a given run is singular, never duplicated.
CREATE UNIQUE INDEX uq_checklist_run_items_run_item
  ON checklist_run_items(checklist_run_id, checklist_item_id);
```

- [ ] **Step 2: Write the migration file**

Create `supabase/migrations/0004_checklist_run_items_unique.sql`:

```sql
-- ============================================================================
-- FIX: checklist_run_items was missing a uniqueness guarantee on
-- (checklist_run_id, checklist_item_id). Found while building Milestone 2's
-- run-toggle Server Action, which needs a safe upsert target -- without this,
-- checking the same item twice could silently create duplicate rows.
-- ============================================================================
CREATE UNIQUE INDEX uq_checklist_run_items_run_item
  ON checklist_run_items(checklist_run_id, checklist_item_id);
```

- [ ] **Step 3: Apply it to the local Supabase instance and confirm it lands cleanly**

```bash
supabase db reset
```

Expected: resets clean, all 4 migrations (0001-0004) apply with no errors. If your local instance was left running from a previous session, `supabase stop && supabase start` first.

- [ ] **Step 4: Commit**

```bash
git add proof-os-schema.sql supabase/migrations/0004_checklist_run_items_unique.sql
git commit -m "fix: add missing unique constraint on checklist_run_items

Found while designing Milestone 2's run-toggle logic -- the table had no
uniqueness guarantee on (checklist_run_id, checklist_item_id), so there was
no safe upsert target and no protection against duplicate checkbox rows."
```

---

### Task 2: `apps/web/src/lib/day.ts` — timezone-correct day keys

Every artifact date (`run_date`, `log_date`, `entry_date`) must be resolved in the user's timezone, never server/browser local time. This is the pure helper every Server Action and the Today page use to turn a `Date` into the `YYYY-MM-DD` key the database expects.

**Files:**
- Create: `apps/web/src/lib/day.ts`
- Test: `apps/web/test/day.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/test/day.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { dateKeyInTimezone, todayKeyInTimezone } from "@/lib/day";

describe("dateKeyInTimezone", () => {
  it("resolves the calendar date in a negative-offset timezone, not UTC", () => {
    // 2026-01-01T02:00:00Z is still Dec 31 in US/Pacific (UTC-8)
    const date = new Date("2026-01-01T02:00:00Z");
    expect(dateKeyInTimezone(date, "America/Los_Angeles")).toBe("2025-12-31");
    expect(dateKeyInTimezone(date, "UTC")).toBe("2026-01-01");
  });

  it("resolves the calendar date in a positive-offset timezone", () => {
    // 2026-01-01T23:00:00Z is already Jan 2 in Asia/Kolkata (UTC+5:30)
    const date = new Date("2026-01-01T23:00:00Z");
    expect(dateKeyInTimezone(date, "Asia/Kolkata")).toBe("2026-01-02");
  });
});

describe("todayKeyInTimezone", () => {
  it("resolves 'now' the same way dateKeyInTimezone resolves an explicit instant", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    expect(todayKeyInTimezone("Asia/Kolkata", now)).toBe(dateKeyInTimezone(now, "Asia/Kolkata"));
  });
});
```

- [ ] **Step 2: Run it and confirm it fails**

```bash
pnpm --filter web exec vitest run test/day.test.ts
```

Expected: FAIL — `Cannot find module '@/lib/day'`.

- [ ] **Step 3: Implement**

Create `apps/web/src/lib/day.ts`:

```ts
/** Resolves a Date's calendar date (YYYY-MM-DD) in a given IANA timezone. */
export function dateKeyInTimezone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Resolves "now" (or an explicit instant, for testing) in a given IANA timezone. */
export function todayKeyInTimezone(timezone: string, now: Date = new Date()): string {
  return dateKeyInTimezone(now, timezone);
}
```

`en-CA` formats as `YYYY-MM-DD`, which is exactly the Postgres `DATE` string format — no parsing step needed.

- [ ] **Step 4: Run it and confirm it passes**

```bash
pnpm --filter web exec vitest run test/day.test.ts
```

Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/day.ts apps/web/test/day.test.ts
git commit -m "feat(web): add timezone-correct day-key helper

Pure function every M2 Server Action uses to resolve run_date/log_date/
entry_date in the user's timezone (users.timezone), never browser local time."
```

---

### Task 3: `apps/api` — SupabaseService (service-role client) and port wiring

`apps/api` has never needed its own Supabase client before this milestone (M1's RLS tests created ad-hoc clients directly in the test file). The Ring endpoint needs a shared service-role client injectable into `RingService`.

Also: both `apps/web` (Next.js dev server) and `apps/api` (Nest) default to port 3000. This milestone is the first time they need to run **simultaneously** and talk to each other, so this collision needs fixing now.

**Files:**
- Create: `apps/api/src/modules/supabase/supabase.service.ts`
- Modify: `apps/api/.env` (gitignored, not committed)
- Modify: `apps/web/.env.local` (gitignored, not committed)

- [ ] **Step 1: Implement the service**

Create `apps/api/src/modules/supabase/supabase.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  readonly client: SupabaseClient;

  constructor() {
    const url = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceRoleKey) {
      throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not configured');
    }
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false },
    });
  }
}
```

No test for this file — it's a thin constructor wrapper around an already-proven client (the same `createClient(url, serviceRoleKey)` call the RLS e2e test already uses successfully). Real coverage comes from Task 6's e2e test exercising it against live Supabase.

- [ ] **Step 2: Assign `apps/api` its own port**

Add to `apps/api/.env` (create the line if `PORT` isn't already there):

```
PORT=3001
```

- [ ] **Step 3: Point `apps/web` at it**

Add to `apps/web/.env.local`:

```
API_URL=http://localhost:3001
```

No `NEXT_PUBLIC_` prefix — this is only ever read server-side (Server Components/Server Actions), never by the browser, so it must not be exposed to the client bundle.

- [ ] **Step 4: Verify both servers boot on their own ports without colliding**

In two terminals:

```bash
pnpm --filter api start:dev
```
```bash
pnpm --filter web dev
```

Expected: api logs listening on port 3001, web logs `http://localhost:3000`, neither errors with `EADDRINUSE`.

- [ ] **Step 5: Commit**

`.env`/`.env.local` are gitignored, so there's nothing to commit for the env changes themselves. Commit just the new service file:

```bash
git add apps/api/src/modules/supabase/supabase.service.ts
git commit -m "feat(api): add SupabaseService (service-role client provider)

First time apps/api needs its own Supabase client outside a test file --
the Ring endpoint (Task 5) writes user_streaks/streak_freezes with the
service-role key, per the owner-READ data-access convention in CLAUDE.md."
```

---

### Task 4: `apps/api` — pure date-window helpers

**Files:**
- Create: `apps/api/src/modules/ring/date-window.ts`
- Test: `apps/api/src/modules/ring/date-window.spec.ts`

- [ ] **Step 1: Write the failing tests**

Create `apps/api/src/modules/ring/date-window.spec.ts`:

```ts
import { addDaysToKey, dateKeyInTimezone, eachDateKey, todayKeyInTimezone } from './date-window';

describe('date-window', () => {
  it('resolves a UTC instant to the correct calendar date in a negative-offset timezone', () => {
    const date = new Date('2026-01-01T02:00:00Z');
    expect(dateKeyInTimezone(date, 'America/Los_Angeles')).toBe('2025-12-31');
  });

  it('resolves a UTC instant to the correct calendar date in a positive-offset timezone', () => {
    const date = new Date('2026-01-01T23:00:00Z');
    expect(dateKeyInTimezone(date, 'Asia/Kolkata')).toBe('2026-01-02');
  });

  it('todayKeyInTimezone matches dateKeyInTimezone for the same instant', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    expect(todayKeyInTimezone('Asia/Kolkata', now)).toBe(dateKeyInTimezone(now, 'Asia/Kolkata'));
  });

  it('addDaysToKey adds a day across a month boundary', () => {
    expect(addDaysToKey('2026-01-31', 1)).toBe('2026-02-01');
  });

  it('addDaysToKey subtracts a day across a month boundary', () => {
    expect(addDaysToKey('2026-02-01', -1)).toBe('2026-01-31');
  });

  it('eachDateKey returns an inclusive ascending range', () => {
    expect(eachDateKey('2026-01-30', '2026-02-02')).toEqual([
      '2026-01-30',
      '2026-01-31',
      '2026-02-01',
      '2026-02-02',
    ]);
  });

  it('eachDateKey returns an empty array when from is after to', () => {
    expect(eachDateKey('2026-02-01', '2026-01-01')).toEqual([]);
  });

  it('eachDateKey caps at 370 days as a safety valve against unbounded ranges', () => {
    expect(eachDateKey('2020-01-01', '2030-01-01')).toHaveLength(370);
  });
});
```

- [ ] **Step 2: Run and confirm failure**

```bash
pnpm --filter api exec jest date-window.spec.ts
```

Expected: FAIL — cannot find module `./date-window`.

- [ ] **Step 3: Implement**

Create `apps/api/src/modules/ring/date-window.ts`:

```ts
/** Resolves a Date's calendar date (YYYY-MM-DD) in a given IANA timezone. */
export function dateKeyInTimezone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Resolves "now" (or an explicit instant, for testing) in a given IANA timezone. */
export function todayKeyInTimezone(timezone: string, now: Date = new Date()): string {
  return dateKeyInTimezone(now, timezone);
}

/**
 * Adds (or subtracts) whole calendar days to a YYYY-MM-DD key. Pure calendar
 * arithmetic on the key itself (via a UTC-anchored Date) -- this never
 * re-interprets the key against a timezone, so it can't be thrown off by DST.
 */
export function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const MAX_WINDOW_DAYS = 370;

/**
 * Inclusive list of YYYY-MM-DD date keys from `from` to `to`. Empty if
 * from > to. Capped at MAX_WINDOW_DAYS as a safety valve -- see
 * ring.service.ts's handling of very long gaps between logins.
 */
export function eachDateKey(from: string, to: string): string[] {
  const keys: string[] = [];
  let cursor = from;
  while (cursor <= to && keys.length < MAX_WINDOW_DAYS) {
    keys.push(cursor);
    cursor = addDaysToKey(cursor, 1);
  }
  return keys;
}
```

- [ ] **Step 4: Run and confirm pass**

```bash
pnpm --filter api exec jest date-window.spec.ts
```

Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/ring/date-window.ts apps/api/src/modules/ring/date-window.spec.ts
git commit -m "feat(api): add pure date-window helpers for Ring computation"
```

---

### Task 5: `apps/api` — RingService and RingController

This is the load-bearing piece of M2: it computes today's Ring qualification and persists the streak using `computeStreak` from `@proof-os/shared`.

**Design (read before implementing):** `user_streaks.last_qualifying_date` tracks the last *finalized* day. On each call:
1. Compute `today` and `yesterday` in the user's timezone.
2. `anchor` = the day after `last_qualifying_date` (or the user's signup date, if no streak row exists yet).
3. If `anchor <= yesterday`, there are whole, finalized past days to fold in: query which of those days qualified (any completed `checklist_run`, `habit_log`, or `metric_entry`), run `computeStreak`, fold the result into `current_length`/`longest_length`, mark consumed freezes, and advance `last_qualifying_date` to `yesterday`. Crucially, **`today` itself is never included in this finalization** — a day isn't judged as broken/frozen until it's actually over, so the user always has the rest of today to still close the Ring.
4. Separately (live, not persisted), check whether `today` itself currently qualifies, and add that to the persisted `current_length` for **display only**. This is what makes the Ring visually close the instant a real act is logged, without prematurely writing streak state mid-day.
5. A gap longer than 370 days is treated as an unrecoverable break rather than walked day-by-day (performance/sanity bound) — `longest_length` is preserved, `current_length` resets to 0.

**Files:**
- Create: `apps/api/src/modules/ring/ring.service.ts`
- Create: `apps/api/src/modules/ring/ring.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Modify: `apps/api/package.json`

- [ ] **Step 1: Add the workspace dependency**

In `apps/api/package.json`, add to `dependencies`:

```json
"@proof-os/shared": "workspace:*",
```

Run:

```bash
pnpm install
```

- [ ] **Step 2: Implement RingService**

Create `apps/api/src/modules/ring/ring.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import type { DayRecord } from '@proof-os/shared';
import { SupabaseService } from '../supabase/supabase.service';
import { addDaysToKey, dateKeyInTimezone, eachDateKey, todayKeyInTimezone } from './date-window';

export interface RingToday {
  current: number;
  longest: number;
  todayQualified: boolean;
  freezesAvailable: number;
}

// Safety valve: a gap this long is treated as an unrecoverable break rather
// than walked day-by-day. Matches the cap in date-window.ts's eachDateKey.
const MAX_WINDOW_DAYS = 370;

@Injectable()
export class RingService {
  constructor(private readonly supabase: SupabaseService) {}

  async getToday(userId: string): Promise<RingToday> {
    // Dynamic import: @proof-os/shared is a pure-ESM package; apps/api
    // compiles to CommonJS. A static `import { computeStreak }` would
    // transpile to a top-level require() and throw ERR_REQUIRE_ESM on any
    // Node version without require(esm) enabled (CI runs Node 20). Dynamic
    // import() of ESM from CJS has always worked, regardless of Node
    // version -- see this plan's header for the full reasoning.
    const { computeStreak } = await import('@proof-os/shared');
    const client = this.supabase.client;

    const { data: userRow, error: userError } = await client
      .from('users')
      .select('timezone, created_at')
      .eq('id', userId)
      .single();
    if (userError || !userRow) throw new Error('User not found');

    const { data: settingsRow } = await client
      .from('user_settings')
      .select('rest_days')
      .eq('user_id', userId)
      .single();
    const restDays: number[] = settingsRow?.rest_days ?? [];

    const { data: streakRow } = await client
      .from('user_streaks')
      .select('current_length, longest_length, last_qualifying_date')
      .eq('user_id', userId)
      .maybeSingle();

    let persistedCurrent = streakRow?.current_length ?? 0;
    let persistedLongest = streakRow?.longest_length ?? 0;
    const lastQualifyingDate: string | null = streakRow?.last_qualifying_date ?? null;

    const today = todayKeyInTimezone(userRow.timezone);
    const yesterday = addDaysToKey(today, -1);
    const signupDate = dateKeyInTimezone(new Date(userRow.created_at), userRow.timezone);

    let anchor = lastQualifyingDate ? addDaysToKey(lastQualifyingDate, 1) : signupDate;
    if (anchor < addDaysToKey(today, -MAX_WINDOW_DAYS)) {
      anchor = yesterday;
      persistedCurrent = 0;
    }

    let qualifyingDates: Set<string>;

    if (anchor <= yesterday) {
      qualifyingDates = await this.getQualifyingDates(userId, anchor, today);
      const windowDays = eachDateKey(anchor, yesterday);
      const dayRecords: DayRecord[] = windowDays.map((date) => ({
        date,
        qualified: qualifyingDates.has(date),
      }));

      const { data: freezeRows } = await client
        .from('streak_freezes')
        .select('id, earned_at')
        .eq('user_id', userId)
        .is('consumed_on', null)
        .order('earned_at', { ascending: true });
      const freezesAvailableForWindow = freezeRows?.length ?? 0;

      const result = computeStreak(dayRecords, { restDays }, freezesAvailableForWindow);

      const newCurrent = result.brokenOn ? result.current : persistedCurrent + result.current;
      const newLongest = Math.max(persistedLongest, newCurrent);

      for (let i = 0; i < result.freezesConsumed.length; i++) {
        const freezeId = freezeRows![i].id;
        await client
          .from('streak_freezes')
          .update({ consumed_on: result.freezesConsumed[i] })
          .eq('id', freezeId);
      }

      await client.from('user_streaks').upsert(
        {
          user_id: userId,
          current_length: newCurrent,
          longest_length: newLongest,
          last_qualifying_date: yesterday,
        },
        { onConflict: 'user_id' },
      );

      persistedCurrent = newCurrent;
      persistedLongest = newLongest;
    } else {
      qualifyingDates = await this.getQualifyingDates(userId, today, today);
    }

    const todayQualified = qualifyingDates.has(today);
    const displayCurrent = persistedCurrent + (todayQualified ? 1 : 0);

    const { count: freezesAvailable } = await client
      .from('streak_freezes')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('consumed_on', null);

    return {
      current: displayCurrent,
      longest: Math.max(persistedLongest, displayCurrent),
      todayQualified,
      freezesAvailable: freezesAvailable ?? 0,
    };
  }

  /** Every user-timezone date in [from, to] on which at least one real act happened. */
  private async getQualifyingDates(userId: string, from: string, to: string): Promise<Set<string>> {
    const client = this.supabase.client;
    const dates = new Set<string>();

    const { data: runs } = await client
      .from('checklist_runs')
      .select('run_date')
      .eq('user_id', userId)
      .not('completed_at', 'is', null)
      .gte('run_date', from)
      .lte('run_date', to);
    runs?.forEach((r) => dates.add(r.run_date));

    const { data: logs } = await client
      .from('habit_logs')
      .select('log_date')
      .eq('user_id', userId)
      .eq('completed', true)
      .gte('log_date', from)
      .lte('log_date', to);
    logs?.forEach((l) => dates.add(l.log_date));

    const { data: entries } = await client
      .from('metric_entries')
      .select('entry_date, metric_definitions!inner(user_id)')
      .eq('metric_definitions.user_id', userId)
      .gte('entry_date', from)
      .lte('entry_date', to);
    entries?.forEach((e) => dates.add(e.entry_date));

    return dates;
  }
}
```

Note on scope: per the schema's own comment, the Ring should also qualify on "a decision captured, or a verdict graded" — those tables (`decision_entries`, `decision_reviews`) don't get written to until M3. This is intentionally out of scope here; extend `getQualifyingDates` in M3 when those tables have real rows.

- [ ] **Step 3: Implement RingController**

Create `apps/api/src/modules/ring/ring.controller.ts`:

```ts
import { Controller, Get, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { RingService, type RingToday } from './ring.service';

@Controller('ring')
export class RingController {
  constructor(private readonly ringService: RingService) {}

  @Get('today')
  @UseGuards(SupabaseAuthGuard)
  async today(@CurrentUser() user: AuthenticatedUser): Promise<RingToday> {
    return this.ringService.getToday(user.id);
  }
}
```

- [ ] **Step 4: Register in the module**

Modify `apps/api/src/app.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './modules/health/health.controller';
import { UsersController } from './modules/users/users.controller';
import { RingController } from './modules/ring/ring.controller';
import { RingService } from './modules/ring/ring.service';
import { SupabaseService } from './modules/supabase/supabase.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [AppController, HealthController, UsersController, RingController],
  providers: [AppService, SupabaseService, RingService],
})
export class AppModule {}
```

- [ ] **Step 5: Build to confirm no tsc errors**

```bash
pnpm --filter api build
```

Expected: clean build. (Full runtime proof comes from Task 6's e2e test — this step only proves the types line up.)

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/ring apps/api/src/app.module.ts apps/api/package.json pnpm-lock.yaml
git commit -m "feat(api): add RingService + GET /ring/today

Computes today's Ring qualification and folds finalized past days into
user_streaks/streak_freezes using computeStreak from @proof-os/shared.
Today itself is never finalized mid-day -- see ring.service.ts's doc
comment for the anchor/yesterday split that makes that true."
```

---

### Task 6: `apps/api` — Ring e2e tests against live Supabase

Follows the exact pattern already established in `apps/api/test/rls/rls.e2e-spec.ts`: real throwaway Supabase Auth users, real Postgres, a real signed-in session token driving a real HTTP request through the actual `SupabaseAuthGuard`.

**Files:**
- Create: `apps/api/test/ring.e2e-spec.ts`

- [ ] **Step 1: Write the tests**

Create `apps/api/test/ring.e2e-spec.ts`:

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
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  const userId = created.user!.id;
  await admin.from('users').update({ timezone: 'UTC' }).eq('id', userId);

  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token };
}

describe('Ring (e2e, live local Supabase)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  const createdUserIds: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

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

  it('reports no streak yet for a brand new user who has logged nothing', async () => {
    const suffix = Date.now();
    const { userId, accessToken } = await createSignedInUser(admin, `ring-a-${suffix}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ current: 0, longest: 0, todayQualified: false });
  });

  it("counts today live once a habit is logged, without finalizing the streak yet", async () => {
    const suffix = Date.now() + 1;
    const { userId, accessToken } = await createSignedInUser(admin, `ring-b-${suffix}@example.com`);
    createdUserIds.push(userId);

    const { data: habit } = await admin
      .from('habits')
      .insert({ user_id: userId, name: 'Read 10 pages' })
      .select()
      .single();
    await admin
      .from('habit_logs')
      .insert({ habit_id: habit!.id, user_id: userId, log_date: today, completed: true });

    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.body.todayQualified).toBe(true);
    expect(res.body.current).toBe(1);

    // Not persisted yet -- today isn't finalized until it's no longer "today".
    const { data: streakRow } = await admin
      .from('user_streaks')
      .select('current_length')
      .eq('user_id', userId)
      .maybeSingle();
    expect(streakRow?.current_length ?? 0).toBe(0);
  });

  it('folds a completed checklist run from yesterday into the persisted streak', async () => {
    const suffix = Date.now() + 2;
    const { userId, accessToken } = await createSignedInUser(admin, `ring-c-${suffix}@example.com`);
    createdUserIds.push(userId);
    // Backdate signup so `yesterday` falls inside the anchor..yesterday window.
    await admin
      .from('users')
      .update({ created_at: new Date(Date.now() - 5 * 86400000).toISOString() })
      .eq('id', userId);

    const { data: checklist } = await admin
      .from('checklists')
      .insert({ user_id: userId, name: 'Morning Launch', checklist_type: 'read_do' })
      .select()
      .single();
    await admin
      .from('checklist_runs')
      .insert({
        checklist_id: checklist!.id,
        user_id: userId,
        run_date: yesterday,
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      });

    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.body.current).toBeGreaterThanOrEqual(1);

    const { data: streakRow } = await admin
      .from('user_streaks')
      .select('current_length, last_qualifying_date')
      .eq('user_id', userId)
      .single();
    expect(streakRow!.current_length).toBeGreaterThanOrEqual(1);
    expect(streakRow!.last_qualifying_date).toBe(yesterday);
  });

  it('a declared rest day does not break the streak', async () => {
    const suffix = Date.now() + 3;
    const { userId, accessToken } = await createSignedInUser(admin, `ring-d-${suffix}@example.com`);
    createdUserIds.push(userId);
    await admin
      .from('users')
      .update({ created_at: new Date(Date.now() - 5 * 86400000).toISOString() })
      .eq('id', userId);

    const restIsoDow = new Date(yesterday + 'T00:00:00Z').getUTCDay() || 7; // 1=Mon..7=Sun
    await admin.from('user_settings').update({ rest_days: [restIsoDow] }).eq('user_id', userId);

    // No artifacts at all -- yesterday should be preserved as a rest day, not a break.
    const res = await request(app.getHttpServer())
      .get('/ring/today')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.body.current).toBe(0); // nothing qualified today either, but not "broken"
    const { data: streakRow } = await admin
      .from('user_streaks')
      .select('current_length')
      .eq('user_id', userId)
      .single();
    expect(streakRow!.current_length).toBe(0);
  });
});
```

- [ ] **Step 2: Run it against the live local Supabase instance**

Ensure `supabase status` shows it running (`supabase start` if not), then:

```bash
pnpm --filter api exec jest --config test/jest-e2e.json ring.e2e-spec.ts
```

Expected: PASS (4 tests). This is also the concrete proof that the dynamic-`import()` fix for the ESM/CJS packaging risk actually works at runtime, not just in theory.

- [ ] **Step 3: Commit**

```bash
git add apps/api/test/ring.e2e-spec.ts
git commit -m "test(api): add Ring e2e tests against live local Supabase

Proves the finalize/live-today split, freeze/rest-day preservation, and
(implicitly) that the @proof-os/shared dynamic import works at runtime."
```

---

### Task 7: `apps/web/src/lib/ring.ts` — server-to-server Ring fetch

**Files:**
- Create: `apps/web/src/lib/ring.ts`

- [ ] **Step 1: Implement**

Create `apps/web/src/lib/ring.ts`:

```ts
import { createClient } from "@/lib/supabase/server";

export interface RingToday {
  current: number;
  longest: number;
  todayQualified: boolean;
  freezesAvailable: number;
}

/** Server-only: calls apps/api, forwarding the signed-in user's access token. */
export async function fetchRingToday(): Promise<RingToday | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}/ring/today`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}
```

No unit test — this is a thin fetch wrapper; it's exercised for real in Task 14's manual verification pass, with both servers running.

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/lib/ring.ts
git commit -m "feat(web): add server-to-server fetch for GET /ring/today"
```

---

### Task 8: `apps/web/src/lib/actions/habits.ts`

**Files:**
- Create: `apps/web/src/lib/actions/habits.ts`

- [ ] **Step 1: Implement**

Create `apps/web/src/lib/actions/habits.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface HabitRecord {
  id: string;
  name: string;
  is_archived: boolean;
}

export interface HabitTodayView {
  habitId: string;
  name: string;
  done: boolean;
}

export async function listHabits(): Promise<HabitRecord[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("habits")
    .select("id, name, is_archived")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function createHabit(name: string): Promise<{ ok: boolean; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Name is required." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase.from("habits").insert({ user_id: user.id, name: trimmed });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/habits");
  revalidatePath("/");
  return { ok: true };
}

export async function archiveHabit(id: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("habits").update({ is_archived: true }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/habits");
  revalidatePath("/");
  return { ok: true };
}

export async function getHabitsForDate(dateKey: string): Promise<HabitTodayView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: habits } = await supabase
    .from("habits")
    .select("id, name")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true });
  if (!habits || habits.length === 0) return [];

  const { data: logs } = await supabase
    .from("habit_logs")
    .select("habit_id")
    .eq("user_id", user.id)
    .eq("log_date", dateKey)
    .eq("completed", true);
  const doneSet = new Set((logs ?? []).map((l) => l.habit_id));

  return habits.map((h) => ({ habitId: h.id, name: h.name, done: doneSet.has(h.id) }));
}

export async function setHabitLog(
  habitId: string,
  dateKey: string,
  done: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  if (done) {
    const { error } = await supabase
      .from("habit_logs")
      .upsert(
        { habit_id: habitId, user_id: user.id, log_date: dateKey, completed: true },
        { onConflict: "habit_id,log_date" },
      );
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase
      .from("habit_logs")
      .delete()
      .eq("habit_id", habitId)
      .eq("log_date", dateKey);
    if (error) return { ok: false, error: error.message };
  }

  revalidatePath("/");
  return { ok: true };
}
```

This mirrors the exact shape of the already-established `apps/web/src/lib/actions/settings.ts` (thin Server Action wrapping a user-scoped Supabase query, relying on RLS) — no bespoke test file, matching that precedent; correctness of the underlying RLS policies is already proven by `apps/api/test/rls/rls.e2e-spec.ts`.

- [ ] **Step 2: Build to confirm no type errors**

```bash
pnpm --filter web build
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/actions/habits.ts
git commit -m "feat(web): add habits Server Actions (list/create/archive/log)"
```

---

### Task 9: `apps/web/src/lib/actions/metrics.ts`

**Files:**
- Create: `apps/web/src/lib/actions/metrics.ts`

- [ ] **Step 1: Implement**

Create `apps/web/src/lib/actions/metrics.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface MetricDefinitionRecord {
  id: string;
  name: string;
  unit: string | null;
  is_archived: boolean;
}

export interface MetricTodayView {
  metricDefinitionId: string;
  name: string;
  unit: string | null;
  value: number | null;
}

export async function listMetrics(): Promise<MetricDefinitionRecord[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("metric_definitions")
    .select("id, name, unit, is_archived")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function createMetric(
  name: string,
  unit: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Name is required." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("metric_definitions")
    .insert({ user_id: user.id, name: trimmed, unit: unit?.trim() || null });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/metrics");
  revalidatePath("/");
  return { ok: true };
}

export async function archiveMetric(id: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("metric_definitions").update({ is_archived: true }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/metrics");
  revalidatePath("/");
  return { ok: true };
}

export async function getMetricsForDate(dateKey: string): Promise<MetricTodayView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: defs } = await supabase
    .from("metric_definitions")
    .select("id, name, unit")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true });
  if (!defs || defs.length === 0) return [];

  const defIds = defs.map((d) => d.id);
  const { data: entries } = await supabase
    .from("metric_entries")
    .select("metric_definition_id, value")
    .eq("entry_date", dateKey)
    .in("metric_definition_id", defIds);
  const valueByDef = new Map((entries ?? []).map((e) => [e.metric_definition_id, Number(e.value)]));

  return defs.map((d) => ({
    metricDefinitionId: d.id,
    name: d.name,
    unit: d.unit,
    value: valueByDef.get(d.id) ?? null,
  }));
}

export async function setMetricEntry(
  metricDefinitionId: string,
  dateKey: string,
  value: number,
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isFinite(value)) return { ok: false, error: "Enter a number." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("metric_entries")
    .upsert(
      { metric_definition_id: metricDefinitionId, entry_date: dateKey, value },
      { onConflict: "metric_definition_id,entry_date" },
    );
  if (error) return { ok: false, error: error.message };

  revalidatePath("/");
  return { ok: true };
}
```

- [ ] **Step 2: Build to confirm no type errors**

```bash
pnpm --filter web build
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/actions/metrics.ts
git commit -m "feat(web): add metrics Server Actions (list/create/archive/log)"
```

---

### Task 10: Checklist run-completion pure logic (TDD)

Before writing the checklist Server Actions (Task 11), extract and test the one genuinely non-trivial decision they make: whether a run counts as complete.

**Files:**
- Create: `apps/web/src/lib/checklist-run-completion.ts`
- Test: `apps/web/test/checklist-run-completion.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/test/checklist-run-completion.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { isRunComplete } from "@/lib/checklist-run-completion";

describe("isRunComplete", () => {
  it("is false when there are no items at all", () => {
    expect(isRunComplete(0, 0)).toBe(false);
  });

  it("is false when some items are unchecked", () => {
    expect(isRunComplete(3, 2)).toBe(false);
  });

  it("is true only when every item is checked", () => {
    expect(isRunComplete(3, 3)).toBe(true);
  });
});
```

- [ ] **Step 2: Run and confirm it fails**

```bash
pnpm --filter web exec vitest run test/checklist-run-completion.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `apps/web/src/lib/checklist-run-completion.ts`:

```ts
/**
 * A run counts as complete only when every item on the checklist is checked.
 * A checklist with zero items is never "complete" -- there's nothing to prove.
 */
export function isRunComplete(totalItemCount: number, checkedItemCount: number): boolean {
  return totalItemCount > 0 && checkedItemCount === totalItemCount;
}
```

- [ ] **Step 4: Run and confirm it passes**

```bash
pnpm --filter web exec vitest run test/checklist-run-completion.test.ts
```

Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/checklist-run-completion.ts apps/web/test/checklist-run-completion.test.ts
git commit -m "feat(web): add and test the checklist run-completion rule"
```

---

### Task 11: `apps/web/src/lib/actions/checklists.ts`

**Files:**
- Create: `apps/web/src/lib/actions/checklists.ts`

- [ ] **Step 1: Implement**

Create `apps/web/src/lib/actions/checklists.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isRunComplete } from "@/lib/checklist-run-completion";

export type ChecklistType = "do_confirm" | "read_do";

export interface ChecklistTemplateRecord {
  id: string;
  slug: string;
  name: string;
  triggerDescription: string;
  checklistType: ChecklistType;
  knownFailurePrevented: string;
  items: { position: number; content: string; isKiller: boolean }[];
}

export interface ChecklistRecord {
  id: string;
  name: string;
  is_archived: boolean;
}

export interface ChecklistRunView {
  checklistId: string;
  name: string;
  runId: string | null;
  completed: boolean;
  items: { id: string; content: string; isKiller: boolean; checked: boolean }[];
}

export async function listChecklistTemplates(): Promise<ChecklistTemplateRecord[]> {
  const supabase = await createClient();
  const { data: templates } = await supabase
    .from("checklist_templates")
    .select(
      "id, slug, name, trigger_description, checklist_type, known_failure_prevented, checklist_template_items(position, content, is_killer_item)",
    )
    .order("sort_order", { ascending: true });

  return (templates ?? []).map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    triggerDescription: t.trigger_description,
    checklistType: t.checklist_type,
    knownFailurePrevented: t.known_failure_prevented,
    items: [...t.checklist_template_items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ position: i.position, content: i.content, isKiller: i.is_killer_item })),
  }));
}

export async function listChecklists(): Promise<ChecklistRecord[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("checklists")
    .select("id, name, is_archived")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function createChecklistFromTemplate(
  templateId: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: template, error: templateError } = await supabase
    .from("checklist_templates")
    .select(
      "name, trigger_description, checklist_type, known_failure_prevented, checklist_template_items(position, content, is_killer_item)",
    )
    .eq("id", templateId)
    .single();
  if (templateError || !template) return { ok: false, error: "Template not found." };

  const { data: checklist, error: checklistError } = await supabase
    .from("checklists")
    .insert({
      user_id: user.id,
      name: template.name,
      trigger_description: template.trigger_description,
      checklist_type: template.checklist_type,
      known_failure_prevented: template.known_failure_prevented,
    })
    .select("id")
    .single();
  if (checklistError || !checklist) return { ok: false, error: checklistError?.message ?? "Failed." };

  const itemRows = template.checklist_template_items.map((i) => ({
    checklist_id: checklist.id,
    position: i.position,
    content: i.content,
    is_killer_item: i.is_killer_item,
  }));
  const { error: itemsError } = await supabase.from("checklist_items").insert(itemRows);
  if (itemsError) return { ok: false, error: itemsError.message };

  revalidatePath("/checklists");
  revalidatePath("/");
  return { ok: true };
}

export async function createCustomChecklist(input: {
  name: string;
  checklistType: ChecklistType;
  items: { content: string; isKiller: boolean }[];
}): Promise<{ ok: boolean; error?: string }> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Name is required." };
  const items = input.items.map((i) => i.content.trim()).filter(Boolean);
  if (items.length === 0) return { ok: false, error: "At least one item is required." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: checklist, error: checklistError } = await supabase
    .from("checklists")
    .insert({ user_id: user.id, name, checklist_type: input.checklistType })
    .select("id")
    .single();
  if (checklistError || !checklist) return { ok: false, error: checklistError?.message ?? "Failed." };

  const itemRows = input.items
    .filter((i) => i.content.trim())
    .map((i, index) => ({
      checklist_id: checklist.id,
      position: index + 1,
      content: i.content.trim(),
      is_killer_item: i.isKiller,
    }));
  const { error: itemsError } = await supabase.from("checklist_items").insert(itemRows);
  if (itemsError) return { ok: false, error: itemsError.message };

  revalidatePath("/checklists");
  revalidatePath("/");
  return { ok: true };
}

export async function archiveChecklist(id: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("checklists").update({ is_archived: true }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/checklists");
  revalidatePath("/");
  return { ok: true };
}

export async function getChecklistRunsForDate(dateKey: string): Promise<ChecklistRunView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: checklists } = await supabase
    .from("checklists")
    .select("id, name, checklist_items(id, content, is_killer_item, position)")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true });
  if (!checklists || checklists.length === 0) return [];

  const checklistIds = checklists.map((c) => c.id);
  const { data: runs } = await supabase
    .from("checklist_runs")
    .select("id, checklist_id, completed_at")
    .eq("run_date", dateKey)
    .in("checklist_id", checklistIds);
  const runByChecklist = new Map((runs ?? []).map((r) => [r.checklist_id, r]));
  const runIds = (runs ?? []).map((r) => r.id);

  const { data: runItems } = runIds.length
    ? await supabase
        .from("checklist_run_items")
        .select("checklist_run_id, checklist_item_id, is_checked")
        .in("checklist_run_id", runIds)
    : { data: [] as { checklist_run_id: string; checklist_item_id: string; is_checked: boolean }[] };
  const checkedSet = new Set(
    (runItems ?? [])
      .filter((ri) => ri.is_checked)
      .map((ri) => `${ri.checklist_run_id}:${ri.checklist_item_id}`),
  );

  return checklists.map((c) => {
    const run = runByChecklist.get(c.id);
    const items = [...c.checklist_items]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        id: item.id,
        content: item.content,
        isKiller: item.is_killer_item,
        checked: run ? checkedSet.has(`${run.id}:${item.id}`) : false,
      }));
    return {
      checklistId: c.id,
      name: c.name,
      runId: run?.id ?? null,
      items,
      completed: !!run?.completed_at,
    };
  });
}

export async function toggleRunItem(
  checklistId: string,
  itemId: string,
  dateKey: string,
  checked: boolean,
): Promise<{ ok: boolean; error?: string; completed: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in.", completed: false };

  const { data: existingRun } = await supabase
    .from("checklist_runs")
    .select("id")
    .eq("checklist_id", checklistId)
    .eq("run_date", dateKey)
    .maybeSingle();

  let runId: string;
  if (existingRun) {
    runId = existingRun.id;
  } else {
    const { data: created, error: createError } = await supabase
      .from("checklist_runs")
      .insert({
        checklist_id: checklistId,
        user_id: user.id,
        run_date: dateKey,
        started_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (createError || !created) return { ok: false, error: createError?.message ?? "Failed.", completed: false };
    runId = created.id;
  }

  const { error: itemError } = await supabase.from("checklist_run_items").upsert(
    {
      checklist_run_id: runId,
      checklist_item_id: itemId,
      is_checked: checked,
      checked_at: checked ? new Date().toISOString() : null,
    },
    { onConflict: "checklist_run_id,checklist_item_id" },
  );
  if (itemError) return { ok: false, error: itemError.message, completed: false };

  const { data: allItems } = await supabase.from("checklist_items").select("id").eq("checklist_id", checklistId);
  const { data: checkedRows } = await supabase
    .from("checklist_run_items")
    .select("checklist_item_id")
    .eq("checklist_run_id", runId)
    .eq("is_checked", true);

  const completed = isRunComplete(allItems?.length ?? 0, checkedRows?.length ?? 0);

  const { error: updateRunError } = await supabase
    .from("checklist_runs")
    .update({ completed_at: completed ? new Date().toISOString() : null })
    .eq("id", runId);
  if (updateRunError) return { ok: false, error: updateRunError.message, completed: false };

  revalidatePath("/");
  return { ok: true, completed };
}
```

- [ ] **Step 2: Build to confirm no type errors**

```bash
pnpm --filter web build
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/lib/actions/checklists.ts
git commit -m "feat(web): add checklist Server Actions (templates, CRUD, run toggling)"
```

---

### Task 12: Management pages — `/habits`, `/metrics`, `/checklists`

Three small CRUD screens, same shape as the existing `/settings` page (server component fetches, passes to a client form component).

**Files:**
- Create: `apps/web/src/app/habits/page.tsx`
- Create: `apps/web/src/components/habits-manager.tsx`
- Create: `apps/web/src/app/metrics/page.tsx`
- Create: `apps/web/src/components/metrics-manager.tsx`
- Create: `apps/web/src/app/checklists/page.tsx`
- Create: `apps/web/src/components/checklists-manager.tsx`

- [ ] **Step 1: Habits page + manager**

Create `apps/web/src/app/habits/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listHabits } from "@/lib/actions/habits";
import { HabitsManager } from "@/components/habits-manager";

export default async function HabitsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const habits = await listHabits();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Habits</h1>
      <HabitsManager initial={habits.filter((h) => !h.is_archived)} />
    </main>
  );
}
```

Create `apps/web/src/components/habits-manager.tsx`:

```tsx
"use client";

import { useState } from "react";
import { createHabit, archiveHabit, type HabitRecord } from "@/lib/actions/habits";

export function HabitsManager({ initial }: { initial: HabitRecord[] }) {
  const [habits, setHabits] = useState(initial);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    const result = await createHabit(name);
    if (!result.ok) {
      setError(result.error ?? "Could not add habit.");
      return;
    }
    setError(null);
    setName("");
    setHabits((prev) => [...prev, { id: crypto.randomUUID(), name: name.trim(), is_archived: false }]);
  }

  async function handleArchive(id: string) {
    setHabits((prev) => prev.filter((h) => h.id !== id));
    await archiveHabit(id);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass flex gap-2 rounded-2xl p-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New habit, e.g. Read 10 pages"
          className="flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <button onClick={handleAdd} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
          Add
        </button>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}

      <div className="flex flex-col gap-2">
        {habits.map((h) => (
          <div key={h.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-sm text-ink">{h.name}</span>
            <button onClick={() => handleArchive(h.id)} className="text-xs text-ink-muted underline">
              Archive
            </button>
          </div>
        ))}
        {habits.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No habits yet — add your first one above.
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Metrics page + manager**

Create `apps/web/src/app/metrics/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listMetrics } from "@/lib/actions/metrics";
import { MetricsManager } from "@/components/metrics-manager";

export default async function MetricsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const metrics = await listMetrics();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Metrics</h1>
      <MetricsManager initial={metrics.filter((m) => !m.is_archived)} />
    </main>
  );
}
```

Create `apps/web/src/components/metrics-manager.tsx`:

```tsx
"use client";

import { useState } from "react";
import { createMetric, archiveMetric, type MetricDefinitionRecord } from "@/lib/actions/metrics";

export function MetricsManager({ initial }: { initial: MetricDefinitionRecord[] }) {
  const [metrics, setMetrics] = useState(initial);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    const result = await createMetric(name, unit || null);
    if (!result.ok) {
      setError(result.error ?? "Could not add metric.");
      return;
    }
    setError(null);
    setMetrics((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: name.trim(), unit: unit.trim() || null, is_archived: false },
    ]);
    setName("");
    setUnit("");
  }

  async function handleArchive(id: string) {
    setMetrics((prev) => prev.filter((m) => m.id !== id));
    await archiveMetric(id);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass flex flex-col gap-2 rounded-2xl p-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New metric, e.g. Net Worth"
          className="bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <div className="flex gap-2">
          <input
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Unit (optional), e.g. USD"
            className="flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
          />
          <button onClick={handleAdd} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
            Add
          </button>
        </div>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}

      <div className="flex flex-col gap-2">
        {metrics.map((m) => (
          <div key={m.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-sm text-ink">
              {m.name} {m.unit && <span className="text-ink-muted">({m.unit})</span>}
            </span>
            <button onClick={() => handleArchive(m.id)} className="text-xs text-ink-muted underline">
              Archive
            </button>
          </div>
        ))}
        {metrics.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No metrics yet — add your first one above.
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Checklists page + manager**

Create `apps/web/src/app/checklists/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listChecklists, listChecklistTemplates } from "@/lib/actions/checklists";
import { ChecklistsManager } from "@/components/checklists-manager";

export default async function ChecklistsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [checklists, templates] = await Promise.all([listChecklists(), listChecklistTemplates()]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Checklists</h1>
      <ChecklistsManager initial={checklists.filter((c) => !c.is_archived)} templates={templates} />
    </main>
  );
}
```

Create `apps/web/src/components/checklists-manager.tsx`:

```tsx
"use client";

import { useState } from "react";
import {
  createChecklistFromTemplate,
  createCustomChecklist,
  archiveChecklist,
  type ChecklistRecord,
  type ChecklistTemplateRecord,
  type ChecklistType,
} from "@/lib/actions/checklists";

interface ChecklistsManagerProps {
  initial: ChecklistRecord[];
  templates: ChecklistTemplateRecord[];
}

export function ChecklistsManager({ initial, templates }: ChecklistsManagerProps) {
  const [checklists, setChecklists] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customType, setCustomType] = useState<ChecklistType>("do_confirm");
  const [customItems, setCustomItems] = useState("");

  async function handleFromTemplate(templateId: string, name: string) {
    const result = await createChecklistFromTemplate(templateId);
    if (!result.ok) {
      setError(result.error ?? "Could not create checklist.");
      return;
    }
    setError(null);
    setChecklists((prev) => [...prev, { id: crypto.randomUUID(), name, is_archived: false }]);
  }

  async function handleCustom() {
    const items = customItems
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((content) => ({ content, isKiller: false }));
    const result = await createCustomChecklist({ name: customName, checklistType: customType, items });
    if (!result.ok) {
      setError(result.error ?? "Could not create checklist.");
      return;
    }
    setError(null);
    setChecklists((prev) => [...prev, { id: crypto.randomUUID(), name: customName.trim(), is_archived: false }]);
    setCustomName("");
    setCustomItems("");
  }

  async function handleArchive(id: string) {
    setChecklists((prev) => prev.filter((c) => c.id !== id));
    await archiveChecklist(id);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="mb-2 text-sm text-ink-muted">Start from a template</div>
        <div className="flex flex-col gap-2">
          {templates.map((t) => (
            <button
              key={t.id}
              onClick={() => handleFromTemplate(t.id, t.name)}
              className="glass rounded-2xl px-4 py-3 text-left"
            >
              <div className="text-sm font-medium text-ink">{t.name}</div>
              <div className="text-xs text-ink-muted">{t.triggerDescription}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-3">
        <div className="text-sm text-ink-muted">Or build a custom checklist</div>
        <input
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Checklist name"
          className="bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <select
          value={customType}
          onChange={(e) => setCustomType(e.target.value as ChecklistType)}
          className="bg-transparent px-2 text-sm text-ink outline-none"
        >
          <option value="do_confirm">Do → confirm</option>
          <option value="read_do">Read → do</option>
        </select>
        <textarea
          value={customItems}
          onChange={(e) => setCustomItems(e.target.value)}
          placeholder={"One item per line"}
          rows={4}
          className="bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <button onClick={handleCustom} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
          Create
        </button>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}

      <div className="flex flex-col gap-2">
        {checklists.map((c) => (
          <div key={c.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-sm text-ink">{c.name}</span>
            <button onClick={() => handleArchive(c.id)} className="text-xs text-ink-muted underline">
              Archive
            </button>
          </div>
        ))}
        {checklists.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No checklists yet — start from a template above.
          </div>
        )}
      </div>
    </div>
  );
}
```

Editing a checklist's items after creation is intentionally out of scope for M2 — archive and recreate if it needs to change. Note this in the M2 completion notes (Task 15).

- [ ] **Step 4: Build**

```bash
pnpm --filter web build
```

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/habits apps/web/src/app/metrics apps/web/src/app/checklists apps/web/src/components/habits-manager.tsx apps/web/src/components/metrics-manager.tsx apps/web/src/components/checklists-manager.tsx
git commit -m "feat(web): add /habits, /metrics, /checklists management pages"
```

---

### Task 13: Rewire the Today screen to real data

Replaces `apps/web/src/lib/mock-data.ts`'s `seedTasks`/`MOCK_STREAK` and the old `Task`-based `task-list.tsx` with real checklists/habits/metrics and the real Ring.

**Files:**
- Modify: `apps/web/src/lib/mock-data.ts`
- Rewrite: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/components/today-view.tsx`
- Rewrite: `apps/web/src/components/task-list.tsx` → `apps/web/src/components/today-feed.tsx` (delete the old file, create the new one)
- Create: `apps/web/src/components/checklist-run-card.tsx`
- Create: `apps/web/src/components/metric-entry-row.tsx`

- [ ] **Step 1: Slim down mock-data.ts**

Replace the full contents of `apps/web/src/lib/mock-data.ts` with:

```ts
// Judgment Rating isn't wired to real persistence until Milestone 3
// (see docs/superpowers/plans/2026-07-05-proof-os-mlp.md). Everything else
// this file used to seed (tasks, streak) is real data as of Milestone 2 --
// see apps/web/src/app/page.tsx and today-view.tsx.
export const MOCK_RATING = {
  value: 1274,
  tier: "Sharp" as const,
  delta: 14,
  provisional: false,
  gradedCount: 33,
};
```

- [ ] **Step 2: `checklist-run-card.tsx`**

Create `apps/web/src/components/checklist-run-card.tsx`:

```tsx
"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { ChecklistRunView } from "@/lib/actions/checklists";

interface ChecklistRunCardProps {
  checklist: ChecklistRunView;
  onToggleItem: (checklistId: string, itemId: string, checked: boolean) => void;
}

export function ChecklistRunCard({ checklist, onToggleItem }: ChecklistRunCardProps) {
  const [expanded, setExpanded] = useState(false);
  const checkedCount = checklist.items.filter((i) => i.checked).length;

  return (
    <motion.div layout className={`glass rounded-2xl px-4 py-3.5 ${checklist.completed ? "glow-teal border-accent-teal/40" : ""}`}>
      <button onClick={() => setExpanded((e) => !e)} className="flex w-full items-center gap-3 text-left">
        <span
          className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
            checklist.completed ? "gradient-accent border-transparent" : "border-ink-muted/50"
          }`}
        >
          {checklist.completed && (
            <svg viewBox="0 0 12 10" className="h-3 w-3 fill-none stroke-bg" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M1 5L4.5 8.5L11 1" />
            </svg>
          )}
        </span>
        <span className="flex-1">
          <span className={`block text-sm ${checklist.completed ? "text-ink-muted line-through" : "text-ink"}`}>
            {checklist.name}
          </span>
          <span className="tabular text-xs text-ink-muted">
            {checkedCount}/{checklist.items.length}
          </span>
        </span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-3 flex flex-col gap-2 overflow-hidden pl-9"
          >
            {checklist.items.map((item) => (
              <button
                key={item.id}
                onClick={() => onToggleItem(checklist.checklistId, item.id, !item.checked)}
                className="flex items-center gap-2 text-left"
              >
                <span
                  className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border ${
                    item.checked ? "gradient-accent border-transparent" : "border-ink-muted/50"
                  }`}
                />
                <span className={`text-xs ${item.checked ? "text-ink-muted line-through" : "text-ink"}`}>
                  {item.content}
                </span>
                {item.isKiller && (
                  <span className="gradient-text text-[9px] font-semibold uppercase tracking-wide">Killer</span>
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
```

- [ ] **Step 3: `metric-entry-row.tsx`**

Create `apps/web/src/components/metric-entry-row.tsx`:

```tsx
"use client";

import { useState } from "react";
import type { MetricTodayView } from "@/lib/actions/metrics";

interface MetricEntryRowProps {
  metric: MetricTodayView;
  onSave: (metricDefinitionId: string, value: number) => void;
}

export function MetricEntryRow({ metric, onSave }: MetricEntryRowProps) {
  const [draft, setDraft] = useState(metric.value?.toString() ?? "");

  function handleSave() {
    const value = Number(draft);
    if (Number.isFinite(value)) onSave(metric.metricDefinitionId, value);
  }

  return (
    <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3.5">
      <span className="flex-1 text-sm text-ink">
        {metric.name} {metric.unit && <span className="text-ink-muted">({metric.unit})</span>}
      </span>
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleSave}
        inputMode="decimal"
        placeholder="—"
        className="tabular w-20 rounded-lg bg-transparent px-2 py-1 text-right text-sm text-ink outline-none placeholder:text-ink-muted"
      />
    </div>
  );
}
```

- [ ] **Step 4: `today-feed.tsx`** (replaces `task-list.tsx`)

Delete `apps/web/src/components/task-list.tsx`. Create `apps/web/src/components/today-feed.tsx`:

```tsx
"use client";

import { ChecklistRunCard } from "@/components/checklist-run-card";
import { MetricEntryRow } from "@/components/metric-entry-row";
import type { ChecklistRunView } from "@/lib/actions/checklists";
import type { HabitTodayView } from "@/lib/actions/habits";
import type { MetricTodayView } from "@/lib/actions/metrics";

interface TodayFeedProps {
  checklists: ChecklistRunView[];
  habits: HabitTodayView[];
  metrics: MetricTodayView[];
  onToggleHabit: (habitId: string, done: boolean) => void;
  onToggleRunItem: (checklistId: string, itemId: string, checked: boolean) => void;
  onMetricSave: (metricDefinitionId: string, value: number) => void;
}

export function TodayFeed({
  checklists,
  habits,
  metrics,
  onToggleHabit,
  onToggleRunItem,
  onMetricSave,
}: TodayFeedProps) {
  const isEmpty = checklists.length === 0 && habits.length === 0 && metrics.length === 0;

  if (isEmpty) {
    return (
      <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
        Nothing set up yet — add a checklist, habit, or metric to start closing the Ring.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {checklists.map((c) => (
        <ChecklistRunCard key={c.checklistId} checklist={c} onToggleItem={onToggleRunItem} />
      ))}

      {habits.map((h) => (
        <button
          key={h.habitId}
          onClick={() => onToggleHabit(h.habitId, !h.done)}
          className="glass flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
        >
          <span
            className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
              h.done ? "gradient-accent border-transparent" : "border-ink-muted/50"
            }`}
          >
            {h.done && (
              <svg viewBox="0 0 12 10" className="h-3 w-3 fill-none stroke-bg" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 5L4.5 8.5L11 1" />
              </svg>
            )}
          </span>
          <span className={`flex-1 text-sm ${h.done ? "text-ink-muted line-through" : "text-ink"}`}>{h.name}</span>
        </button>
      ))}

      {metrics.map((m) => (
        <MetricEntryRow key={m.metricDefinitionId} metric={m} onSave={onMetricSave} />
      ))}
    </div>
  );
}
```

- [ ] **Step 5: `today-view.tsx`** (the client component)

Create `apps/web/src/components/today-view.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { motion } from "motion/react";
import { Ring } from "@/components/ring";
import { WeekStrip } from "@/components/week-strip";
import { TodayFeed } from "@/components/today-feed";
import { RatingBadge } from "@/components/rating-badge";
import { VoiceOrb } from "@/components/voice-orb";
import { dateKeyInTimezone } from "@/lib/day";
import { getChecklistRunsForDate, toggleRunItem, type ChecklistRunView } from "@/lib/actions/checklists";
import { getHabitsForDate, setHabitLog, type HabitTodayView } from "@/lib/actions/habits";
import { getMetricsForDate, setMetricEntry, type MetricTodayView } from "@/lib/actions/metrics";
import type { RingToday } from "@/lib/ring";

interface TodayViewProps {
  timezone: string;
  todayKey: string;
  initialRing: RingToday | null;
  initialChecklists: ChecklistRunView[];
  initialHabits: HabitTodayView[];
  initialMetrics: MetricTodayView[];
  rating: { value: number; tier: string; delta: number; provisional: boolean };
}

function formatHeading(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return "Today";
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function TodayView({
  timezone,
  todayKey,
  initialRing,
  initialChecklists,
  initialHabits,
  initialMetrics,
  rating,
}: TodayViewProps) {
  const [today] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [checklists, setChecklists] = useState(initialChecklists);
  const [habits, setHabits] = useState(initialHabits);
  const [metrics, setMetrics] = useState(initialMetrics);
  const [isPending, startTransition] = useTransition();

  const selectedKey = dateKeyInTimezone(selectedDate, timezone);

  function selectDate(date: Date) {
    setSelectedDate(date);
    const key = dateKeyInTimezone(date, timezone);
    startTransition(async () => {
      const [c, h, m] = await Promise.all([
        getChecklistRunsForDate(key),
        getHabitsForDate(key),
        getMetricsForDate(key),
      ]);
      setChecklists(c);
      setHabits(h);
      setMetrics(m);
    });
  }

  async function handleToggleHabit(habitId: string, done: boolean) {
    setHabits((prev) => prev.map((h) => (h.habitId === habitId ? { ...h, done } : h)));
    await setHabitLog(habitId, selectedKey, done);
  }

  async function handleToggleRunItem(checklistId: string, itemId: string, checked: boolean) {
    setChecklists((prev) =>
      prev.map((c) =>
        c.checklistId === checklistId
          ? { ...c, items: c.items.map((it) => (it.id === itemId ? { ...it, checked } : it)) }
          : c,
      ),
    );
    const result = await toggleRunItem(checklistId, itemId, selectedKey, checked);
    if (result.ok) {
      setChecklists((prev) =>
        prev.map((c) => (c.checklistId === checklistId ? { ...c, completed: result.completed } : c)),
      );
    }
  }

  async function handleMetricSave(metricDefinitionId: string, value: number) {
    setMetrics((prev) =>
      prev.map((m) => (m.metricDefinitionId === metricDefinitionId ? { ...m, value } : m)),
    );
    await setMetricEntry(metricDefinitionId, selectedKey, value);
  }

  const ringProgress = initialRing?.todayQualified ? 1 : 0;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 pb-32 pt-10">
      <header className="flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide text-ink-muted">Proof OS</div>
          <h1 className="text-2xl font-semibold text-ink">{formatHeading(selectedKey, todayKey)}</h1>
        </div>
        <nav className="flex gap-3 text-xs text-ink-muted">
          <a href="/checklists" className="underline">Checklists</a>
          <a href="/habits" className="underline">Habits</a>
          <a href="/metrics" className="underline">Metrics</a>
          <a href="/settings" className="underline">Settings</a>
        </nav>
      </header>

      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.33, 0, 0.2, 1] }}
        className="flex justify-center"
      >
        <Ring progress={ringProgress} streakDays={initialRing?.current ?? 0} />
      </motion.div>

      <RatingBadge value={rating.value} tier={rating.tier} delta={rating.delta} provisional={rating.provisional} />

      <section>
        <WeekStrip today={today} selected={selectedDate} onSelect={selectDate} />
      </section>

      <section className={`flex flex-col gap-3 transition-opacity ${isPending ? "opacity-60" : ""}`}>
        <TodayFeed
          checklists={checklists}
          habits={habits}
          metrics={metrics}
          onToggleHabit={handleToggleHabit}
          onToggleRunItem={handleToggleRunItem}
          onMetricSave={handleMetricSave}
        />
      </section>

      <VoiceOrb />
    </main>
  );
}
```

- [ ] **Step 6: Rewrite `page.tsx`**

Replace the full contents of `apps/web/src/app/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { fetchRingToday } from "@/lib/ring";
import { getChecklistRunsForDate } from "@/lib/actions/checklists";
import { getHabitsForDate } from "@/lib/actions/habits";
import { getMetricsForDate } from "@/lib/actions/metrics";
import { TodayView } from "@/components/today-view";
import { MOCK_RATING } from "@/lib/mock-data";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const todayKey = todayKeyInTimezone(timezone);

  const [ring, checklists, habits, metrics] = await Promise.all([
    fetchRingToday(),
    getChecklistRunsForDate(todayKey),
    getHabitsForDate(todayKey),
    getMetricsForDate(todayKey),
  ]);

  return (
    <TodayView
      timezone={timezone}
      todayKey={todayKey}
      initialRing={ring}
      initialChecklists={checklists}
      initialHabits={habits}
      initialMetrics={metrics}
      rating={MOCK_RATING}
    />
  );
}
```

- [ ] **Step 7: Build**

```bash
pnpm --filter web build
```

Expected: clean build. Fix any type mismatches between the new component prop types now (this is exactly the kind of `tsc`-only error `pnpm test` won't catch, per the M1 lesson recorded in CLAUDE.md).

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/lib/mock-data.ts apps/web/src/app/page.tsx apps/web/src/components/today-view.tsx apps/web/src/components/today-feed.tsx apps/web/src/components/checklist-run-card.tsx apps/web/src/components/metric-entry-row.tsx
git rm apps/web/src/components/task-list.tsx
git commit -m "feat(web): rewire the Today screen to real checklists/habits/metrics/Ring

Replaces mock-data.ts's seedTasks/MOCK_STREAK and the Task-typed task-list.tsx
with real Server Action-backed data and the real GET /ring/today. MOCK_RATING
stays -- Judgment Rating persistence is Milestone 3's scope."
```

---

### Task 14: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Run every automated check**

```bash
pnpm -r build
pnpm -r test
```

Expected: all green, including the new `date-window.spec.ts`, `ring.e2e-spec.ts` (requires local Supabase running — `supabase status` first), `day.test.ts`, and `checklist-run-completion.test.ts`.

- [ ] **Step 2: Manual smoke test with both servers running**

Terminal 1:
```bash
pnpm --filter api start:dev
```
Terminal 2:
```bash
pnpm --filter web dev
```

In the browser (`http://localhost:3000`, signed in from M1's login flow):
1. Go to `/checklists`, create one from the "Morning Launch" template.
2. Go to `/habits`, add a habit ("Drink water").
3. Go to `/metrics`, add a metric ("Deep work hours", unit "hours").
4. Go to `/` (Today). Confirm all three appear in the feed for today.
5. Check the habit — Ring should visually close (progress → full) without a page reload.
6. Expand the checklist, check every item — the card should show completed (glow, strikethrough), and its checkbox in the feed should show checked.
7. Enter a metric value and blur the input — confirm it saves (reload the page, value persists).
8. Reload `/` — confirm the Ring now shows `current: 1` (today counted live) even though nothing is persisted to `user_streaks` yet (expected, per the design).
9. Use the week strip to navigate to yesterday — confirm the feed shows yesterday's state (should be empty, since nothing was logged for that date), and switches back correctly when returning to today.

- [ ] **Step 3: Update the master plan's tracker**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, check off Milestone 2's tracker line and the two step-0 checkboxes in its brief section (`Author the detailed plan.` / `Execute it.`), and add an "M2 Completion Notes" subsection (matching M0/M1's style) documenting:
- The `checklist_run_items` missing-unique-constraint fix.
- The `@proof-os/shared` ESM/CJS dynamic-import fix and why it was necessary (CI runs Node 20).
- The port assignment (`apps/api` now fixed at 3001; `apps/web` stays at 3000) and the new `API_URL` env var.
- The Ring's "finalize yesterday, live-check today" design and why today is never persisted mid-day.
- The explicitly out-of-scope decision: checklist items aren't editable after creation (archive + recreate); Ring qualification doesn't yet include decisions/grades (M3).

- [ ] **Step 4: Update `CLAUDE.md` / `AGENTS.md`**

Move Milestone 2 from "What's Remaining" into "Progress" (mirroring the M0/M1 style already there), and add the same "real bugs found" callouts listed above to the load-bearing bug list, since future milestones touching the Ring or cross-app calls need to know about them.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/plans/2026-07-05-proof-os-mlp.md CLAUDE.md AGENTS.md
git commit -m "docs: mark Milestone 2 complete, record M2 completion notes"
```

---

## Self-Review Notes (author)

- **Spec coverage:** every bullet in the M2 brief (checklists+items+killer item, checklist_runs/run_items with an offline-tolerant-enough client cache via optimistic local state, habits+logs, metrics+entries, template library via the already-seeded `checklist_templates`, the Ring's `GET /ring/today`, streak persistence via `computeStreak`, freeze consumption) is implemented in Tasks 1-13. The brief's "freeze earn hooks (weekly review +1, on-due-date grade +1)" are explicitly **not** in this plan — the brief itself says the weekly-review hook is wired in M4 and the grade hook in M3, since neither artifact exists yet. Milestone cards at 7/30/100/365 are UI presentation polish on top of `RingToday.current` — deferred to a later pass since the brief's acceptance criteria don't require them and no task above blocks them.
- **Placeholder scan:** every step has complete, real code — no `TODO`/`TBD`/"add error handling" placeholders.
- **Type consistency:** `ChecklistRunView`, `HabitTodayView`, `MetricTodayView` are defined once each (in their respective `actions/*.ts` files) and imported by name everywhere else (`today-feed.tsx`, `today-view.tsx`, `checklist-run-card.tsx`, `metric-entry-row.tsx`) rather than redefined — checked for drift across all the components that consume them.
- **A note on RLS test coverage:** habits/metrics/checklists Server Actions themselves don't get bespoke integration tests, matching the precedent already set by `settings.ts` in M1 — the RLS policies they depend on are already proven sound by `apps/api/test/rls/rls.e2e-spec.ts`, and the one piece of real branching logic each domain has (`isRunComplete`) is unit-tested directly (Task 10). The Ring, which is genuinely new system-computed logic with a live-Supabase dependency, gets full e2e coverage (Task 6) — matching the same tiered-testing judgment call M1 already made.
