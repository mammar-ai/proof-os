# Milestone 5 Continuation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pick up the five items M5 explicitly deferred (CLAUDE.md's "What's Remaining"): the Receipts "trend crossing" rule, the checklist-completion-rate "personal record" variant, archetype-driven personalization, full onboarding resumability, and — the one CLAUDE.md marks *permanently* blocked rather than merely deferred — a real per-domain calibration breakdown, unblocked here with a deliberate schema change.

**Architecture:**
- Both new Receipts rule types extend the existing `apps/api/src/modules/receipts/stats.ts` (pure, unit-tested functions) + `receipts.service.ts` (the `evaluate()` loop, dedupe, monthly cap, insert) — no new module, no new delivery mechanism. Adding a second metric-level rule (trend crossing, alongside the existing new-90-day-max) surfaces a real, previously-latent bug: `alreadyFiredFor` dedupes by `(user, source_type, source_id, evidence_ref)` with no `kind` filter, so two different rule types that reference the same day's entry as evidence would silently suppress each other. This plan fixes that as part of Task 1, before it can actually bite.
- Archetype personalization splits into two independent, small pieces, because `users.archetype` is deliberately **free text**, not an enum (see its column comment in `proof-os-schema.sql`) — there are no stored "archetype IDs" to map from, only the six literal card strings a user might have clicked (or their own custom text). Checklist-template ranking therefore matches by exact string against the six known card copies (`apps/web/src/lib/archetype-personalization.ts`, a new pure function), falling back to no reordering for anything else — this is deliberately scoped down from "reorder anything," which the CLAUDE.md deferral note anticipated might not be defensible. AI tone variation is a smaller, more robust addition: it works for *any* archetype text (predefined or custom) since it's just prepended as free-text context to the drafting prompt, not matched against a fixed set.
- Onboarding resumability adds one nullable `users.onboarding_current_step` column, written by the client on every step transition and read as the *authoritative* resume signal when present — falling back to M5's existing derived-state heuristic (`resolveResumeStep`'s existing logic) for any account that started onboarding before this column existed.
- The domain breakdown is unblocked with a new nullable `decision_entries.domain` column (a small fixed set, since free text would defeat the aggregation this feature exists to do — unlike `archetype`, which is deliberately expressive), captured only on the manual decision-capture form (not onboarding's seed/live-wire/micro flows, which stay frictionless), and a new `decision_calibration_by_domain` view mirroring the shape of the existing `decision_calibration` view.

**Explicitly out of scope** (belongs to separate, already-identified milestones, untouched by this plan): M4 continuation (the AI-conducted interview UX for weekly review/decision capture, Week Card composition/export, scheduled insight mining, live-verifying the remaining 4 LLM adapters) and M6 — Notifications & Trust (the outbox worker, Verdict Drops, Comeback Protocol, export/delete). Neither is touched here, matching how M5's own plan stated its boundary relative to M4.

**Judgment calls this plan makes explicit** (each spec ambiguity M5 deferred on gets a concrete, stated resolution here rather than a silent guess):
1. **Trend crossing's "sustained 3 days"** = the crossing condition (trailing-7-day mean vs. trailing-90-day mean by ≥ 0.75σ) holds independently on each of the last 3 *calendar* days ending today, each with its own trailing windows computed as of that day — not 3 consecutive logged entries, not a single day's crossing treated as automatically sustained.
2. **Checklist monthly completion rate's denominator** = calendar days elapsed so far in the current month, from whichever is later of the month's start or the checklist's `created_at` date, through today. Numerator = distinct dates with a completed run in that same range.
3. **Archetype → template mapping**: exact-string match against the six predefined card copies only; one of the six ("I build the perfect system, then don't run it.") has no defensibly-best single template — its ranking entry is the templates' own default order, unchanged, documented as the explicit "no strong signal" case rather than a forced pick.
4. **Domain categories**: the experience doc does not specify a fixed domain set for this breakdown, so this plan proposes one: `work`, `financial`, `relationship`, `health`, `other`. `domain` is required on the manual decision-capture form (`/decisions/new`) going forward; onboarding-created decisions keep `domain = NULL` (shown as unclassified), since onboarding is meant to stay frictionless and its 1-3 decisions are a small fraction of the 50 needed to unlock the breakdown anyway. `domain` is added to the existing seal-immutability trigger (alongside `confidence_pct`/`expected_outcome`/`chosen_option`) — letting a user reclassify a decision's domain after grading would let them quietly move a loss out of a domain's average, which cuts against the same honesty principle the Integrity Constitution's other immutability rules protect, even though domain itself isn't a Law-numbered field.

**Tech Stack:** No new runtime dependencies. Pure TypeScript functions + Jest/Vitest unit tests (matching `stats.ts`/`decision-validation.ts`/`calibration-unlock.ts`'s existing style), 3 new Postgres migrations following this project's GRANT discipline, live e2e tests against the real local Supabase instance for anything schema/database-observable (matching `receipts.e2e-spec.ts`'s and `onboarding.e2e-spec.ts`'s conventions).

---

## File Structure

**apps/api (Receipts — trend crossing + checklist personal record):**
- Modify: `apps/api/src/modules/receipts/stats.ts`
- Modify: `apps/api/src/modules/receipts/stats.spec.ts`
- Modify: `apps/api/src/modules/receipts/receipts.service.ts`
- Modify: `apps/api/test/receipts.e2e-spec.ts`
- Create: `supabase/migrations/0009_receipts_checklist_source_type.sql`

**apps/api (AI tone variation):**
- Create: `apps/api/src/modules/ai/checklist-draft-prompt.ts`
- Create: `apps/api/src/modules/ai/checklist-draft-prompt.spec.ts`
- Modify: `apps/api/src/modules/ai/checklist-draft.service.ts`

**apps/web (archetype → template ranking):**
- Create: `apps/web/src/lib/archetype-personalization.ts`
- Create: `apps/web/test/archetype-personalization.test.ts`
- Modify: `apps/web/src/app/checklists/page.tsx`

**apps/web (onboarding resumability):**
- Create: `supabase/migrations/0010_onboarding_current_step.sql`
- Modify: `proof-os-schema.sql`
- Modify: `apps/web/src/lib/onboarding-validation.ts`
- Modify: `apps/web/test/onboarding-validation.test.ts`
- Modify: `apps/web/src/lib/actions/onboarding.ts`
- Modify: `apps/web/src/components/onboarding/onboarding-flow.tsx`

**apps/web + supabase (domain breakdown):**
- Create: `supabase/migrations/0011_decision_domain.sql`
- Modify: `proof-os-schema.sql`
- Modify: `apps/web/src/lib/decision-validation.ts`
- Modify: `apps/web/test/decision-validation.test.ts`
- Modify: `apps/web/src/lib/actions/decisions.ts`
- Modify: `apps/web/src/components/decision-capture-form.tsx`
- Modify: `apps/web/src/components/domain-breakdown.tsx`
- Modify: `apps/web/src/app/judgment/page.tsx`

**Docs (final):**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

---

### Task 1: Receipts — trend crossing rule

**Files:**
- Modify: `apps/api/src/modules/receipts/stats.ts`
- Modify: `apps/api/src/modules/receipts/stats.spec.ts`
- Modify: `apps/api/src/modules/receipts/receipts.service.ts`
- Modify: `apps/api/test/receipts.e2e-spec.ts`

**Context:** Read all four files in full first. `stats.ts` currently exports `stdev`, `detectsNewMax`, `longestRun`. `receipts.service.ts`'s `evaluate()` has two loops (metrics for new-max, habits for personal-record) sharing three private helpers: `alreadyFiredFor`, `underMonthlyCap`, `insertReceipt`. Adding a *second* metric-level rule means a metric could now fire both new-max and trend-crossing referencing the *same* day's entry as evidence — `alreadyFiredFor` currently has no `kind` filter, so once trend-crossing exists, a new-max receipt firing today would cause `alreadyFiredFor` to also (wrongly) report trend-crossing as "already fired" for that same entry, and vice versa. This step fixes that as part of adding the second rule, not as an afterthought.

- [x] **Step 1: Write the failing unit tests for `detectsTrendCrossing`**

Modify `apps/api/src/modules/receipts/stats.spec.ts` — add at the end of the file:

```ts
import { detectsTrendCrossing } from './stats';

function makeEntries(count: number, value: number, startDaysAgo: number, asOfIso = '2026-04-01T00:00:00Z') {
  const out: { date: string; value: number }[] = [];
  for (let i = 0; i < count; i++) {
    const daysAgo = startDaysAgo - i;
    const d = new Date(asOfIso);
    d.setUTCDate(d.getUTCDate() - daysAgo);
    out.push({ date: d.toISOString().slice(0, 10), value });
  }
  return out;
}

describe('detectsTrendCrossing', () => {
  const asOf = '2026-04-01';

  it('fires when the trailing 7-day mean sustains a >= 0.75 sigma crossing above the trailing 90-day mean for 3 days', () => {
    const baseline = makeEntries(80, 10, 89); // days -89..-10, value 10
    const elevated = makeEntries(10, 20, 9); // days -9..0, value 20 -- a large, unambiguous jump
    expect(detectsTrendCrossing([...baseline, ...elevated], asOf)).toBe(true);
  });

  it('does not fire when the elevation only lasts 1 day (not sustained 3)', () => {
    const baseline = makeEntries(89, 10, 89); // days -89..-1
    const elevated = makeEntries(1, 20, 0); // just today
    expect(detectsTrendCrossing([...baseline, ...elevated], asOf)).toBe(false);
  });

  it('does not fire on a flat series with no real elevation', () => {
    const flat = makeEntries(90, 10, 89);
    expect(detectsTrendCrossing(flat, asOf)).toBe(false);
  });

  it('does not fire with fewer than 10 entries in the trailing 90-day window', () => {
    const sparse = makeEntries(5, 20, 4);
    expect(detectsTrendCrossing(sparse, asOf)).toBe(false);
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/api && pnpm test -- stats.spec` (or `corepack pnpm test -- stats.spec`)
Expected: FAIL — `detectsTrendCrossing` is not exported from `./stats`.

- [x] **Step 3: Implement `detectsTrendCrossing` in `stats.ts`**

Modify `apps/api/src/modules/receipts/stats.ts` — add at the end of the file:

```ts
const TREND_MIN_ENTRIES = 10;
const TREND_SIGMA_MULTIPLIER = 0.75;
export const TREND_SUSTAIN_DAYS = 3;

function daysBetween(a: string, b: string): number {
  return (new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;
}

function windowMean(entries: { date: string; value: number }[], asOf: string, windowDays: number): number | null {
  const inWindow = entries.filter((e) => {
    const age = daysBetween(asOf, e.date);
    return age >= 0 && age < windowDays;
  });
  if (inWindow.length === 0) return null;
  return inWindow.reduce((sum, e) => sum + e.value, 0) / inWindow.length;
}

function crossesOnDay(entries: { date: string; value: number }[], asOf: string): boolean {
  const window90 = entries.filter((e) => {
    const age = daysBetween(asOf, e.date);
    return age >= 0 && age < 90;
  });
  if (window90.length < TREND_MIN_ENTRIES) return false;

  const mean7 = windowMean(entries, asOf, 7);
  if (mean7 === null) return false;

  const values90 = window90.map((e) => e.value);
  const mean90 = values90.reduce((a, b) => a + b, 0) / values90.length;
  const sigma90 = stdev(values90);

  return mean7 > mean90 + TREND_SIGMA_MULTIPLIER * sigma90;
}

/**
 * Receipts rule: "trend crossing" (experience doc S5.4): trailing 7-day mean
 * crosses above the trailing 90-day mean by >= 0.75 sigma, "sustained 3
 * days".
 *
 * JUDGMENT CALL (the spec is ambiguous here, resolved explicitly): "sustained
 * 3 days" means the crossing condition holds independently on each of the
 * last 3 CALENDAR days ending on `asOf` (asOf, asOf-1, asOf-2), each with its
 * own trailing-7-day and trailing-90-day windows computed as of that day --
 * not "3 consecutive logged entries" (which could span far more or fewer
 * than 3 calendar days for sparse data) and not a single day's crossing
 * treated as automatically sustained. Both windows overlap (the 7-day window
 * is a subset of the 90-day one) -- standard moving-average-crossover
 * semantics, matching the spec's literal wording.
 *
 * `entries` are {date: "YYYY-MM-DD", value}, any order (windowed internally
 * by date, not position). Requires >= 10 entries within the trailing 90 days
 * as of each checked day (matching detectsNewMax's floor).
 */
export function detectsTrendCrossing(entries: { date: string; value: number }[], asOf: string): boolean {
  for (let i = 0; i < TREND_SUSTAIN_DAYS; i++) {
    const day = new Date(asOf);
    day.setUTCDate(day.getUTCDate() - i);
    const dayKey = day.toISOString().slice(0, 10);
    if (!crossesOnDay(entries, dayKey)) return false;
  }
  return true;
}
```

- [x] **Step 4: Run the unit tests to verify they pass**

Run: `cd apps/api && pnpm test -- stats.spec`
Expected: PASS (all `stats.spec.ts` tests, including the 4 new ones).

- [x] **Step 5: Fix `alreadyFiredFor` to be kind-scoped**

Modify `apps/api/src/modules/receipts/receipts.service.ts` — change the `alreadyFiredFor` method's signature and query:

```ts
  private async alreadyFiredFor(
    userId: string,
    kind: string,
    sourceType: 'metric' | 'habit' | 'checklist',
    sourceId: string,
    evidenceRef: { type: string; id: string },
  ): Promise<boolean> {
    // supabase-js's `.contains()` serializes a *JS array* argument using
    // Postgres native-array literal syntax (`{el1,el2}`), which is correct
    // for `text[]`/`int[]` columns but wrong for a `jsonb` column storing a
    // JSON array -- `[evidenceRef].join(',')` would stringify the object via
    // `.toString()` into the literal text "[object Object]", which Postgres
    // then rejects as invalid JSON (error 22P02). Passing the value as an
    // already-serialized JSON *string* instead hits `.contains()`'s string
    // branch, which passes it through untouched and produces valid `cs.`
    // JSON-containment syntax. Confirmed against the live local Supabase
    // instance that the array form errors and is silently swallowed here
    // (leaving `alreadyFiredFor` always returning false), while this string
    // form works.
    //
    // `kind` is now part of the match: adding a second metric-level rule
    // (trend crossing, alongside new-90-day-max) means two different rule
    // types can reference the SAME day's entry as evidence -- without a
    // `kind` filter, one rule firing would make `alreadyFiredFor` wrongly
    // report the OTHER rule as already-fired too, since both would match on
    // (user, source_type, source_id, evidence_ref) alone.
    const { data, error } = await this.supabase.client
      .from('receipts')
      .select('id')
      .eq('user_id', userId)
      .eq('kind', kind)
      .eq('source_type', sourceType)
      .eq('source_id', sourceId)
      .contains('evidence_refs', JSON.stringify([evidenceRef]))
      .limit(1);
    if (error) throw new Error(`alreadyFiredFor query failed: ${error.message}`);
    return (data?.length ?? 0) > 0;
  }
```

Update the two existing call sites in the same file's `evaluate()` method — the new-max loop's call:

```ts
      const alreadyFired = await this.alreadyFiredFor(userId, '90_day_max', 'metric', metric.id, {
        type: 'metric_entry',
        id: latest.id,
      });
```

and the habit personal-record loop's call:

```ts
      const alreadyFired = await this.alreadyFiredFor(userId, 'personal_record', 'habit', habit.id, {
        type: 'habit_log',
        id: lastLog.id,
      });
```

Also widen `underMonthlyCap`'s `sourceType` parameter type to match (it stays kind-agnostic on purpose — "≥2 receipts per metric per month" is a per-metric cap across all rule types combined, not per rule type, per the experience doc's plain wording):

```ts
  private async underMonthlyCap(
    userId: string,
    sourceType: 'metric' | 'habit' | 'checklist',
    sourceId: string,
    now: Date,
  ): Promise<boolean> {
```

And `insertReceipt`'s `sourceType` parameter type:

```ts
  private async insertReceipt(
    userId: string,
    input: {
      kind: string;
      headline: string;
      mathDetail: string;
      evidenceRefs: { type: string; id: string }[];
      sourceType: 'metric' | 'habit' | 'checklist';
      sourceId: string;
    },
  ): Promise<ReceiptRecord> {
```

- [x] **Step 6: Wire `detectsTrendCrossing` into `evaluate()`**

Modify `apps/api/src/modules/receipts/receipts.service.ts` — update the import line:

```ts
import { detectsNewMax, longestRun, detectsTrendCrossing, TREND_SUSTAIN_DAYS } from './stats';
```

Inside the existing `for (const metric of metrics ?? [])` loop, after the existing new-90-day-max block (after its closing `}` but still inside the `for` loop), add:

```ts
      // Trend crossing needs an extra (TREND_SUSTAIN_DAYS - 1) days of
      // history beyond the 90-day window, since the sustain check
      // independently computes a full trailing-90-day window ending on each
      // of the last 3 days -- reusing the new-max query's narrower window
      // would silently truncate the 2 earlier days' 90-day baselines.
      const { data: trendEntries } = await client
        .from('metric_entries')
        .select('id, entry_date, value')
        .eq('metric_definition_id', metric.id)
        .gte('entry_date', daysAgoIso(now, WINDOW_DAYS + TREND_SUSTAIN_DAYS - 1))
        .order('entry_date', { ascending: true });

      if (trendEntries && trendEntries.length > 0) {
        const latestTrendEntry = trendEntries[trendEntries.length - 1];
        if (latestTrendEntry.entry_date === today) {
          const points = trendEntries.map((e) => ({ date: e.entry_date, value: Number(e.value) }));
          if (detectsTrendCrossing(points, today)) {
            const alreadyFiredTrend = await this.alreadyFiredFor(userId, 'trend_crossing', 'metric', metric.id, {
              type: 'metric_entry',
              id: latestTrendEntry.id,
            });
            if (!alreadyFiredTrend) {
              const withinCapTrend = await this.underMonthlyCap(userId, 'metric', metric.id, now);
              if (withinCapTrend) {
                const trendReceipt = await this.insertReceipt(userId, {
                  kind: 'trend_crossing',
                  headline: `${metric.name}: trending up`,
                  mathDetail: `Trailing 7-day average has been running hot above your 90-day baseline for 3 days running`,
                  evidenceRefs: [{ type: 'metric_entry', id: latestTrendEntry.id }],
                  sourceType: 'metric',
                  sourceId: metric.id,
                });
                fired.push(trendReceipt);
              }
            }
          }
        }
      }
```

- [x] **Step 7: Write the failing e2e test**

Modify `apps/api/test/receipts.e2e-spec.ts` — add a new test inside the existing `describe` block:

```ts
  it('fires a trend-crossing receipt when a metric sustains a genuine 3-day upward crossing', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-trend-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Deep work hours', unit: 'hours' })
      .select('id')
      .single();

    // 80 baseline days at 10, then 10 elevated days at 20 -- ending today.
    // Mirrors stats.spec.ts's unit-tested scenario, run here against the
    // real evaluate() endpoint and real Postgres rows.
    for (let i = 0; i < 80; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(89 - i),
        value: 10,
      });
    }
    for (let i = 0; i < 10; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(9 - i),
        value: 20,
      });
    }

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    const trendReceipt = res.body.find((r: { kind: string }) => r.kind === 'trend_crossing');
    expect(trendReceipt).toBeTruthy();
    expect(trendReceipt.evidenceRefs).toHaveLength(1);
    expect(trendReceipt.evidenceRefs[0].type).toBe('metric_entry');
  });

  it('does not confuse a trend-crossing receipt with a new-max receipt on the same metric (kind-scoped dedupe)', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-both-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Sales calls', unit: 'count' })
      .select('id')
      .single();

    // A genuine new-max AND a genuine sustained trend crossing on the same
    // today's entry: 80 flat days at 10, then 10 days rising sharply so the
    // very latest entry both beats the prior max AND sustains a 3-day
    // trend crossing.
    for (let i = 0; i < 80; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(89 - i),
        value: 10,
      });
    }
    for (let i = 0; i < 10; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(9 - i),
        value: 25 + i, // strictly increasing, so today's entry is also the all-time max
      });
    }

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    const kinds = res.body.map((r: { kind: string }) => r.kind).sort();
    // Both rules fire independently on the same day's entry -- neither
    // wrongly suppresses the other via alreadyFiredFor's dedupe.
    expect(kinds).toEqual(['90_day_max', 'trend_crossing']);
  });
```

- [x] **Step 8: Run it to verify it fails, then implement is already done — verify it passes**

Run: `cd apps/api && pnpm test:e2e -- receipts.e2e-spec`
Expected: PASS — Step 6 already implemented the wiring, so this should go straight to green (this is the one step in this task where implementation preceded the e2e test, since the e2e test exercises the already-unit-tested pure function through the full stack; if it fails, debug against the unit-tested `detectsTrendCrossing` behavior first before assuming the wiring is wrong).

- [x] **Step 9: Run the full apps/api suite to confirm nothing else broke**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all existing suites still green, including the pre-existing Receipts tests (which never fire trend_crossing and so are unaffected by this addition).

- [x] **Step 10: Commit**

```bash
git add apps/api/src/modules/receipts/stats.ts apps/api/src/modules/receipts/stats.spec.ts apps/api/src/modules/receipts/receipts.service.ts apps/api/test/receipts.e2e-spec.ts
git commit -m "feat(api): add the Receipts trend-crossing rule and fix a latent kind-scoping gap in alreadyFiredFor"
```

---

### Task 2: Receipts — checklist monthly completion rate personal record

**Files:**
- Create: `supabase/migrations/0009_receipts_checklist_source_type.sql`
- Modify: `proof-os-schema.sql`
- Modify: `apps/api/src/modules/receipts/stats.ts`
- Modify: `apps/api/src/modules/receipts/stats.spec.ts`
- Modify: `apps/api/src/modules/receipts/receipts.service.ts`
- Modify: `apps/api/test/receipts.e2e-spec.ts`

**Context:** `receipts.source_type` has a `CHECK (source_type IN ('metric','habit'))` constraint — this rule type's source is a checklist, so the constraint needs widening first (a real schema change, not just an app-layer type widening). Read `checklist_runs`' table definition in `proof-os-schema.sql` (search `CREATE TABLE checklist_runs`) first: one row per `(checklist_id, run_date)`, `completed_at` non-null means completed.

- [x] **Step 1: Migration — widen `receipts.source_type`**

Create `supabase/migrations/0009_receipts_checklist_source_type.sql`:

```sql
-- ============================================================================
-- Migration 0009: widen receipts.source_type to include 'checklist'
--   - Milestone 5 continuation adds the checklist-monthly-completion-rate
--     personal-record rule type (experience doc S5.4's second personal-record
--     instance); its source is a checklist, not a metric or habit.
-- ============================================================================

ALTER TABLE receipts DROP CONSTRAINT receipts_source_type_check;
ALTER TABLE receipts ADD CONSTRAINT receipts_source_type_check
  CHECK (source_type IN ('metric', 'habit', 'checklist'));
```

- [x] **Step 2: Apply it to the running local Supabase instance**

Run: `psql postgresql://postgres:postgres@127.0.0.1:54332/postgres -f supabase/migrations/0009_receipts_checklist_source_type.sql`
Expected: `ALTER TABLE` printed twice, no errors. (Check `supabase/config.toml` for the exact local port if `54332` has drifted — CLAUDE.md notes ports are shifted +10 on this machine.)

- [x] **Step 3: Fold the same change into the canonical schema file**

In `proof-os-schema.sql`, find `source_type TEXT CHECK (source_type IN ('metric','habit'))` and change it to:

```sql
  source_type TEXT CHECK (source_type IN ('metric','habit','checklist')),
```

- [x] **Step 4: Write the failing unit tests for `monthlyCompletionRate` and `detectsChecklistPersonalRecord`**

Modify `apps/api/src/modules/receipts/stats.spec.ts` — add at the end:

```ts
import { monthlyCompletionRate, detectsChecklistPersonalRecord } from './stats';

describe('monthlyCompletionRate', () => {
  it('computes numerator/denominator over calendar days elapsed so far in the month', () => {
    // Month starts 2026-03-01, checklist created 2026-03-01, 10 days elapsed
    // (asOf 2026-03-10), 6 of those days completed.
    const completed = ['2026-03-01', '2026-03-03', '2026-03-04', '2026-03-06', '2026-03-08', '2026-03-10'];
    const rate = monthlyCompletionRate(completed, '2026-03-01', '2026-03-01', '2026-03-10');
    expect(rate).toBeCloseTo(60, 5); // 6/10 * 100
  });

  it('starts the range at the checklist creation date when created mid-month', () => {
    // Checklist created 2026-03-05 (mid-month) -- days before that don't
    // count against the denominator even though the month started earlier.
    const completed = ['2026-03-05', '2026-03-06', '2026-03-07'];
    const rate = monthlyCompletionRate(completed, '2026-03-01', '2026-03-05', '2026-03-07');
    expect(rate).toBeCloseTo(100, 5); // 3/3 (days 5,6,7) * 100
  });

  it('ignores completions outside the given month range', () => {
    const completed = ['2026-02-28', '2026-03-01', '2026-03-02'];
    const rate = monthlyCompletionRate(completed, '2026-03-01', '2026-01-01', '2026-03-02');
    expect(rate).toBeCloseTo(100, 5); // 2/2 (Mar 1-2 only; Feb 28 excluded)
  });
});

describe('detectsChecklistPersonalRecord', () => {
  it('fires when this month\'s rate-so-far beats every prior complete month, with >= 30 days of history', () => {
    const created = '2026-01-01';
    const today = '2026-03-10'; // 68 days old -- clears the 30-day floor
    // January (31 days): completed 10 days -> ~32%.
    // February (28 days): completed 14 days -> 50%.
    // March so far (10 days elapsed): completed 9 days -> 90% -- a new record.
    const jan = Array.from({ length: 10 }, (_, i) => `2026-01-${String(i * 3 + 1).padStart(2, '0')}`);
    const feb = Array.from({ length: 14 }, (_, i) => `2026-02-${String(i * 2 + 1).padStart(2, '0')}`);
    const mar = Array.from({ length: 9 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`);
    const result = detectsChecklistPersonalRecord([...jan, ...feb, ...mar], created, today);
    expect(result.isRecord).toBe(true);
    expect(result.currentRate).toBeGreaterThan(result.priorBestRate);
  });

  it('does not fire with fewer than 30 days of history', () => {
    const created = '2026-03-01';
    const today = '2026-03-10'; // only 9 days old
    const result = detectsChecklistPersonalRecord(['2026-03-01', '2026-03-02'], created, today);
    expect(result.isRecord).toBe(false);
  });

  it('does not fire when this month is not actually better than the best prior month', () => {
    const created = '2026-01-01';
    const today = '2026-03-10';
    const jan = Array.from({ length: 25 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`); // ~81%
    const mar = ['2026-03-01', '2026-03-02']; // 2/10 = 20%, far below January
    const result = detectsChecklistPersonalRecord([...jan, ...mar], created, today);
    expect(result.isRecord).toBe(false);
  });
});
```

- [x] **Step 5: Run to verify it fails**

Run: `cd apps/api && pnpm test -- stats.spec`
Expected: FAIL — `monthlyCompletionRate`/`detectsChecklistPersonalRecord` not exported.

- [x] **Step 6: Implement both functions in `stats.ts`**

Modify `apps/api/src/modules/receipts/stats.ts` — add at the end:

```ts
function lastDayOfMonth(monthStartKey: string): string {
  const d = new Date(monthStartKey);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0); // day 0 of next month = last day of this month
  return d.toISOString().slice(0, 10);
}

/**
 * Calendar-day completion rate for one calendar month.
 *
 * JUDGMENT CALL (the spec is ambiguous here, resolved explicitly): the
 * denominator is calendar days elapsed so far in the month, counted from
 * whichever is LATER of (a) the month's first day or (b) the checklist's
 * created_at date, through `asOfKey` (inclusive, clamped to the month's last
 * day for a fully-elapsed past month). A checklist created mid-month isn't
 * penalized for days before it existed; an in-progress month is judged on
 * days elapsed so far, not the full month length (which would make every
 * in-progress month look artificially low). The numerator is the count of
 * distinct completed run dates falling in that same range.
 */
export function monthlyCompletionRate(
  completedRunDates: string[],
  monthStartKey: string,
  checklistCreatedAtKey: string,
  asOfKey: string,
): number {
  const rangeStart = checklistCreatedAtKey > monthStartKey ? checklistCreatedAtKey : monthStartKey;
  const monthEndKey = lastDayOfMonth(monthStartKey);
  const rangeEndKey = asOfKey < monthEndKey ? asOfKey : monthEndKey;

  const denominatorDays = Math.floor(daysBetween(rangeEndKey, rangeStart)) + 1;
  if (denominatorDays <= 0) return 0;

  const numerator = completedRunDates.filter((d) => d >= rangeStart && d <= rangeEndKey).length;
  return (numerator / denominatorDays) * 100;
}

export interface ChecklistPersonalRecordResult {
  isRecord: boolean;
  currentRate: number;
  priorBestRate: number;
}

const CHECKLIST_PERSONAL_RECORD_MIN_HISTORY_DAYS = 30;

/**
 * Receipts rule: "personal record" for checklist monthly completion rate
 * (experience doc S5.4's second personal-record instance -- the other,
 * habit run length, already exists as `longestRun`). Fires when this
 * month's completion rate SO FAR exceeds the best completion rate of every
 * prior complete calendar month since the checklist's creation. Requires
 * >= 30 days of checklist history, matching the habit variant's floor.
 */
export function detectsChecklistPersonalRecord(
  completedRunDates: string[],
  checklistCreatedAtKey: string,
  todayKey: string,
): ChecklistPersonalRecordResult {
  const ageDays = Math.floor(daysBetween(todayKey, checklistCreatedAtKey));
  if (ageDays < CHECKLIST_PERSONAL_RECORD_MIN_HISTORY_DAYS) {
    return { isRecord: false, currentRate: 0, priorBestRate: 0 };
  }

  const currentMonthStart = todayKey.slice(0, 7) + '-01';
  const currentRate = monthlyCompletionRate(completedRunDates, currentMonthStart, checklistCreatedAtKey, todayKey);

  let priorBestRate = 0;
  let cursor = checklistCreatedAtKey.slice(0, 7) + '-01';
  while (cursor < currentMonthStart) {
    const cursorMonthEnd = lastDayOfMonth(cursor);
    const rate = monthlyCompletionRate(completedRunDates, cursor, checklistCreatedAtKey, cursorMonthEnd);
    priorBestRate = Math.max(priorBestRate, rate);

    const next = new Date(cursor);
    next.setUTCMonth(next.getUTCMonth() + 1);
    cursor = next.toISOString().slice(0, 10);
  }

  return { isRecord: currentRate > priorBestRate, currentRate, priorBestRate };
}
```

- [x] **Step 7: Run the unit tests to verify they pass**

Run: `cd apps/api && pnpm test -- stats.spec`
Expected: PASS (all `stats.spec.ts` tests).

- [x] **Step 8: Wire into `evaluate()`**

Modify `apps/api/src/modules/receipts/receipts.service.ts` — update the import:

```ts
import {
  detectsNewMax,
  longestRun,
  detectsTrendCrossing,
  TREND_SUSTAIN_DAYS,
  detectsChecklistPersonalRecord,
} from './stats';
```

After the existing habit loop (`for (const habit of habits ?? []) { ... }`), add a new loop:

```ts
    const { data: checklists } = await client
      .from('checklists')
      .select('id, name, created_at')
      .eq('user_id', userId)
      .eq('is_archived', false);

    for (const checklist of checklists ?? []) {
      const { data: runs } = await client
        .from('checklist_runs')
        .select('id, run_date, completed_at')
        .eq('checklist_id', checklist.id)
        .not('completed_at', 'is', null)
        .order('run_date', { ascending: true });
      if (!runs || runs.length === 0) continue;

      const lastRun = runs[runs.length - 1];
      if (lastRun.run_date !== today) continue; // no new completion today -- the rate hasn't changed since it last fired

      const completedDates = runs.map((r) => r.run_date);
      const createdAtKey = String(checklist.created_at).slice(0, 10);
      const result = detectsChecklistPersonalRecord(completedDates, createdAtKey, today);
      if (!result.isRecord) continue;

      const alreadyFiredChecklist = await this.alreadyFiredFor(userId, 'checklist_personal_record', 'checklist', checklist.id, {
        type: 'checklist_run',
        id: lastRun.id,
      });
      if (alreadyFiredChecklist) continue;

      const withinCapChecklist = await this.underMonthlyCap(userId, 'checklist', checklist.id, now);
      if (!withinCapChecklist) continue;

      const checklistReceipt = await this.insertReceipt(userId, {
        kind: 'checklist_personal_record',
        headline: `${checklist.name}: best completion rate yet`,
        mathDetail: `${result.currentRate.toFixed(0)}% this month, beating the previous best of ${result.priorBestRate.toFixed(0)}%`,
        evidenceRefs: [{ type: 'checklist_run', id: lastRun.id }],
        sourceType: 'checklist',
        sourceId: checklist.id,
      });
      fired.push(checklistReceipt);
    }
```

- [x] **Step 9: Write the failing e2e test**

Modify `apps/api/test/receipts.e2e-spec.ts` — add:

```ts
  it('fires a checklist personal-record receipt when this month\'s completion rate beats every prior month', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-checklist-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const createdAt = new Date();
    createdAt.setDate(createdAt.getDate() - 65); // well past the 30-day floor

    const { data: checklist } = await admin
      .from('checklists')
      .insert({
        user_id: userId,
        name: 'Morning Launch',
        checklist_type: 'read_do',
        created_at: createdAt.toISOString(),
      })
      .select('id')
      .single();

    // 2 prior complete months, both with a modest completion rate.
    for (let m = 2; m >= 1; m--) {
      const monthDate = new Date();
      monthDate.setMonth(monthDate.getMonth() - m);
      for (let d = 1; d <= 10; d++) {
        const runDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), d);
        await admin.from('checklist_runs').insert({
          checklist_id: checklist!.id,
          user_id: userId,
          run_date: runDate.toISOString().slice(0, 10),
          completed_at: runDate.toISOString(),
        });
      }
    }

    // This month so far: complete every day up to and including today.
    const now = new Date();
    for (let d = 1; d <= now.getDate(); d++) {
      const runDate = new Date(now.getFullYear(), now.getMonth(), d);
      await admin.from('checklist_runs').insert({
        checklist_id: checklist!.id,
        user_id: userId,
        run_date: runDate.toISOString().slice(0, 10),
        completed_at: runDate.toISOString(),
      });
    }

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    const checklistReceipt = res.body.find((r: { kind: string }) => r.kind === 'checklist_personal_record');
    expect(checklistReceipt).toBeTruthy();
    expect(checklistReceipt.evidenceRefs[0].type).toBe('checklist_run');
  });
```

- [x] **Step 10: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- receipts.e2e-spec`
Expected: PASS.

- [x] **Step 11: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green.

- [x] **Step 12: Commit**

```bash
git add supabase/migrations/0009_receipts_checklist_source_type.sql proof-os-schema.sql apps/api/src/modules/receipts/stats.ts apps/api/src/modules/receipts/stats.spec.ts apps/api/src/modules/receipts/receipts.service.ts apps/api/test/receipts.e2e-spec.ts
git commit -m "feat(api): add the Receipts checklist-monthly-completion personal-record rule"
```

---

### Task 3: Archetype → checklist template ranking

**Files:**
- Create: `apps/web/src/lib/archetype-personalization.ts`
- Create: `apps/web/test/archetype-personalization.test.ts`
- Modify: `apps/web/src/app/checklists/page.tsx`

**Context:** Read `apps/web/src/components/onboarding/step-archetype.tsx` first — the six `CARDS` entries' `copy` strings ARE the effective archetype identifiers today (`pick(card.copy)` sends the literal copy text; free-text custom entries go through the same `setArchetype` call). `users.archetype` is deliberately free text (see its column comment in `proof-os-schema.sql`), so this maps by exact string match against those six known copies, not a stored slug. Read `proof-os-schema.sql`'s `checklist_templates` seed data (search `INSERT INTO checklist_templates`) for the four real slugs: `morning-launch`, `pre-ship`, `weekly-shutdown`, `pre-decision`.

- [x] **Step 1: Write the failing tests**

Create `apps/web/test/archetype-personalization.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { ARCHETYPE_TEMPLATE_RANKING, rankTemplatesForArchetype } from "../src/lib/archetype-personalization";

const TEMPLATES = [
  { slug: "morning-launch", name: "Morning Launch" },
  { slug: "pre-ship", name: "Pre-Ship" },
  { slug: "weekly-shutdown", name: "Weekly Shutdown" },
  { slug: "pre-decision", name: "Pre-Decision" },
];

describe("rankTemplatesForArchetype", () => {
  it("reorders templates to match a known archetype's ranking", () => {
    const archetype = "I'm confident in the room and wrong in the postmortem.";
    const ranked = rankTemplatesForArchetype(TEMPLATES, archetype);
    expect(ranked[0].slug).toBe(ARCHETYPE_TEMPLATE_RANKING[archetype][0]);
    expect(ranked.map((t) => t.slug).sort()).toEqual(TEMPLATES.map((t) => t.slug).sort());
  });

  it("returns templates unchanged for a custom free-text archetype with no match", () => {
    const ranked = rankTemplatesForArchetype(TEMPLATES, "I just wing it and hope for the best.");
    expect(ranked).toEqual(TEMPLATES);
  });

  it("returns templates unchanged when archetype is null", () => {
    const ranked = rankTemplatesForArchetype(TEMPLATES, null);
    expect(ranked).toEqual(TEMPLATES);
  });

  it("appends any template not named in a ranking, preserving its relative order", () => {
    const withExtra = [...TEMPLATES, { slug: "future-template", name: "Future" }];
    const archetype = "I start strong and fade by week 3.";
    const ranked = rankTemplatesForArchetype(withExtra, archetype);
    expect(ranked[ranked.length - 1].slug).toBe("future-template");
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/web && pnpm test -- archetype-personalization` (or `corepack pnpm test -- archetype-personalization`)
Expected: FAIL — module not found.

- [x] **Step 3: Implement**

Create `apps/web/src/lib/archetype-personalization.ts`:

```ts
/**
 * Maps each of the 6 predefined "Pick Your Proof" archetype cards
 * (apps/web/src/components/onboarding/step-archetype.tsx's CARDS) to a
 * ranked ordering of the 4 seeded checklist template slugs, most-relevant
 * first. A free-text (custom, non-matching) archetype gets no reordering --
 * see rankTemplatesForArchetype below.
 *
 * JUDGMENT CALL: the six cards and four templates were never designed as a
 * 1:1 mapping (see CLAUDE.md's M5 deferral note), and users.archetype is
 * deliberately free text, not an enum (see the users.archetype column
 * comment in proof-os-schema.sql) -- so this maps by exact string match
 * against the six known predefined card strings below, not a stored
 * slug/id. "I build the perfect system, then don't run it." has no single
 * best-fit template -- its problem is follow-through on ANY checklist, not a
 * particular one -- so its entry is the templates' own default sort_order
 * (morning-launch, pre-ship, weekly-shutdown, pre-decision), unchanged: the
 * explicit "no strong signal" case, not a forced pick.
 */
export const ARCHETYPE_TEMPLATE_RANKING: Record<string, string[]> = {
  "I start strong and fade by week 3.": [
    "morning-launch",
    "weekly-shutdown",
    "pre-ship",
    "pre-decision",
  ],
  "I trust my gut, but I've never checked its batting average.": [
    "pre-decision",
    "morning-launch",
    "pre-ship",
    "weekly-shutdown",
  ],
  "I build the perfect system, then don't run it.": [
    "morning-launch",
    "pre-ship",
    "weekly-shutdown",
    "pre-decision",
  ],
  "I say yes to everything and lose the week.": [
    "morning-launch",
    "weekly-shutdown",
    "pre-decision",
    "pre-ship",
  ],
  "I'm confident in the room and wrong in the postmortem.": [
    "pre-decision",
    "morning-launch",
    "weekly-shutdown",
    "pre-ship",
  ],
  "I'm busy every day and can't prove any of it mattered.": [
    "weekly-shutdown",
    "morning-launch",
    "pre-decision",
    "pre-ship",
  ],
};

/**
 * Reorders `templates` (already in their default sort_order) to match the
 * user's archetype-specific ranking, when the archetype exactly matches one
 * of the 6 predefined cards. Custom free-text archetypes, or no archetype at
 * all, return `templates` unchanged (default sort_order) -- a graceful,
 * honest no-op rather than a guessed match on arbitrary text.
 */
export function rankTemplatesForArchetype<T extends { slug: string }>(
  templates: T[],
  archetype: string | null,
): T[] {
  if (!archetype) return templates;
  const ranking = ARCHETYPE_TEMPLATE_RANKING[archetype];
  if (!ranking) return templates;

  const bySlug = new Map(templates.map((t) => [t.slug, t]));
  const ranked: T[] = [];
  for (const slug of ranking) {
    const t = bySlug.get(slug);
    if (t) {
      ranked.push(t);
      bySlug.delete(slug);
    }
  }
  for (const t of templates) {
    if (bySlug.has(t.slug)) ranked.push(t);
  }
  return ranked;
}
```

- [x] **Step 4: Run the tests to verify they pass**

Run: `cd apps/web && pnpm test -- archetype-personalization`
Expected: PASS.

- [x] **Step 5: Wire into the Checklists page**

Modify `apps/web/src/app/checklists/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listChecklists, listChecklistTemplates } from "@/lib/actions/checklists";
import { getProviderConfig } from "@/lib/actions/ai-provider";
import { rankTemplatesForArchetype } from "@/lib/archetype-personalization";
import { ChecklistsManager } from "@/components/checklists-manager";

export default async function ChecklistsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [checklists, templates, providerConfig, profile] = await Promise.all([
    listChecklists(),
    listChecklistTemplates(),
    getProviderConfig(),
    supabase.from("users").select("archetype").eq("id", user.id).single(),
  ]);

  const rankedTemplates = rankTemplatesForArchetype(templates, profile.data?.archetype ?? null);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Checklists</h1>
      <ChecklistsManager
        initial={checklists.filter((c) => !c.is_archived)}
        templates={rankedTemplates}
        hasProviderConfig={providerConfig !== null}
      />
    </main>
  );
}
```

- [x] **Step 6: Run the full apps/web test suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [x] **Step 7: Commit**

```bash
git add apps/web/src/lib/archetype-personalization.ts apps/web/test/archetype-personalization.test.ts apps/web/src/app/checklists/page.tsx
git commit -m "feat(web): rank checklist templates by the user's Pick Your Proof archetype"
```

---

### Task 4: Archetype → AI tone variation

**Files:**
- Create: `apps/api/src/modules/ai/checklist-draft-prompt.ts`
- Create: `apps/api/src/modules/ai/checklist-draft-prompt.spec.ts`
- Modify: `apps/api/src/modules/ai/checklist-draft.service.ts`

**Context:** Read `apps/api/src/modules/ai/checklist-draft.service.ts` in full first. `draft(userId, description)` already has `userId` and its own Supabase client — no API contract change is needed; this just reads `users.archetype` and prepends a short tone instruction to the prompt actually sent to the adapter, while keeping `ai_review_sessions.transcript` as the unmodified raw `description` the user typed (transcript is what the user said; the prompt sent to the model is a separate, internal concern). Unlike Task 3's template ranking, this works for *any* archetype text (predefined card or custom free text) — it's just contextual framing prepended to a free-text prompt, not matched against a fixed set.

- [x] **Step 1: Write the failing unit test**

Create `apps/api/src/modules/ai/checklist-draft-prompt.spec.ts`:

```ts
import { buildDraftPrompt } from './checklist-draft-prompt';

describe('buildDraftPrompt', () => {
  it('returns the description unchanged when archetype is null', () => {
    expect(buildDraftPrompt('I keep shipping on Fridays.', null)).toBe('I keep shipping on Fridays.');
  });

  it('appends archetype context when archetype is set', () => {
    const result = buildDraftPrompt('I keep shipping on Fridays.', "I say yes to everything and lose the week.");
    expect(result).toContain('I keep shipping on Fridays.');
    expect(result).toContain("I say yes to everything and lose the week.");
    expect(result.length).toBeGreaterThan('I keep shipping on Fridays.'.length);
  });

  it('works for custom free-text archetypes too, not just the 6 predefined cards', () => {
    const result = buildDraftPrompt('desc', 'I overthink every small choice.');
    expect(result).toContain('I overthink every small choice.');
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/api && pnpm test -- checklist-draft-prompt`
Expected: FAIL — module not found.

- [x] **Step 3: Implement**

Create `apps/api/src/modules/ai/checklist-draft-prompt.ts`:

```ts
/**
 * Prepends archetype context to a checklist-drafting prompt, when the user
 * has one set. This is separate from `ai_review_sessions.transcript` (which
 * always stores the raw, unmodified `description` the user typed) -- this
 * function only affects what's actually sent to the LLM adapter.
 *
 * Unlike the checklist-template ranking (apps/web/src/lib/
 * archetype-personalization.ts), this works for ANY archetype text, not just
 * the 6 predefined "Pick Your Proof" cards -- it's contextual framing
 * prepended to a free-text prompt, not matched against a fixed set, so a
 * custom free-text archetype benefits just as much as a predefined one.
 */
export function buildDraftPrompt(description: string, archetype: string | null): string {
  if (!archetype) return description;
  return `${description}\n\n(Context: this user described their own failure pattern as: "${archetype}". Let the checklist's tone and phrasing account for this tendency, without mentioning it explicitly.)`;
}
```

- [x] **Step 4: Run the test to verify it passes**

Run: `cd apps/api && pnpm test -- checklist-draft-prompt`
Expected: PASS.

- [x] **Step 5: Wire into `ChecklistDraftService`**

Modify `apps/api/src/modules/ai/checklist-draft.service.ts` — add the import:

```ts
import { buildDraftPrompt } from './checklist-draft-prompt';
```

In the `draft` method, after the existing `ai_review_sessions` insert (which must keep storing the raw `description`) and before calling `this.extractWithOneRepair`, add:

```ts
    const { data: userRow } = await client.from('users').select('archetype').eq('id', userId).maybeSingle();
    const prompt = buildDraftPrompt(description, userRow?.archetype ?? null);

    const outcome = await this.extractWithOneRepair(adapter, prompt);
```

(This replaces the existing `const outcome = await this.extractWithOneRepair(adapter, description);` line — the session insert directly above it, which uses `transcript: description`, stays exactly as-is.)

- [x] **Step 6: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green, including the existing live Gemini `checklist-draft.e2e-spec.ts` (that test's user has no archetype set, so `buildDraftPrompt` is a no-op for it — confirming this change doesn't disturb the existing live-verified path).

- [x] **Step 7: Commit**

```bash
git add apps/api/src/modules/ai/checklist-draft-prompt.ts apps/api/src/modules/ai/checklist-draft-prompt.spec.ts apps/api/src/modules/ai/checklist-draft.service.ts
git commit -m "feat(api): vary checklist-drafting AI tone by the user's archetype, when set"
```

---

### Task 5: Full onboarding resumability

**Files:**
- Create: `supabase/migrations/0010_onboarding_current_step.sql`
- Modify: `proof-os-schema.sql`
- Modify: `apps/web/src/lib/onboarding-validation.ts`
- Modify: `apps/web/test/onboarding-validation.test.ts`
- Modify: `apps/web/src/lib/actions/onboarding.ts`
- Modify: `apps/web/src/components/onboarding/onboarding-flow.tsx`

**Context:** Read `apps/web/src/lib/onboarding-validation.ts`, `apps/web/src/lib/actions/onboarding.ts` (specifically `getResumeStep`), and `apps/web/src/components/onboarding/onboarding-flow.tsx` in full first. Today, `resolveResumeStep` derives the resume point purely from which records already exist (archetype set? seed decision exists? etc.) — correct, but coarser than the exact step the user was on. This task adds an authoritative `users.onboarding_current_step` column, written on every step transition, read first (falling back to the existing derived heuristic when null, e.g. for accounts that started onboarding before this column existed).

- [x] **Step 1: Migration — add `users.onboarding_current_step`**

Create `supabase/migrations/0010_onboarding_current_step.sql`:

```sql
-- ============================================================================
-- Migration 0010: users.onboarding_current_step
--   - Full onboarding resumability (M5 continuation): the exact in-progress
--     onboarding step, written by the client on every step transition. NULL
--     for accounts that started onboarding before this column existed, or
--     that haven't started -- resolveResumeStep() falls back to its existing
--     derived-state heuristic in that case. This is a plain column on an
--     already-fully-granted table (users), so no new GRANT is needed --
--     Postgres GRANTs are table-level, already covering this new column.
-- ============================================================================

ALTER TABLE users
  ADD COLUMN onboarding_current_step TEXT;
```

- [x] **Step 2: Apply it to the running local Supabase instance**

Run: `psql postgresql://postgres:postgres@127.0.0.1:54332/postgres -f supabase/migrations/0010_onboarding_current_step.sql`
Expected: `ALTER TABLE` printed, no errors.

- [x] **Step 3: Fold into the canonical schema file**

In `proof-os-schema.sql`, find `unlocked_everything_at TIMESTAMPTZ,` (added in M5, in the `users` table) and add directly after it:

```sql
  -- Full onboarding resumability (M5 continuation): the exact in-progress
  -- step, written by the client on every step transition. NULL for accounts
  -- that started onboarding before this column existed, or haven't started
  -- -- resolveResumeStep() falls back to its derived-state heuristic then.
  onboarding_current_step TEXT,
```

- [x] **Step 4: Write the failing test for the authoritative resume step**

Modify `apps/web/test/onboarding-validation.test.ts` — add inside the existing `describe("resolveResumeStep", ...)` block (or create one if the file doesn't already group these tests that way — read the file first to match its existing structure):

```ts
  it("uses the persisted step as authoritative when present, overriding the derived-state guess", () => {
    // Derived state alone would suggest "constitution" (has a seed decision,
    // no live-wire decision yet) -- but the user was actually further along
    // (already on "checklist") and reloaded mid-step; the persisted step
    // must win.
    const state: OnboardingState = {
      hasArchetype: true,
      hasSeedDecision: true,
      hasLiveWireDecision: false,
      hasChecklist: false,
      onboardingCompletedAt: null,
      persistedStep: "checklist",
    };
    expect(resolveResumeStep(state)).toBe("checklist");
  });

  it("falls back to the derived-state heuristic when no persisted step exists (pre-migration accounts)", () => {
    const state: OnboardingState = {
      hasArchetype: true,
      hasSeedDecision: true,
      hasLiveWireDecision: false,
      hasChecklist: false,
      onboardingCompletedAt: null,
      persistedStep: null,
    };
    expect(resolveResumeStep(state)).toBe("constitution");
  });

  it("onboardingCompletedAt still wins over any persisted step", () => {
    const state: OnboardingState = {
      hasArchetype: true,
      hasSeedDecision: true,
      hasLiveWireDecision: true,
      hasChecklist: true,
      onboardingCompletedAt: "2026-01-01T00:00:00Z",
      persistedStep: "archetype", // stale/irrelevant once actually completed
    };
    expect(resolveResumeStep(state)).toBe("done");
  });
```

- [x] **Step 5: Run it to verify it fails**

Run: `cd apps/web && pnpm test -- onboarding-validation`
Expected: FAIL — `OnboardingState` has no `persistedStep` property (TypeScript error) or the new tests fail their assertions.

- [x] **Step 6: Implement the authoritative check**

Modify `apps/web/src/lib/onboarding-validation.ts`:

```ts
export interface OnboardingState {
  hasArchetype: boolean;
  hasSeedDecision: boolean;
  hasLiveWireDecision: boolean;
  hasChecklist: boolean;
  onboardingCompletedAt: string | null;
  /**
   * The exact step users.onboarding_current_step persisted, when present.
   * NULL for accounts that started onboarding before this column existed --
   * resolveResumeStep falls back to the derived-state heuristic below.
   */
  persistedStep: OnboardingStep | null;
}

/**
 * Derives which onboarding step to resume at. The persisted step (written by
 * the client on every step transition) is authoritative when present, since
 * it's exact; the derived-state heuristic below (inspecting which records
 * already exist) is the fallback for accounts that started onboarding before
 * `users.onboarding_current_step` existed. connect-ai and the Integrity
 * Constitution screen have no persisted completion marker of their own in
 * the FALLBACK heuristic (skipping is a legitimate no-op for connect-ai; the
 * constitution screen is purely informational) -- both resolve from the
 * state of the step immediately after them in that path only.
 */
export function resolveResumeStep(state: OnboardingState): OnboardingStep {
  if (state.onboardingCompletedAt) return "done";
  if (state.persistedStep) return state.persistedStep;
  if (state.hasChecklist) return "receipt";
  if (state.hasLiveWireDecision) return "checklist";
  if (state.hasSeedDecision) return "constitution";
  if (state.hasArchetype) return "connect-ai";
  return "archetype";
}
```

- [x] **Step 7: Run the tests to verify they pass**

Run: `cd apps/web && pnpm test -- onboarding-validation`
Expected: PASS.

- [x] **Step 8: Add the persistence action and thread the persisted step through `getResumeStep`**

Modify `apps/web/src/lib/actions/onboarding.ts` — add a new exported function (place it near `getResumeStep`):

```ts
/** Persists the exact in-progress onboarding step on every transition, so a reload resumes precisely -- not just from the coarser derived-state heuristic. */
export async function setOnboardingStep(step: OnboardingStep): Promise<{ ok: boolean }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false };

  const { error } = await supabase.from("users").update({ onboarding_current_step: step }).eq("id", user.id);
  return { ok: !error };
}
```

Update the `getResumeStep` function's profile select and `OnboardingState` construction:

```ts
export async function getResumeStep(): Promise<OnboardingStep> {
  const { supabase, user } = await requireUser();
  if (!user) return "archetype";

  const { data: profile } = await supabase
    .from("users")
    .select("archetype, onboarding_completed_at, onboarding_current_step")
    .eq("id", user.id)
    .single();

  const { data: decisions } = await supabase
    .from("decision_entries")
    .select("is_seed, stakes_tier")
    .eq("user_id", user.id);

  const { count: checklistCount } = await supabase
    .from("checklists")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);

  const state: OnboardingState = {
    hasArchetype: !!profile?.archetype,
    hasSeedDecision: !!decisions?.some((d) => d.is_seed),
    hasLiveWireDecision: !!decisions?.some((d) => !d.is_seed && d.stakes_tier === "standard"),
    hasChecklist: (checklistCount ?? 0) > 0,
    onboardingCompletedAt: profile?.onboarding_completed_at ?? null,
    persistedStep: (profile?.onboarding_current_step as OnboardingStep | null) ?? null,
  };

  return resolveResumeStep(state);
}
```

- [x] **Step 9: Persist the step on every transition in `OnboardingFlow`**

Modify `apps/web/src/components/onboarding/onboarding-flow.tsx` — add the import and update every `setStep(...)` call site to also fire the persistence call:

```tsx
"use client";

import { useState } from "react";
import type { OnboardingStep } from "@/lib/onboarding-validation";
import { setOnboardingStep } from "@/lib/actions/onboarding";
import { StepArchetype } from "./step-archetype";
import { StepConnectAi } from "./step-connect-ai";
import { StepVerdictZero } from "./step-verdict-zero";
import { StepConstitution } from "./step-constitution";
import { StepLiveWire } from "./step-live-wire";
import { StepChecklist } from "./step-checklist";
import { StepReceipt } from "./step-receipt";

export function OnboardingFlow({ initialStep }: { initialStep: OnboardingStep }) {
  const [step, setStep] = useState<OnboardingStep>(initialStep === "done" ? "receipt" : initialStep);
  const [hasProviderConfig, setHasProviderConfig] = useState(false);
  const [seedDecisionId, setSeedDecisionId] = useState<string | undefined>(undefined);
  const [liveWireDecisionId, setLiveWireDecisionId] = useState<string | undefined>(undefined);
  const [microDecisionId, setMicroDecisionId] = useState<string | undefined>(undefined);
  const [checklistId, setChecklistId] = useState<string | undefined>(undefined);

  // Persisted best-effort, not awaited: the local step transition should feel
  // instant, and even if this write silently fails, resolveResumeStep's
  // derived-state fallback still resumes correctly (just less precisely) --
  // this is a durability nicety, not a step this flow's correctness depends
  // on.
  function goTo(next: OnboardingStep) {
    setStep(next);
    void setOnboardingStep(next);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-5 py-10">
      {step === "archetype" && <StepArchetype onDone={() => goTo("connect-ai")} />}
      {step === "connect-ai" && (
        <StepConnectAi
          onDone={(connected) => {
            setHasProviderConfig(connected);
            goTo("verdict-zero");
          }}
        />
      )}
      {step === "verdict-zero" && (
        <StepVerdictZero
          onDone={(id) => {
            setSeedDecisionId(id);
            goTo("constitution");
          }}
        />
      )}
      {step === "constitution" && <StepConstitution onDone={() => goTo("live-wire")} />}
      {step === "live-wire" && (
        <StepLiveWire
          onDone={(liveWireId, microId) => {
            setLiveWireDecisionId(liveWireId);
            setMicroDecisionId(microId);
            goTo("checklist");
          }}
        />
      )}
      {step === "checklist" && (
        <StepChecklist
          hasProviderConfig={hasProviderConfig}
          onDone={(id) => {
            setChecklistId(id);
            goTo("receipt");
          }}
        />
      )}
      {step === "receipt" && (
        <StepReceipt
          seedDecisionId={seedDecisionId}
          liveWireDecisionId={liveWireDecisionId}
          microDecisionId={microDecisionId}
          checklistId={checklistId}
        />
      )}
    </main>
  );
}
```

- [x] **Step 10: Run the full apps/web suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [x] **Step 11: Run the existing onboarding e2e test to confirm nothing broke**

Run: `cd apps/api && pnpm test:e2e -- onboarding.e2e-spec`
Expected: PASS (this test drives the onboarding flow's backend actions directly, not through `OnboardingFlow`'s React state, so it's unaffected by this change — confirming this task didn't disturb the existing, unmodified `POST /decisions/:id/grade` path M5 depends on).

- [x] **Step 12: Commit**

```bash
git add supabase/migrations/0010_onboarding_current_step.sql proof-os-schema.sql apps/web/src/lib/onboarding-validation.ts apps/web/test/onboarding-validation.test.ts apps/web/src/lib/actions/onboarding.ts apps/web/src/components/onboarding/onboarding-flow.tsx
git commit -m "feat(web): persist the exact in-progress onboarding step for full resumability"
```

---

### Task 6: Schema — decision domain column and domain-grouped calibration view

**Files:**
- Create: `supabase/migrations/0011_decision_domain.sql`
- Modify: `proof-os-schema.sql`

**Context:** Read `proof-os-schema.sql`'s `decision_entries` table definition, the `enforce_decision_seal()` function, and the `decision_calibration` view definition in full first (search each by name). This is the one CLAUDE.md marks *permanently* blocked, not merely deferred — this task is the deliberate schema change that unblocks it.

- [x] **Step 1: Write the migration**

Create `supabase/migrations/0011_decision_domain.sql`:

```sql
-- ============================================================================
-- Migration 0011: decision_entries.domain + decision_calibration_by_domain
--   - Unblocks the per-domain calibration breakdown (experience doc S5.5),
--     which CLAUDE.md marked PERMANENTLY blocked (not just deferred) because
--     decision_entries had no categorization column at all.
--   - JUDGMENT CALL: the experience doc does not specify a fixed domain set,
--     so this migration proposes one: work, financial, relationship, health,
--     other. Nullable -- historical decisions and every onboarding-created
--     decision (seed/live-wire/micro, which stay frictionless by design)
--     have no domain and show as unclassified in the breakdown.
--   - domain is added to the seal-immutability trigger, alongside
--     confidence_pct/expected_outcome/chosen_option: it's set at capture
--     time, before the outcome is known, and letting it change post-seal
--     (especially post-grading) would let a user quietly reclassify a loss
--     out of a domain's average -- the same honesty principle the other
--     immutability rules protect, even though domain isn't itself a
--     Law-numbered Integrity Constitution field.
-- ============================================================================

ALTER TABLE decision_entries
  ADD COLUMN domain TEXT CHECK (domain IN ('work', 'financial', 'relationship', 'health', 'other'));

CREATE OR REPLACE FUNCTION enforce_decision_seal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.sealed_at IS NOT NULL THEN
    IF NEW.sealed_at IS DISTINCT FROM OLD.sealed_at THEN
      RAISE EXCEPTION 'decision % is sealed: sealed_at cannot be changed or cleared', OLD.id;
    END IF;
    IF NEW.confidence_pct IS DISTINCT FROM OLD.confidence_pct THEN
      RAISE EXCEPTION 'decision % is sealed: confidence_pct is immutable', OLD.id;
    END IF;
    IF NEW.expected_outcome IS DISTINCT FROM OLD.expected_outcome THEN
      RAISE EXCEPTION 'decision % is sealed: expected_outcome is immutable', OLD.id;
    END IF;
    IF NEW.chosen_option IS DISTINCT FROM OLD.chosen_option THEN
      RAISE EXCEPTION 'decision % is sealed: chosen_option is immutable', OLD.id;
    END IF;
    IF NEW.domain IS DISTINCT FROM OLD.domain THEN
      RAISE EXCEPTION 'decision % is sealed: domain is immutable', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- DOMAIN-GROUPED CALIBRATION: overall hit rate per domain (not further
-- broken down by confidence bucket -- the ghost state's own example shows
-- "Vendor decisions: 62%", "Hiring decisions: 78%", one rate per category).
-- Mirrors decision_calibration's shape and grants; excludes NULL domains
-- (unclassified decisions don't appear as their own bucket here).
CREATE VIEW decision_calibration_by_domain WITH (security_invoker = on) AS
SELECT
  de.user_id,
  de.domain,
  COUNT(*)::int AS n,
  ROUND(AVG(dr.outcome_score) * 100, 1) AS hit_rate,
  ROUND(AVG(de.confidence_pct), 1) AS avg_confidence
FROM decision_entries de
JOIN decision_reviews dr ON dr.decision_entry_id = de.id
WHERE de.domain IS NOT NULL
GROUP BY de.user_id, de.domain;

-- Same grant shape as decision_calibration: apps/web reads this via the
-- user-scoped client under RLS (security_invoker), no service_role reader
-- exists for it (see CLAUDE.md's "a role's grant on a view's underlying
-- table does not imply a grant on the view itself" lesson).
GRANT SELECT ON decision_calibration_by_domain TO authenticated;
```

- [x] **Step 2: Apply it to the running local Supabase instance**

Run: `psql postgresql://postgres:postgres@127.0.0.1:54332/postgres -f supabase/migrations/0011_decision_domain.sql`
Expected: `ALTER TABLE`, `CREATE FUNCTION`, `CREATE VIEW`, `GRANT` printed, no errors.

- [x] **Step 3: Fold into the canonical schema file**

In `proof-os-schema.sql`:

1. Find `chosen_option TEXT NOT NULL,                  -- IMMUTABLE after sealed_at (trigger-enforced)` in the `decision_entries` table and add directly after the `stakes_tier` column block (find `CHECK (stakes_tier IN ('standard','sprint','seed')),`), before the `sealed_at` column comment:

```sql
  -- Category for the per-domain calibration breakdown (experience doc S5.5).
  -- NULL for historical decisions and every onboarding-created decision
  -- (seed/live-wire/micro stay frictionless by design) -- shown as
  -- unclassified in the breakdown. IMMUTABLE after sealed_at (trigger-
  -- enforced), same as confidence_pct/expected_outcome/chosen_option: set at
  -- capture time, before the outcome is known.
  domain TEXT CHECK (domain IN ('work','financial','relationship','health','other')),
```

2. Find the `enforce_decision_seal()` function and add the `domain` check inside it, mirroring the migration's version (add after the `chosen_option` check, before `END IF;`):

```sql
    IF NEW.domain IS DISTINCT FROM OLD.domain THEN
      RAISE EXCEPTION 'decision % is sealed: domain is immutable', OLD.id;
    END IF;
```

3. Find the `decision_calibration` view definition and add the new view directly after it:

```sql
-- DOMAIN-GROUPED CALIBRATION: overall hit rate per domain (not further
-- broken down by confidence bucket -- the ghost state's own example shows
-- "Vendor decisions: 62%", "Hiring decisions: 78%", one rate per category).
-- Mirrors decision_calibration's shape and grants; excludes NULL domains
-- (unclassified decisions don't appear as their own bucket here).
CREATE VIEW decision_calibration_by_domain WITH (security_invoker = on) AS
SELECT
  de.user_id,
  de.domain,
  COUNT(*)::int AS n,
  ROUND(AVG(dr.outcome_score) * 100, 1) AS hit_rate,
  ROUND(AVG(de.confidence_pct), 1) AS avg_confidence
FROM decision_entries de
JOIN decision_reviews dr ON dr.decision_entry_id = de.id
WHERE de.domain IS NOT NULL
GROUP BY de.user_id, de.domain;
```

4. Find `GRANT SELECT ON docket, decision_calibration, habit_completion_7d, rating_current` and add the new view to that same list:

```sql
GRANT SELECT ON docket, decision_calibration, habit_completion_7d, rating_current, decision_calibration_by_domain
TO authenticated;
```

- [x] **Step 4: Commit**

```bash
git add supabase/migrations/0011_decision_domain.sql proof-os-schema.sql
git commit -m "feat(schema): add decision_entries.domain and decision_calibration_by_domain, unblocking the per-domain breakdown"
```

**Deviation from plan, found live before this migration ever shipped:** the migration's original text (and this task's own inline comment) granted `decision_calibration_by_domain` to `authenticated` only, on the stated assumption "no service_role reader exists for it." That assumption turned out to be wrong the moment Task 8's own e2e test was read in full: it reads this view via the service-role admin client, matching every other schema-proving e2e test in this project. Verified directly against the running instance (`SET ROLE service_role; SELECT ...`) that the authenticated-only grant produces `permission denied for view decision_calibration_by_domain` -- the exact same missing-GRANT-on-a-view bug class already hit once for `rating_current` (migration 0008). Added `GRANT SELECT ON decision_calibration_by_domain TO service_role;` to both the migration and `proof-os-schema.sql`, with an inline comment explaining why, before committing -- so this migration ships correct rather than needing a follow-up fix migration for a gap discovered one task later in the same session.

---

### Task 7: Domain capture on decision creation

**Files:**
- Modify: `apps/web/src/lib/decision-validation.ts`
- Modify: `apps/web/test/decision-validation.test.ts`
- Modify: `apps/web/src/lib/actions/decisions.ts`
- Modify: `apps/web/src/components/decision-capture-form.tsx`

**Context:** Read all four files in full first. Only `createAndSealDecision` (the manual `/decisions/new` flow) gets a required domain field — onboarding's `createSeedDecision`/`createLiveWireDecision`/`createMicroDecision` (in `apps/web/src/lib/actions/onboarding.ts`) are deliberately left untouched, keeping onboarding frictionless; their decisions simply have `domain = NULL`.

- [x] **Step 1: Write the failing validation test**

Modify `apps/web/test/decision-validation.test.ts` — add:

```ts
import { validateDecisionCapture, DECISION_DOMAINS } from "../src/lib/decision-validation";

describe("validateDecisionCapture -- domain", () => {
  const base = {
    decisionSummary: "Whether to raise prices",
    expectedOutcome: "Revenue increases without losing customers",
    confidencePct: 70,
    reviewDueDate: "2099-01-01",
  };

  it("rejects a missing domain", () => {
    const result = validateDecisionCapture({ ...base, domain: undefined as unknown as string });
    expect(result).toEqual({ ok: false, error: "Pick a domain for this decision." });
  });

  it("rejects a domain outside the fixed set", () => {
    const result = validateDecisionCapture({ ...base, domain: "hobby" });
    expect(result).toEqual({ ok: false, error: "Pick a domain for this decision." });
  });

  it("accepts every domain in the fixed set", () => {
    for (const domain of DECISION_DOMAINS) {
      expect(validateDecisionCapture({ ...base, domain })).toEqual({ ok: true });
    }
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/web && pnpm test -- decision-validation`
Expected: FAIL — `DECISION_DOMAINS` not exported, `domain` not accepted by `DecisionCaptureInput`.

- [x] **Step 3: Implement**

Modify `apps/web/src/lib/decision-validation.ts` — update `DecisionCaptureInput` and `validateDecisionCapture`:

```ts
export const DECISION_DOMAINS = ["work", "financial", "relationship", "health", "other"] as const;
export type DecisionDomain = (typeof DECISION_DOMAINS)[number];

export interface DecisionCaptureInput {
  decisionSummary: string;
  expectedOutcome: string;
  confidencePct: number;
  reviewDueDate: string; // YYYY-MM-DD
  domain: string;
}

export type ValidationResult = { ok: true } | { ok: false; error: string };

/** Today's date key, injectable for testability -- defaults to the real today. */
export function validateDecisionCapture(
  input: DecisionCaptureInput,
  todayKey: string = new Date().toISOString().slice(0, 10),
): ValidationResult {
  if (!input.decisionSummary.trim()) {
    return { ok: false, error: "Decision summary is required." };
  }
  if (!input.expectedOutcome.trim()) {
    return { ok: false, error: "Expected outcome is required." };
  }
  if (input.confidencePct < 0 || input.confidencePct > 100) {
    return { ok: false, error: "Confidence must be between 0 and 100." };
  }
  if (input.reviewDueDate <= todayKey) {
    return { ok: false, error: "Review date must be in the future." };
  }
  if (!DECISION_DOMAINS.includes(input.domain as DecisionDomain)) {
    return { ok: false, error: "Pick a domain for this decision." };
  }
  return { ok: true };
}
```

Note: this widens `DecisionCaptureInput` to require `domain`. Check every existing caller of `validateDecisionCapture` (`apps/web/src/lib/actions/decisions.ts`'s `createAndSealDecision`, and `apps/web/src/lib/actions/onboarding.ts`'s `createLiveWireDecision`/`createMicroDecision`) — the onboarding callers must keep working without collecting a domain from the user, so pass a literal `domain: "other"` at those call sites (their decisions are deliberately uncategorized in spirit, but the validator requires *a* value from the fixed set; "other" is the correct default for decisions that were never meant to be user-categorized in the first place — these onboarding decisions still get `domain: null` in the actual database INSERT, per Step 4 below, since the two onboarding actions do NOT pass `input.domain` through to the insert, only through validation).

- [x] **Step 4: Run the tests to verify they pass, then fix the onboarding callers**

Run: `cd apps/web && pnpm test -- decision-validation`
Expected: PASS for the new tests. Then run the FULL web suite: `pnpm --filter @proof-os/web test` — expect `onboarding-validation.test.ts` and any test exercising `validateDecisionCapture` indirectly to still pass; if `pnpm --filter @proof-os/web build`'s `tsc` check fails because `apps/web/src/lib/actions/onboarding.ts`'s calls to `validateDecisionCapture` are missing the now-required `domain` field, fix those two call sites (in `createLiveWireDecision` and `createMicroDecision`) by adding `domain: "other"` to the object passed to `validateDecisionCapture` — do NOT add a `domain` field to the actual `decision_entries` INSERT in `insertLiveWireDecision` (onboarding decisions keep `domain = NULL` in the database; the literal `"other"` above exists only to satisfy the validator's required field, not to actually categorize these decisions).

- [x] **Step 5: Thread `domain` through `createAndSealDecision`**

Modify `apps/web/src/lib/actions/decisions.ts` — update `createAndSealDecision`'s input type and insert:

```ts
export async function createAndSealDecision(input: {
  decisionSummary: string;
  context: string;
  options: { label: string; description: string }[];
  chosenOption: string;
  chosenRationale: string;
  expectedOutcome: string;
  confidencePct: number;
  keyAssumptions: string;
  tripwire: string;
  emotionalState: string | null;
  reviewDueDate: string;
  domain: string;
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const check = validateDecisionCapture({
    decisionSummary: input.decisionSummary,
    expectedOutcome: input.expectedOutcome,
    confidencePct: input.confidencePct,
    reviewDueDate: input.reviewDueDate,
    domain: input.domain,
  });
  if (!check.ok) return { ok: false, error: check.error };

  const timezone = await userTimezone(supabase, user.id);
  const decisionDate = todayKeyInTimezone(timezone);
  const stakesTier = resolveStakesTier(decisionDate, input.reviewDueDate);

  const { data, error } = await supabase
    .from("decision_entries")
    .insert({
      user_id: user.id,
      decision_date: decisionDate,
      decision_summary: input.decisionSummary.trim(),
      context: input.context.trim() || null,
      options: input.options,
      chosen_option: input.chosenOption,
      chosen_rationale: input.chosenRationale.trim() || null,
      expected_outcome: input.expectedOutcome.trim(),
      confidence_pct: input.confidencePct,
      key_assumptions: input.keyAssumptions.trim() || null,
      tripwire: input.tripwire.trim() || null,
      emotional_state: input.emotionalState,
      review_due_date: input.reviewDueDate,
      stakes_tier: stakesTier,
      domain: input.domain,
      sealed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Failed." };

  revalidatePath("/docket");
  revalidatePath("/");
  return { ok: true, id: data.id };
}
```

- [x] **Step 6: Add the domain field to the capture form**

Modify `apps/web/src/components/decision-capture-form.tsx` — add the import, state, a required domain selector, and thread it through `handleSeal`:

```tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { stakePreview } from "@proof-os/shared";
import { createAndSealDecision } from "@/lib/actions/decisions";
import { DECISION_DOMAINS } from "@/lib/decision-validation";
import type { RatingCurrent } from "@/lib/actions/decisions";

interface DecisionCaptureFormProps {
  rating: RatingCurrent | null;
}

function defaultReviewDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

const DOMAIN_LABELS: Record<(typeof DECISION_DOMAINS)[number], string> = {
  work: "Work",
  financial: "Financial",
  relationship: "Relationship",
  health: "Health",
  other: "Other",
};

export function DecisionCaptureForm({ rating }: DecisionCaptureFormProps) {
  const router = useRouter();
  const [decisionSummary, setDecisionSummary] = useState("");
  const [context, setContext] = useState("");
  const [chosenOption, setChosenOption] = useState("");
  const [chosenRationale, setChosenRationale] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [keyAssumptions, setKeyAssumptions] = useState("");
  const [tripwire, setTripwire] = useState("");
  const [reviewDueDate, setReviewDueDate] = useState(defaultReviewDate());
  const [domain, setDomain] = useState<(typeof DECISION_DOMAINS)[number] | "">("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => {
    if (!rating) return null;
    return stakePreview({
      rating: rating.rating,
      gradedCount: rating.gradedCount,
      confidence: confidencePct,
      kind: "standard",
    });
  }, [rating, confidencePct]);

  async function handleSeal() {
    if (!domain) {
      setError("Pick a domain for this decision.");
      return;
    }
    setSubmitting(true);
    const result = await createAndSealDecision({
      decisionSummary,
      context,
      options: chosenOption ? [{ label: chosenOption, description: chosenRationale }] : [],
      chosenOption,
      chosenRationale,
      expectedOutcome,
      confidencePct,
      keyAssumptions,
      tripwire,
      emotionalState: null,
      reviewDueDate,
      domain,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Could not seal decision.");
      return;
    }
    router.push("/docket");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Decision</label>
        <textarea
          value={decisionSummary}
          onChange={(e) => setDecisionSummary(e.target.value)}
          placeholder="What are you deciding?"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Domain</label>
        <div className="flex flex-wrap gap-2">
          {DECISION_DOMAINS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDomain(d)}
              className={`rounded-xl px-3 py-1.5 text-xs ${
                domain === d ? "gradient-accent text-bg" : "glass text-ink-muted"
              }`}
            >
              {DOMAIN_LABELS[d]}
            </button>
          ))}
        </div>
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Chosen option</label>
        <input
          value={chosenOption}
          onChange={(e) => setChosenOption(e.target.value)}
          placeholder="What are you going with?"
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <textarea
          value={chosenRationale}
          onChange={(e) => setChosenRationale(e.target.value)}
          placeholder="Why (optional)"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Expected outcome</label>
        <textarea
          value={expectedOutcome}
          onChange={(e) => setExpectedOutcome(e.target.value)}
          placeholder="What do you expect to happen?"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-3 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Confidence</label>
        <input
          type="range"
          min={0}
          max={100}
          value={confidencePct}
          onChange={(e) => setConfidencePct(Number(e.target.value))}
        />
        <div className="tabular text-2xl font-semibold text-ink">{confidencePct}%</div>
        {preview && (
          <div className="text-xs text-ink-muted">
            At {confidencePct}%: right{" "}
            <span className="text-rating-up">+{Math.round(preview.ifHit)}</span> / wrong{" "}
            <span className="text-rating-down">{Math.round(preview.ifMiss)}</span>
          </div>
        )}
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Tripwire</label>
        <textarea
          value={tripwire}
          onChange={(e) => setTripwire(e.target.value)}
          placeholder="What observable result would prove this wrong?"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Key assumptions (optional)</label>
        <textarea
          value={keyAssumptions}
          onChange={(e) => setKeyAssumptions(e.target.value)}
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Context (optional)</label>
        <textarea
          value={context}
          onChange={(e) => setContext(e.target.value)}
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Review date</label>
        <input
          type="date"
          value={reviewDueDate}
          onChange={(e) => setReviewDueDate(e.target.value)}
          className="bg-transparent text-sm text-ink outline-none"
        />
      </div>

      {error && <p className="text-sm text-rating-down">{error}</p>}

      <button
        onClick={handleSeal}
        disabled={submitting}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        {submitting ? "Sealing…" : "Seal this decision"}
      </button>
    </div>
  );
}
```

- [x] **Step 7: Run the full apps/web suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [x] **Step 8: Commit**

```bash
git add apps/web/src/lib/decision-validation.ts apps/web/test/decision-validation.test.ts apps/web/src/lib/actions/decisions.ts apps/web/src/lib/actions/onboarding.ts apps/web/src/components/decision-capture-form.tsx
git commit -m "feat(web): require a domain on manual decision capture, feeding the domain breakdown"
```

**Deviation from plan, forced by TypeScript, not a judgment call:** widening `DecisionCaptureInput` to require `domain: string` also makes the pre-existing `valid` object at the top of `decision-validation.test.ts` (used by the original `describe("validateDecisionCapture", ...)` block, predating this task) fail `tsc` -- `apps/web/tsconfig.json`'s `include` covers `**/*.ts`, so `next build`'s TypeScript pass checks test files too, not just app code. Added `domain: "work"` to that shared `valid` object so `pnpm --filter @proof-os/web build` stays clean; this does not change any existing test's behavior (every failure-path test in that block returns before validation reaches the domain check).

---

### Task 8: Real domain breakdown

**Files:**
- Modify: `apps/web/src/lib/actions/decisions.ts`
- Modify: `apps/web/src/components/domain-breakdown.tsx`
- Modify: `apps/web/src/app/judgment/page.tsx`

**Context:** Read `apps/web/src/components/domain-breakdown.tsx`'s current permanently-locked ghost state in full first. `getCalibration()` in `apps/web/src/lib/actions/decisions.ts` already shows the exact pattern for reading a view (`decision_calibration`) — `getDomainBreakdown()` follows the same shape against the new `decision_calibration_by_domain` view from Task 6.

- [x] **Step 1: Add `getDomainBreakdown`**

Modify `apps/web/src/lib/actions/decisions.ts` — add near `getCalibration`:

```ts
export interface DomainCalibration {
  domain: string;
  n: number;
  hitRate: number;
  avgConfidence: number;
}

export async function getDomainBreakdown(): Promise<DomainCalibration[]> {
  const { supabase, user } = await requireUser();
  if (!user) return [];

  const { data } = await supabase
    .from("decision_calibration_by_domain")
    .select("domain, n, hit_rate, avg_confidence")
    .eq("user_id", user.id)
    .order("n", { ascending: false });

  return (data ?? []).map((d) => ({
    domain: d.domain,
    n: d.n,
    hitRate: Number(d.hit_rate),
    avgConfidence: Number(d.avg_confidence),
  }));
}
```

- [x] **Step 2: Render real data in `DomainBreakdown`**

Modify `apps/web/src/components/domain-breakdown.tsx`:

```tsx
import { GhostState } from "@/components/ghost-state";
import type { DomainCalibration } from "@/lib/actions/decisions";

const DOMAIN_UNLOCK_THRESHOLD = 50;
const DOMAIN_LABELS: Record<string, string> = {
  work: "Work decisions",
  financial: "Financial decisions",
  relationship: "Relationship decisions",
  health: "Health decisions",
  other: "Other decisions",
};

interface DomainBreakdownProps {
  gradedCount: number;
  unlockedEverything: boolean;
  breakdown: DomainCalibration[];
}

/**
 * Per-domain calibration breakdown (experience doc S5.5: unlocks at 50
 * graded decisions). Real data as of M5 continuation -- decision_entries.domain
 * and decision_calibration_by_domain (see proof-os-schema.sql) exist now.
 * Decisions with no domain (historical, or every onboarding-created decision,
 * which stays frictionless by design) simply don't appear in `breakdown` --
 * an honest "not enough categorized decisions yet" state covers that case
 * rather than a fake, padded-out table.
 */
export function DomainBreakdown({ gradedCount, unlockedEverything, breakdown }: DomainBreakdownProps) {
  const pastThreshold = gradedCount >= DOMAIN_UNLOCK_THRESHOLD || unlockedEverything;

  if (pastThreshold) {
    if (breakdown.length === 0) {
      return (
        <div className="glass flex flex-col gap-2 rounded-2xl p-5 text-center">
          <div className="text-xs uppercase tracking-wide text-ink-muted">Per-domain calibration</div>
          <p className="text-sm text-ink-muted">
            No graded decisions have a domain yet -- pick one next time you seal a decision at /decisions/new.
          </p>
        </div>
      );
    }

    return (
      <div className="glass flex flex-col gap-3 rounded-2xl p-5">
        <div className="text-xs uppercase tracking-wide text-ink-muted">Per-domain calibration</div>
        <div className="flex flex-col gap-2">
          {breakdown.map((d) => (
            <div key={d.domain} className="flex items-center justify-between text-sm">
              <span className="text-ink-muted">
                {DOMAIN_LABELS[d.domain] ?? d.domain} <span className="text-xs">({d.n})</span>
              </span>
              <span className="tabular text-ink">{d.hitRate.toFixed(0)}%</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <GhostState
      copy={`Per-domain calibration appears after 50 graded decisions — ${gradedCount}/50.`}
      ctaLabel="Seal a decision"
      ctaHref="/decisions/new"
      progress={{ current: gradedCount, target: DOMAIN_UNLOCK_THRESHOLD, label: `${gradedCount}/50 graded` }}
    >
      <div className="flex flex-col gap-1 text-xs text-ink-muted">
        <div className="flex justify-between">
          <span>Vendor decisions</span>
          <span className="tabular">62%</span>
        </div>
        <div className="flex justify-between">
          <span>Hiring decisions</span>
          <span className="tabular">78%</span>
        </div>
      </div>
    </GhostState>
  );
}
```

- [x] **Step 3: Wire the new data fetch into the Judgment page**

Modify `apps/web/src/app/judgment/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getRatingCurrent,
  getCalibration,
  getRatingHistory,
  getCalibrationUnlockProgress,
  getDomainBreakdown,
} from "@/lib/actions/decisions";
import { RatingBadge } from "@/components/rating-badge";
import { CalibrationCurve } from "@/components/calibration-curve";
import { BrierTrendline } from "@/components/brier-trendline";
import { DomainBreakdown } from "@/components/domain-breakdown";

export default async function JudgmentPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("unlocked_everything_at")
    .eq("id", user.id)
    .single();
  const unlockedEverything = !!profile?.unlocked_everything_at;

  const [rating, calibration, unlockProgress, history, domainBreakdown] = await Promise.all([
    getRatingCurrent(),
    getCalibration(),
    getCalibrationUnlockProgress(),
    getRatingHistory(),
    getDomainBreakdown(),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Judgment Rating</h1>
      {rating && <RatingBadge value={rating.rating} tier={rating.tier} provisional={rating.isProvisional} />}
      <CalibrationCurve
        buckets={calibration}
        gradedCount={unlockProgress.count}
        unlockedEverything={unlockedEverything}
      />
      <BrierTrendline history={history} unlockedEverything={unlockedEverything} />
      <DomainBreakdown
        gradedCount={rating?.gradedCount ?? 0}
        unlockedEverything={unlockedEverything}
        breakdown={domainBreakdown}
      />
    </main>
  );
}
```

- [x] **Step 4: Write a live e2e test proving the breakdown actually unlocks**

Create `apps/api/test/domain-breakdown.e2e-spec.ts` — this exercises the view directly via the service-role admin client (matching this project's convention of proving schema/view behavior live rather than only reasoning about SQL text):

```ts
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
```

- [x] **Step 5: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- domain-breakdown.e2e-spec`
Expected: PASS.

- [x] **Step 6: Run the full workspace suite and build**

Run: `pnpm -r build && pnpm -r test`
Expected: both clean.

- [x] **Step 7: Commit**

```bash
git add apps/web/src/lib/actions/decisions.ts apps/web/src/components/domain-breakdown.tsx apps/web/src/app/judgment/page.tsx apps/api/test/domain-breakdown.e2e-spec.ts
git commit -m "feat(web): render the real per-domain calibration breakdown past its unlock threshold"
```

---

### Task 9: Final verification and docs update

**Files:**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

- [x] **Step 1: Full workspace verification**

Run: `pnpm -r build && pnpm -r test`
Expected: both clean, across every package.

- [x] **Step 2: Update the master plan**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, add a "## M5 Continuation Completion Notes" section (matching the style of the existing completion-notes sections) covering: the four judgment calls this plan made explicit (trend-crossing's sustain interpretation, checklist completion-rate denominator, the archetype→template mapping's honest "no strong signal" case, the domain category set), the `alreadyFiredFor` kind-scoping fix and why it was needed now (not before), and the domain-immutability trigger decision. Note in the milestone tracker line that this closes out all five items from M5's "What's Remaining" list.

- [x] **Step 3: Update `CLAUDE.md` and `AGENTS.md`**

In both files (kept in sync):
- Add a paragraph to the "Progress" section describing what shipped, referencing the master plan's new completion notes.
- Remove the 5 now-completed bullets from "What's Remaining": Receipts trend-crossing/checklist-completion-rate items, real per-domain calibration breakdown, archetype-driven personalization, full onboarding resumability. Do NOT remove any M4-continuation or M6 bullets.
- Add a row for `docs/superpowers/plans/2026-07-06-m5-continuation.md` to the Document Map table.
- Update the "Nine real bugs" (or whatever the current count is by the time this task runs — check the file first) list only if this work surfaced a genuinely new, live-system-discovered bug (the `alreadyFiredFor` kind-scoping gap was caught by design reasoning while writing this plan, before it ever shipped incorrectly — matching M3's "caught before it shipped by recognizing the pattern" precedent, not the "Nine real bugs" list's "found by testing against the live systems" framing; use judgment consistent with how M7's four findings were kept separate from that list for the same reason, and state the reasoning explicitly either way).

- [x] **Step 4: Commit**

```bash
git add CLAUDE.md AGENTS.md docs/superpowers/plans/2026-07-05-proof-os-mlp.md docs/superpowers/plans/2026-07-06-m5-continuation.md
git commit -m "docs: record M5 continuation completion in project docs"
```

---

## Self-Review

**Spec coverage:** trend crossing ✓ (Task 1), checklist completion-rate personal record ✓ (Task 2), archetype → template ranking ✓ (Task 3), archetype → AI tone ✓ (Task 4), full onboarding resumability ✓ (Task 5), domain schema unblock ✓ (Task 6), domain capture ✓ (Task 7), real domain breakdown rendering ✓ (Task 8).

**Placeholder scan:** every step has literal, complete code — no "TBD"/"add validation"/"similar to Task N" placeholders. Task 7's Step 3 note about onboarding callers needing `domain: "other"` passed to the validator (but NOT to the actual insert) is a specific, concrete instruction with the exact reasoning, not a vague "handle this."

**Type consistency:** `OnboardingState.persistedStep: OnboardingStep | null` (Task 5) matches `setOnboardingStep(step: OnboardingStep)`'s parameter and `getResumeStep`'s cast. `DecisionCaptureInput.domain: string` (Task 7) is validated against `DECISION_DOMAINS` and threaded identically through `createAndSealDecision`'s parameter and the `decision_entries` insert. `DomainCalibration` (Task 8) matches `DomainBreakdownProps.breakdown`'s type exactly. `alreadyFiredFor`'s new `kind` parameter (Task 1) is threaded through both of its pre-existing call sites plus the two new ones added by Tasks 1 and 2.
