# Milestone 5 — Onboarding & Moments — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the full Verdict Zero onboarding flow (a fresh signup reaches a real, non-empty Today screen with a live Judgment Rating in minutes, entirely earned), a real ghost-state treatment for every currently-shippable empty screen, and the Receipts rules engine that watches metrics/habits for genuine statistical milestones.

**Scope decision, stated up front:** the brief in `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` (Milestone 5 section) bundles three things: (1) Verdict Zero onboarding, (2) ghost states for every empty screen in the experience doc's inventory, (3) the Receipts rules engine. Two of the ghost-state inventory rows — Card Wall and Weekly review — cannot be built honestly yet because their underlying screens don't exist (Week Card composition and the AI/form weekly-review flow are M4-continuation items, explicitly deferred in that milestone's completion notes). This plan builds ghost states for every screen that **does** exist today (Docket, Calibration curve, Brier trendline, Checklists, Habits, Metrics, Receipts ledger, AI surfaces) and explicitly defers the other two — they are not new scope lost here, they are the same M4 deferral surfacing again in a different section of the spec. The Receipts engine ships with two of its three rule types fully real and tested (new 90-day max, personal record); the third (trend crossing, "sustained 3 days") is deferred with its exact reasoning below rather than shipped as a guessed interpretation of an ambiguous spec line. The per-domain calibration breakdown (unlocks at 50 grades) has the same honest limitation M3 already hit for Blind Spot cards: the schema has no decision categorization/topic column, so there is no real "domain" to bucket by. It ships as a permanently-locked ghost state with a genuine progress meter, not a fake table — the "unlock" is a future schema addition, out of scope here.

**Architecture:**
- The onboarding flow is one route (`/onboarding`), one client-side stepper component driving seven step components, backed by Server Actions that are almost entirely **reuses of existing M2/M3/M4 infrastructure**: the seed decision and the One Live Wire decision both go through the exact same `decision_entries` insert shape `createAndSealDecision` already uses, the seed decision's grading calls the **existing, unmodified** `POST /decisions/:id/grade` endpoint (whose `GradingService` already resolves `seed` to 25% weight — no backend rating change needed at all), the checklist step reuses `requestChecklistDraft`/`createCustomChecklist`, and the AI-connect step reuses `saveProviderConfig`. The only genuinely new backend surface in this plan is the Receipts engine.
- Onboarding gating is a page-level redirect (matching every existing page's own `redirect("/login")` pattern, not a new middleware layer): `/` redirects to `/onboarding` when `users.onboarding_completed_at IS NULL`; `/onboarding` redirects to `/` once it is set. A light resumability check (`resolveResumeStep`, pure and unit-tested) inspects already-persisted state (archetype set? a seed decision already exists? a checklist already exists?) so a page reload mid-flow doesn't duplicate seed decisions or restart from scratch.
- Ghost states share one component, `GhostState`, so the "watermarked EXAMPLE preview + real progress meter + exactly one CTA" contract (experience doc §5.5) is enforced in one place rather than reimplemented per screen. Each screen passes its own small example preview as `children`.
- The Receipts engine runs synchronously on Today-page load (`GET /receipts/evaluate`, called alongside the existing `GET /ring/today`) rather than via new cron/queue infrastructure — this matches the spec's own delivery model exactly ("fires... on the next app open") and avoids building the queue infrastructure the M4 brief already earmarked to pair with M6's notification outbox instead.
- Settings → Unlocks is a one-tap override (`users.unlocked_everything_at`); every ghost-gated component checks it first and renders its real (possibly sparse) content instead of the locked state when set.

**Explicitly deferred (not built in this plan, and not silently — tracked as open follow-up work):**
- Card Wall and Weekly review ghost states — their underlying screens (Week Card, weekly review AI/form flow) don't exist yet; this is the same M4 deferral, not new scope dropped here.
- Receipts "trend crossing" rule (trailing 7-day mean crossing the trailing 90-day mean by ≥0.75σ, "sustained 3 days") — the exact sustain-window semantics are genuinely ambiguous in the spec (crossing measured from what baseline? does "sustained" mean 3 consecutive log days or 3 calendar days?) and guessing an interpretation risks shipping a rule that fires on the wrong signal, which is worse than not shipping it. New 90-day max and personal record (habit run length) are unambiguous and ship complete.
- Receipts "personal record" for **checklist** monthly completion rate (the spec lists two personal-record instances: best habit run length, and best monthly checklist completion rate). Only the habit-run-length instance ships in this plan; the checklist variant needs its own "which days count toward the denominator" definition (calendar days? only days the checklist wasn't archived?) that the other instance didn't need, and is deferred rather than guessed at, matching the trend-crossing reasoning above.
- Real per-domain calibration breakdown data — no `domain`/`category` column exists on `decision_entries`; the locked ghost state (with a correct, real progress meter toward 50 grades) ships, the "unlocked" real table does not and cannot until a future schema change adds decision categorization.
- Archetype-driven AI tone variation and checklist-template-pack filtering — the four seeded checklist templates (`morning-launch`, `pre-ship`, `weekly-shutdown`, `pre-decision`) don't map 1:1 onto the six archetype cards' named packs from the experience doc's table, and the AI tone variation would require per-archetype prompt engineering in the `apps/api` AI module. `users.archetype` is captured and stored exactly as specified (schema-critical); deeper personalization is deferred rather than faked with a mismatched mapping.
- Full onboarding resumability (persisting the exact in-progress step) — the lighter, derived-from-existing-state resumability described above is built; a dedicated "current onboarding step" column is not.

**Tech Stack:** Next.js Server Actions + direct Supabase RLS reads/writes (`apps/web`) for everything owner-CRUD (archetype, seed/live-wire/micro decisions, checklists, onboarding completion, unlock-everything) — no new `apps/api` endpoints needed for onboarding itself. One new NestJS module (`apps/api/src/modules/receipts`) for the Receipts engine, following the exact `SupabaseAuthGuard` + `SupabaseService` pattern already used by `ring` and `grading`. `motion` (Framer Motion) for the wax-seal and receipt-stamp animations, matching the existing Sealed Verdict reveal's motion style.

---

## File Structure

**supabase / schema:**
- Create: `supabase/migrations/0007_m5_onboarding_receipts.sql`
- Modify: `proof-os-schema.sql` (fold in `users.unlocked_everything_at`, `receipts.acknowledged_at`)

**apps/web (pure logic + tests):**
- Create: `apps/web/src/lib/calibration-unlock.ts` + `apps/web/test/calibration-unlock.test.ts`
- Create: `apps/web/src/lib/onboarding-validation.ts` + `apps/web/test/onboarding-validation.test.ts`

**apps/web (onboarding):**
- Create: `apps/web/src/lib/actions/onboarding.ts`
- Create: `apps/web/src/components/onboarding/onboarding-flow.tsx`
- Create: `apps/web/src/components/onboarding/step-archetype.tsx`
- Create: `apps/web/src/components/onboarding/step-connect-ai.tsx`
- Create: `apps/web/src/components/onboarding/step-verdict-zero.tsx`
- Create: `apps/web/src/components/onboarding/step-constitution.tsx`
- Create: `apps/web/src/components/onboarding/step-live-wire.tsx`
- Create: `apps/web/src/components/onboarding/step-checklist.tsx`
- Create: `apps/web/src/components/onboarding/step-receipt.tsx`
- Create: `apps/web/src/app/onboarding/page.tsx`
- Modify: `apps/web/src/app/page.tsx` (onboarding gate)

**apps/web (ghost states):**
- Create: `apps/web/src/components/ghost-state.tsx`
- Modify: `apps/web/src/app/globals.css` (`.ghost-watermark` treatment)
- Modify: `apps/web/src/components/docket-list.tsx`
- Modify: `apps/web/src/components/calibration-curve.tsx`
- Modify: `apps/web/src/components/checklists-manager.tsx`
- Modify: `apps/web/src/components/habits-manager.tsx`
- Modify: `apps/web/src/components/metrics-manager.tsx`

**apps/web (Judgment dossier):**
- Modify: `apps/web/src/lib/actions/decisions.ts` (add `getRatingHistory`, `getCalibrationUnlockProgress`)
- Create: `apps/web/src/components/brier-trendline.tsx`
- Create: `apps/web/src/components/domain-breakdown.tsx`
- Create: `apps/web/src/app/judgment/page.tsx`

**apps/web (Receipts):**
- Create: `apps/web/src/lib/actions/receipts.ts`
- Create: `apps/web/src/components/receipt-moment.tsx`
- Create: `apps/web/src/components/receipts-ledger.tsx`
- Create: `apps/web/src/app/receipts/page.tsx`
- Modify: `apps/web/src/app/page.tsx` (fetch + render any pending receipt takeover)

**apps/web (Unlocks):**
- Create: `apps/web/src/lib/actions/unlocks.ts`
- Create: `apps/web/src/components/unlocks-settings.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

**apps/web (nav):**
- Modify: `apps/web/src/components/today-view.tsx` (add Judgment/Receipts links)

**apps/api (Receipts engine):**
- Create: `apps/api/src/modules/receipts/stats.ts` + `apps/api/src/modules/receipts/stats.spec.ts`
- Create: `apps/api/src/modules/receipts/receipts.service.ts`
- Create: `apps/api/src/modules/receipts/receipts.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/receipts.e2e-spec.ts`
- Create: `apps/api/test/onboarding.e2e-spec.ts`

---

### Task 1: Schema — `unlocked_everything_at` and `receipts.acknowledged_at`

**Files:**
- Create: `supabase/migrations/0007_m5_onboarding_receipts.sql`
- Modify: `proof-os-schema.sql`

- [x] **Step 1: Write the migration**

Create `supabase/migrations/0007_m5_onboarding_receipts.sql`:

```sql
-- ============================================================================
-- Migration 0007: Milestone 5 -- Onboarding & Moments
--   - users.unlocked_everything_at: Settings -> Unlocks "Unlock everything"
--     one-tap override (proof-os-experience-design.md S5.5). NULL = normal
--     progressive-disclosure gating still applies.
--   - receipts.acknowledged_at: distinguishes the full-screen takeover queue
--     (NULL = not yet shown as a takeover) from the permanent Receipts
--     ledger (every row, acknowledged or not). The original schema had no
--     column for this because it predates M5's delivery-mechanism decision
--     ("fires... on the next app open" -- experience doc S5.4).
-- ============================================================================

ALTER TABLE users
  ADD COLUMN unlocked_everything_at TIMESTAMPTZ;

ALTER TABLE receipts
  ADD COLUMN acknowledged_at TIMESTAMPTZ;
```

- [x] **Step 2: Apply it to the running local Supabase instance**

Run: `psql postgresql://postgres:postgres@127.0.0.1:54332/postgres -f supabase/migrations/0007_m5_onboarding_receipts.sql`

Expected: `ALTER TABLE` printed twice, no errors.

- [x] **Step 3: Fold the same changes into the canonical schema file**

In `proof-os-schema.sql`, find the `users` table (search for `onboarding_completed_at TIMESTAMPTZ,`) and add the new column directly after it:

```sql
  -- Set when the Verdict Zero onboarding flow completes (The Receipt screen).
  -- NULL means onboarding is unfinished or was abandoned.
  onboarding_completed_at TIMESTAMPTZ,

  -- Settings -> Unlocks "Unlock everything" one-tap override (experience doc
  -- S5.5). NULL = normal progressive-disclosure gating (calibration curve at
  -- 10 grades, Brier trendline at 25, domain breakdown at 50, weekly review
  -- on the first Sunday) still applies. Set = every gated surface renders
  -- its real (possibly sparse) content immediately.
  unlocked_everything_at TIMESTAMPTZ,
```

Find the `receipts` table (search for `fired_at TIMESTAMPTZ NOT NULL DEFAULT now()`) and add the new column directly after it:

```sql
  fired_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- NULL = still queued for the next full-screen takeover (experience doc
  -- S5.4: "fires as a full-screen takeover on the next app open"). Set when
  -- the user dismisses it. Every row, acknowledged or not, is permanently
  -- visible in the Receipts ledger.
  acknowledged_at TIMESTAMPTZ
);
```

(Remove the old bare `);` that closed the table and replace it with the version above that includes the new column, keeping everything else in the table definition unchanged.)

- [x] **Step 4: Commit**

```bash
git add supabase/migrations/0007_m5_onboarding_receipts.sql proof-os-schema.sql
git commit -m "feat(schema): add users.unlocked_everything_at and receipts.acknowledged_at for M5"
```

---

### Task 2: Pure logic — calibration-curve unlock counting (max 2 sprints)

**Files:**
- Create: `apps/web/src/lib/calibration-unlock.ts`
- Test: `apps/web/test/calibration-unlock.test.ts`

The experience doc (§5.5) states the calibration curve unlocks at "10 graded decisions (max 2 sprints count)". `rating_state.graded_count` counts every grade unweighted (it drives the K-factor switch, a different concern). This is a separate counting rule: standard and seed grades always count; sprint grades count too, but only the first 2 — the rest don't move the counter further. `stakesTier` counts of graded decisions are cheap to query directly (grouped `decision_entries.stakes_tier` where `status = 'reviewed'`).

- [x] **Step 1: Write the failing test**

Create `apps/web/test/calibration-unlock.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { calibrationUnlockCount, CALIBRATION_UNLOCK_THRESHOLD } from "../src/lib/calibration-unlock";

describe("calibrationUnlockCount", () => {
  it("counts standard and seed grades in full", () => {
    expect(calibrationUnlockCount({ standard: 4, seed: 2, sprint: 0 })).toBe(6);
  });

  it("counts sprint grades in full up to 2", () => {
    expect(calibrationUnlockCount({ standard: 0, seed: 0, sprint: 2 })).toBe(2);
  });

  it("caps sprint grades at 2 even when there are more", () => {
    expect(calibrationUnlockCount({ standard: 0, seed: 0, sprint: 5 })).toBe(2);
  });

  it("combines all three tiers with the sprint cap applied", () => {
    // 3 standard + 1 seed + (5 sprint, capped at 2) = 6, not 9
    expect(calibrationUnlockCount({ standard: 3, seed: 1, sprint: 5 })).toBe(6);
  });

  it("exposes the unlock threshold as 10", () => {
    expect(CALIBRATION_UNLOCK_THRESHOLD).toBe(10);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @proof-os/web test -- calibration-unlock`
Expected: FAIL — `Cannot find module '../src/lib/calibration-unlock'`

- [x] **Step 3: Write the implementation**

Create `apps/web/src/lib/calibration-unlock.ts`:

```ts
export const CALIBRATION_UNLOCK_THRESHOLD = 10;
const MAX_SPRINTS_COUNTED = 2;

export interface GradedCountsByTier {
  standard: number;
  seed: number;
  sprint: number;
}

/**
 * Calibration curve unlock counter (experience doc S5.5: "10 graded
 * decisions, max 2 sprints count"). Standard and seed grades always count;
 * sprint grades count too, but only the first 2 -- this is deliberately
 * separate from rating_state.graded_count, which counts every grade
 * unweighted to drive the K-factor switch.
 */
export function calibrationUnlockCount(counts: GradedCountsByTier): number {
  return counts.standard + counts.seed + Math.min(counts.sprint, MAX_SPRINTS_COUNTED);
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @proof-os/web test -- calibration-unlock`
Expected: PASS (5 tests)

- [x] **Step 5: Commit**

```bash
git add apps/web/src/lib/calibration-unlock.ts apps/web/test/calibration-unlock.test.ts
git commit -m "feat(web): add calibration-curve unlock counting with the max-2-sprints cap"
```

---

### Task 3: Pure logic — onboarding resumability and micro-decision due date

**Files:**
- Create: `apps/web/src/lib/onboarding-validation.ts`
- Test: `apps/web/test/onboarding-validation.test.ts`

A page reload mid-onboarding shouldn't restart from step 1 or duplicate the seed decision. `resolveResumeStep` derives the correct step purely from already-persisted state (all of which the onboarding page already has to fetch to render anything). `microDecisionDueDate` computes the fixed 48-hour-out date for the One Live Wire micro-decision.

- [x] **Step 1: Write the failing test**

Create `apps/web/test/onboarding-validation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { resolveResumeStep, microDecisionDueDate, type OnboardingState } from "../src/lib/onboarding-validation";

const emptyState: OnboardingState = {
  hasArchetype: false,
  hasSeedDecision: false,
  hasLiveWireDecision: false,
  hasChecklist: false,
  onboardingCompletedAt: null,
};

describe("resolveResumeStep", () => {
  it("starts at archetype when nothing is done", () => {
    expect(resolveResumeStep(emptyState)).toBe("archetype");
  });

  it("moves to connect-ai once archetype is set", () => {
    expect(resolveResumeStep({ ...emptyState, hasArchetype: true })).toBe("connect-ai");
  });

  it("moves to verdict-zero once past connect-ai (there is no persisted marker for skip/connect, so archetype alone advances one step; verdict-zero begins as soon as archetype is set and we have not yet seeded a decision -- connect-ai is always shown once per fresh start)", () => {
    // connect-ai has no DB-persisted completion marker (skipping is a no-op),
    // so resumability treats "archetype set" as "show connect-ai next" and
    // relies on the stepper's own client state for the connect-ai -> verdict-zero
    // transition within a single session. A reload during connect-ai itself
    // re-shows connect-ai, which is idempotent (safe to skip or reconnect).
    expect(resolveResumeStep({ ...emptyState, hasArchetype: true })).toBe("connect-ai");
  });

  it("jumps to constitution once a seed decision exists", () => {
    expect(resolveResumeStep({ ...emptyState, hasArchetype: true, hasSeedDecision: true })).toBe(
      "constitution",
    );
  });

  it("jumps to live-wire once past constitution is implied by having a seed decision but no live-wire decision yet -- constitution has no persisted marker either, so it resolves the same as verdict-zero-complete", () => {
    expect(
      resolveResumeStep({ ...emptyState, hasArchetype: true, hasSeedDecision: true }),
    ).toBe("constitution");
  });

  it("jumps to checklist once the live-wire decision exists", () => {
    expect(
      resolveResumeStep({
        ...emptyState,
        hasArchetype: true,
        hasSeedDecision: true,
        hasLiveWireDecision: true,
      }),
    ).toBe("checklist");
  });

  it("jumps to receipt once the checklist exists", () => {
    expect(
      resolveResumeStep({
        ...emptyState,
        hasArchetype: true,
        hasSeedDecision: true,
        hasLiveWireDecision: true,
        hasChecklist: true,
      }),
    ).toBe("receipt");
  });

  it("returns done once onboarding is completed", () => {
    expect(
      resolveResumeStep({
        ...emptyState,
        hasArchetype: true,
        hasSeedDecision: true,
        hasLiveWireDecision: true,
        hasChecklist: true,
        onboardingCompletedAt: "2026-07-06T00:00:00Z",
      }),
    ).toBe("done");
  });
});

describe("microDecisionDueDate", () => {
  it("is exactly 2 days after the given date key", () => {
    expect(microDecisionDueDate("2026-07-06")).toBe("2026-07-08");
  });

  it("rolls over a month boundary correctly", () => {
    expect(microDecisionDueDate("2026-07-30")).toBe("2026-08-01");
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @proof-os/web test -- onboarding-validation`
Expected: FAIL — `Cannot find module '../src/lib/onboarding-validation'`

- [x] **Step 3: Write the implementation**

Create `apps/web/src/lib/onboarding-validation.ts`:

```ts
export type OnboardingStep =
  | "archetype"
  | "connect-ai"
  | "verdict-zero"
  | "constitution"
  | "live-wire"
  | "checklist"
  | "receipt"
  | "done";

export interface OnboardingState {
  hasArchetype: boolean;
  hasSeedDecision: boolean;
  hasLiveWireDecision: boolean;
  hasChecklist: boolean;
  onboardingCompletedAt: string | null;
}

/**
 * Derives which onboarding step to resume at from already-persisted state,
 * so a reload mid-flow does not restart from scratch or re-create the seed
 * decision. connect-ai and the Integrity Constitution screen have no
 * persisted completion marker of their own (skipping is a legitimate no-op
 * for connect-ai; the constitution screen is purely informational) -- both
 * resolve from the state of the step immediately after them.
 */
export function resolveResumeStep(state: OnboardingState): OnboardingStep {
  if (state.onboardingCompletedAt) return "done";
  if (state.hasChecklist) return "receipt";
  if (state.hasLiveWireDecision) return "checklist";
  if (state.hasSeedDecision) return "constitution";
  if (state.hasArchetype) return "connect-ai";
  return "archetype";
}

/** The One Live Wire micro-decision's fixed 48-hour review window. */
export function microDecisionDueDate(fromDateKey: string): string {
  const [y, m, d] = fromDateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 2);
  return dt.toISOString().slice(0, 10);
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @proof-os/web test -- onboarding-validation`
Expected: PASS (9 tests)

- [x] **Step 5: Commit**

```bash
git add apps/web/src/lib/onboarding-validation.ts apps/web/test/onboarding-validation.test.ts
git commit -m "feat(web): add onboarding resumability and micro-decision date logic"
```

---

### Task 4: `GhostState` shared component

**Files:**
- Create: `apps/web/src/components/ghost-state.tsx`
- Modify: `apps/web/src/app/globals.css`

Every empty screen in the experience doc's ghost-state inventory (§5.5) needs the same three things: a watermarked, desaturated EXAMPLE preview, an optional real progress meter, and exactly one CTA. One shared component enforces this shape; each screen supplies its own small preview as `children`.

- [x] **Step 1: Add the ghost-watermark CSS treatment**

In `apps/web/src/app/globals.css`, add after the `.glow-teal` block:

```css
.ghost-watermark {
  position: relative;
  opacity: 0.55;
  filter: grayscale(0.6);
  pointer-events: none;
  user-select: none;
}

.ghost-watermark::after {
  content: "EXAMPLE";
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: rotate(-18deg);
  font-size: 1.5rem;
  font-weight: 700;
  letter-spacing: 0.3em;
  color: var(--ink-muted);
  opacity: 0.5;
}
```

- [x] **Step 2: Write the component**

Create `apps/web/src/components/ghost-state.tsx`:

```tsx
import Link from "next/link";

interface GhostStateProps {
  copy: string;
  ctaLabel: string;
  ctaHref: string;
  progress?: { current: number; target: number; label: string };
  children: React.ReactNode;
}

/**
 * Shared shape for every empty/locked screen (experience doc S5.5): a
 * watermarked EXAMPLE preview, an optional real progress meter, one CTA,
 * and the exact copy line. Each caller supplies its own small preview
 * (an example 7-day grid, sparkline, checklist, curve, etc.) as children.
 */
export function GhostState({ copy, ctaLabel, ctaHref, progress, children }: GhostStateProps) {
  return (
    <div className="glass flex flex-col items-center gap-4 rounded-2xl px-5 py-8 text-center">
      <div className="ghost-watermark w-full">{children}</div>

      {progress && (
        <div className="flex w-full max-w-40 flex-col items-center gap-1">
          <span className="tabular text-[11px] text-ink-muted">{progress.label}</span>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-muted/20">
            <div
              className="gradient-accent h-full rounded-full"
              style={{ width: `${Math.min(100, (progress.current / progress.target) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <p className="text-sm text-ink-muted">{copy}</p>

      <Link href={ctaHref} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
        {ctaLabel}
      </Link>
    </div>
  );
}
```

- [x] **Step 3: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build (this component isn't wired into any screen yet, but must compile standalone)

- [x] **Step 4: Commit**

```bash
git add apps/web/src/components/ghost-state.tsx apps/web/src/app/globals.css
git commit -m "feat(web): add the shared GhostState component and ghost-watermark treatment"
```

---

### Task 5: Onboarding Server Actions

**Files:**
- Create: `apps/web/src/lib/actions/onboarding.ts`

Every write here reuses an existing table shape (`decision_entries`, `checklists`/`checklist_items`, `users`) under the same owner-CRUD RLS every other M2/M3 action already relies on. The seed decision's grading reuses the **existing** `/decisions/:id/grade` endpoint via the **existing** `submitGrade` from `apps/web/src/lib/grading.ts` — no backend change.

- [x] **Step 1: Write the actions**

Create `apps/web/src/lib/actions/onboarding.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { resolveStakesTier } from "@/lib/decision-validation";
import { microDecisionDueDate, type OnboardingState, type OnboardingStep } from "@/lib/onboarding-validation";
import { resolveResumeStep } from "@/lib/onboarding-validation";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function setArchetype(archetype: string): Promise<{ ok: boolean; error?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };
  if (!archetype.trim()) return { ok: false, error: "Pick one, or describe your own." };

  const { error } = await supabase.from("users").update({ archetype: archetype.trim() }).eq("id", user.id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export interface SeedDecisionInput {
  decisionSummary: string;
  chosenOption: string;
  expectedOutcome: string;
  confidencePct: number;
  actualOutcome: string;
  outcomeScore: 0 | 0.5 | 1;
}

/**
 * Verdict Zero (experience doc S5.3, step 2): a decision made 6+ months ago
 * with a known outcome, captured and graded in the same step. Confidence is
 * collected BEFORE the outcome in the UI (step-verdict-zero.tsx enforces the
 * order); by the time this action runs both are already known, so it seals
 * and returns the id for the caller to immediately grade via the existing
 * grading endpoint (submitGrade in @/lib/grading.ts) -- this action does not
 * grade, it only creates the sealed, seed-tagged decision.
 */
export async function createSeedDecision(
  input: Omit<SeedDecisionInput, "actualOutcome" | "outcomeScore">,
): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };
  if (!input.decisionSummary.trim()) return { ok: false, error: "Describe the decision." };
  if (!input.expectedOutcome.trim()) return { ok: false, error: "What did you expect to happen?" };
  if (input.confidencePct < 0 || input.confidencePct > 100) {
    return { ok: false, error: "Confidence must be between 0 and 100." };
  }

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const today = todayKeyInTimezone(timezone);

  const { data, error } = await supabase
    .from("decision_entries")
    .insert({
      user_id: user.id,
      decision_date: today,
      decision_summary: input.decisionSummary.trim(),
      chosen_option: input.chosenOption.trim() || "Chosen at the time",
      expected_outcome: input.expectedOutcome.trim(),
      confidence_pct: input.confidencePct,
      review_due_date: today,
      is_seed: true,
      stakes_tier: "seed",
      sealed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Failed." };

  return { ok: true, id: data.id };
}

export interface LiveWireDecisionInput {
  decisionSummary: string;
  chosenOption: string;
  expectedOutcome: string;
  confidencePct: number;
  reviewDueDate: string;
}

/** One Live Wire (experience doc S5.3, step 3): a real open decision, sealed. */
export async function createLiveWireDecision(
  input: LiveWireDecisionInput,
): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };
  if (!input.decisionSummary.trim()) return { ok: false, error: "Describe the decision." };
  if (!input.expectedOutcome.trim()) return { ok: false, error: "What do you expect to happen?" };

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const today = todayKeyInTimezone(timezone);
  const stakesTier = resolveStakesTier(today, input.reviewDueDate);

  const { data, error } = await supabase
    .from("decision_entries")
    .insert({
      user_id: user.id,
      decision_date: today,
      decision_summary: input.decisionSummary.trim(),
      chosen_option: input.chosenOption.trim(),
      expected_outcome: input.expectedOutcome.trim(),
      confidence_pct: input.confidencePct,
      review_due_date: input.reviewDueDate,
      stakes_tier: stakesTier,
      sealed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Failed." };

  return { ok: true, id: data.id };
}

/** The One Live Wire flow's 48-hour micro-decision, using the same action with a fixed due date. */
export async function createMicroDecision(
  input: Omit<LiveWireDecisionInput, "reviewDueDate">,
): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const today = todayKeyInTimezone(timezone);

  return createLiveWireDecision({ ...input, reviewDueDate: microDecisionDueDate(today) });
}

export interface OnboardingReceipt {
  ratingRounded: number;
  isProvisional: boolean;
  seedDecisionSummary: string | null;
  liveWireOpensOn: string | null;
  microDecisionOpensOn: string | null;
  checklistName: string | null;
  checklistItemCount: number;
  checklistKillerItemContent: string | null;
  ringClosedToday: boolean;
}

/** The Receipt screen (experience doc S5.3, step 5): everything built, every line real. */
export async function getOnboardingReceipt(): Promise<OnboardingReceipt> {
  const { supabase, user } = await requireUser();
  const empty: OnboardingReceipt = {
    ratingRounded: 1200,
    isProvisional: true,
    seedDecisionSummary: null,
    liveWireOpensOn: null,
    microDecisionOpensOn: null,
    checklistName: null,
    checklistItemCount: 0,
    checklistKillerItemContent: null,
    ringClosedToday: false,
  };
  if (!user) return empty;

  const { data: rating } = await supabase
    .from("rating_current")
    .select("rating, is_provisional")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: decisions } = await supabase
    .from("decision_entries")
    .select("decision_summary, review_due_date, stakes_tier, is_seed")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  const seed = decisions?.find((d) => d.is_seed) ?? null;
  const liveWire = decisions?.find((d) => !d.is_seed && d.stakes_tier === "standard") ?? null;
  const micro = decisions?.find((d) => !d.is_seed && d.stakes_tier === "sprint") ?? null;

  const { data: checklists } = await supabase
    .from("checklists")
    .select("id, name, checklist_items(content, is_killer_item)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1);
  const checklist = checklists?.[0] ?? null;
  const killer = checklist?.checklist_items.find((i) => i.is_killer_item) ?? null;

  return {
    ratingRounded: rating ? Math.round(Number(rating.rating)) : 1200,
    isProvisional: rating?.is_provisional ?? true,
    seedDecisionSummary: seed?.decision_summary ?? null,
    liveWireOpensOn: liveWire?.review_due_date ?? null,
    microDecisionOpensOn: micro?.review_due_date ?? null,
    checklistName: checklist?.name ?? null,
    checklistItemCount: checklist?.checklist_items.length ?? 0,
    checklistKillerItemContent: killer?.content ?? null,
    ringClosedToday: (decisions?.length ?? 0) > 0,
  };
}

export async function completeOnboarding(): Promise<{ ok: boolean; error?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("users")
    .update({ onboarding_completed_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/");
  return { ok: true };
}

/** Server-side resume-step resolution, used by /onboarding/page.tsx. */
export async function getResumeStep(): Promise<OnboardingStep> {
  const { supabase, user } = await requireUser();
  if (!user) return "archetype";

  const { data: profile } = await supabase
    .from("users")
    .select("archetype, onboarding_completed_at")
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
  };

  return resolveResumeStep(state);
}
```

- [x] **Step 2: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 3: Commit**

```bash
git add apps/web/src/lib/actions/onboarding.ts
git commit -m "feat(web): add onboarding Server Actions (seed/live-wire/micro decisions, receipt, resume)"
```

---

### Task 6: Onboarding step components and the stepper shell

**Files:**
- Create: `apps/web/src/components/onboarding/step-archetype.tsx`
- Create: `apps/web/src/components/onboarding/step-connect-ai.tsx`
- Create: `apps/web/src/components/onboarding/step-verdict-zero.tsx`
- Create: `apps/web/src/components/onboarding/step-constitution.tsx`
- Create: `apps/web/src/components/onboarding/step-live-wire.tsx`
- Create: `apps/web/src/components/onboarding/step-checklist.tsx`
- Create: `apps/web/src/components/onboarding/step-receipt.tsx`
- Create: `apps/web/src/components/onboarding/onboarding-flow.tsx`

- [x] **Step 1: Pick Your Proof**

Create `apps/web/src/components/onboarding/step-archetype.tsx`:

```tsx
"use client";

import { useState } from "react";
import { setArchetype } from "@/lib/actions/onboarding";

const CARDS = [
  { copy: "I start strong and fade by week 3.", suggestion: "Suggested: a daily anchor habit." },
  {
    copy: "I trust my gut, but I've never checked its batting average.",
    suggestion: "Suggested: track decisions sealed and their hit rate.",
  },
  {
    copy: "I build the perfect system, then don't run it.",
    suggestion: "Suggested: a checklist runs / runs-per-week metric.",
  },
  { copy: "I say yes to everything and lose the week.", suggestion: "Suggested: track deep-work hours." },
  {
    copy: "I'm confident in the room and wrong in the postmortem.",
    suggestion: "Suggested: track verdicts graded and calibration gap.",
  },
  {
    copy: "I'm busy every day and can't prove any of it mattered.",
    suggestion: "Suggested: one tracked metric, logged daily.",
  },
];

export function StepArchetype({ onDone }: { onDone: () => void }) {
  const [freeText, setFreeText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(value: string) {
    setSaving(true);
    setError(null);
    const result = await setArchetype(value);
    setSaving(false);
    if (!result.ok) {
      setError(result.error ?? "Could not save.");
      return;
    }
    onDone();
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">Which of these is you?</h1>
      <div className="flex flex-col gap-2">
        {CARDS.map((card) => (
          <button
            key={card.copy}
            disabled={saving}
            onClick={() => pick(card.copy)}
            className="glass flex flex-col gap-1 rounded-2xl px-4 py-3 text-left"
          >
            <span className="text-sm text-ink">{card.copy}</span>
            <span className="text-xs text-ink-muted">{card.suggestion}</span>
          </button>
        ))}
      </div>
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Or describe your own</label>
        <textarea
          value={freeText}
          onChange={(e) => setFreeText(e.target.value)}
          rows={2}
          className="bg-transparent text-sm text-ink outline-none"
        />
        <button
          disabled={saving || !freeText.trim()}
          onClick={() => pick(freeText)}
          className="gradient-accent rounded-xl py-2 text-sm font-medium text-bg"
        >
          Use this
        </button>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
```

- [x] **Step 2: Connect your AI (skippable)**

Create `apps/web/src/components/onboarding/step-connect-ai.tsx`:

```tsx
"use client";

import { useState } from "react";
import { saveProviderConfig } from "@/lib/actions/ai-provider";

const PROVIDER_DEFAULT_MODELS: Record<string, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5",
  google: "gemini-2.5-flash",
  openrouter: "anthropic/claude-sonnet-5",
  custom: "",
};

export function StepConnectAi({ onDone }: { onDone: (connected: boolean) => void }) {
  const [provider, setProvider] = useState<"anthropic" | "openai" | "google" | "openrouter" | "custom">(
    "google",
  );
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(PROVIDER_DEFAULT_MODELS.google);
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleConnect() {
    setStatus("saving");
    setError(null);
    const result = await saveProviderConfig({
      provider,
      baseUrl: provider === "custom" ? baseUrl.trim() : null,
      apiKey,
      model: model.trim(),
      backgroundModel: null,
    });
    if (!result.ok) {
      setStatus("error");
      setError(result.error ?? "Could not verify this key.");
      return;
    }
    onDone(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">Whose AI runs this?</h1>
      <p className="text-sm text-ink-muted">
        Proof OS runs on your own AI — your key, your provider, your data.
      </p>

      <div className="glass flex flex-col gap-3 rounded-2xl p-4">
        <select
          value={provider}
          onChange={(e) => {
            const p = e.target.value as typeof provider;
            setProvider(p);
            setModel(PROVIDER_DEFAULT_MODELS[p]);
          }}
          className="bg-transparent text-sm text-ink outline-none"
        >
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI</option>
          <option value="google">Google</option>
          <option value="openrouter">OpenRouter</option>
          <option value="custom">Custom (OpenAI-compatible)</option>
        </select>
        {provider === "custom" && (
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="Base URL"
            className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        )}
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="API key"
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Model"
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={handleConnect}
          disabled={status === "saving" || !apiKey}
          className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
        >
          {status === "saving" ? "Verifying…" : "Verify and connect"}
        </button>
      </div>

      <button onClick={() => onDone(false)} className="text-sm text-ink-muted underline">
        Skip — I'll use the form version of every AI step
      </button>
    </div>
  );
}
```

- [x] **Step 3: The Integrity Constitution screen**

Create `apps/web/src/components/onboarding/step-constitution.tsx`:

```tsx
const LAWS = [
  "Nothing counts from opening or reading the app — only completed acts.",
  "Money can never buy a ring day, a freeze, or rating — ever.",
  'Self-reports pay nothing: grading yourself "bad" costs exactly nothing vs "good".',
  "Confidence % and expected outcome are immutable once sealed.",
  "Every celebratory moment carries a tappable receipt.",
  "Notifications only ever reference an artifact the user created.",
];

export function StepConstitution({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">How the game can't lie to you</h1>
      <p className="text-sm text-ink-muted">Six laws. They bind the product, not you.</p>
      <div className="glass flex flex-col divide-y divide-ink-muted/15 rounded-2xl px-4">
        {LAWS.map((law, i) => (
          <div key={law} className="flex gap-3 py-3">
            <span className="tabular text-sm text-ink-muted">{i + 1}</span>
            <span className="text-sm text-ink">{law}</span>
          </div>
        ))}
      </div>
      <button onClick={onDone} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
        Understood
      </button>
    </div>
  );
}
```

- [x] **Step 4: Verdict Zero (retro seed decision)**

Create `apps/web/src/components/onboarding/step-verdict-zero.tsx`:

```tsx
"use client";

import { useState } from "react";
import { createSeedDecision } from "@/lib/actions/onboarding";
import { submitGrade } from "@/lib/grading";

type Phase = "capture" | "outcome";

export function StepVerdictZero({ onDone }: { onDone: (ratingDelta: number) => void }) {
  const [phase, setPhase] = useState<Phase>("capture");
  const [decisionSummary, setDecisionSummary] = useState("");
  const [chosenOption, setChosenOption] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [actualOutcome, setActualOutcome] = useState("");
  const [outcomeScore, setOutcomeScore] = useState<0 | 0.5 | 1 | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Confidence is captured and locked in the "capture" phase, BEFORE this
  // phase ever asks what happened -- the exact ordering the experience doc
  // requires ("Before we get to how it turned out -- at the moment you
  // decided, how sure were you?").
  async function handleGrade() {
    if (outcomeScore === null) {
      setError("Grade the outcome first.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const created = await createSeedDecision({ decisionSummary, chosenOption, expectedOutcome, confidencePct });
    if (!created.ok || !created.id) {
      setSubmitting(false);
      setError(created.error ?? "Could not save.");
      return;
    }
    const graded = await submitGrade(created.id, {
      actualOutcome,
      outcomeScore,
      wasGoodDecision: null,
      lesson: null,
    });
    setSubmitting(false);
    if ("error" in graded) {
      setError(graded.error);
      return;
    }
    onDone(graded.delta);
  }

  if (phase === "capture") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">A decision from 6+ months ago</h1>
        <p className="text-sm text-ink-muted">One with a known outcome — you already know how it went.</p>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What did you decide?</label>
          <textarea
            value={decisionSummary}
            onChange={(e) => setDecisionSummary(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What you went with</label>
          <input
            value={chosenOption}
            onChange={(e) => setChosenOption(e.target.value)}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">
            What you expected to happen
          </label>
          <textarea
            value={expectedOutcome}
            onChange={(e) => setExpectedOutcome(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-3 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">
            Before we get to how it turned out — at the moment you decided, how sure were you?
          </label>
          <input
            type="range"
            min={0}
            max={100}
            value={confidencePct}
            onChange={(e) => setConfidencePct(Number(e.target.value))}
          />
          <div className="tabular text-2xl font-semibold text-ink">{confidencePct}%</div>
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={() => setPhase("outcome")}
          disabled={!decisionSummary.trim() || !expectedOutcome.trim()}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          Now, what happened?
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">What actually happened?</h1>
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <textarea
          value={actualOutcome}
          onChange={(e) => setActualOutcome(e.target.value)}
          rows={3}
          className="bg-transparent text-sm text-ink outline-none"
        />
      </div>
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Outcome</label>
        <div className="flex gap-2">
          {[
            { label: "Missed", value: 0 as const },
            { label: "Partial", value: 0.5 as const },
            { label: "Hit", value: 1 as const },
          ].map((opt) => (
            <button
              key={opt.label}
              onClick={() => setOutcomeScore(opt.value)}
              className={`flex-1 rounded-xl py-2 text-sm ${
                outcomeScore === opt.value ? "gradient-accent text-bg" : "glass text-ink-muted"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-ink-muted">
        Seed decision — graded in hindsight, so it moves your rating at 25% weight.
      </p>
      {error && <p className="text-sm text-rating-down">{error}</p>}
      <button
        onClick={handleGrade}
        disabled={submitting}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        {submitting ? "Grading…" : "Grade it"}
      </button>
    </div>
  );
}
```

- [x] **Step 5: One Live Wire (real decision + micro-decision)**

Create `apps/web/src/components/onboarding/step-live-wire.tsx`:

```tsx
"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { createLiveWireDecision, createMicroDecision } from "@/lib/actions/onboarding";

type Phase = "seal" | "sealed" | "micro" | "micro-done";

export function StepLiveWire({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>("seal");
  const [decisionSummary, setDecisionSummary] = useState("");
  const [chosenOption, setChosenOption] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [reviewDueDate, setReviewDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [opensOn, setOpensOn] = useState<string | null>(null);
  const [microSummary, setMicroSummary] = useState("");
  const [microConfidence, setMicroConfidence] = useState(70);
  const [microOpensOn, setMicroOpensOn] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSeal() {
    if (!decisionSummary.trim() || !expectedOutcome.trim()) {
      setError("Fill in the decision and what you expect to happen.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await createLiveWireDecision({
      decisionSummary,
      chosenOption,
      expectedOutcome,
      confidencePct,
      reviewDueDate,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Could not seal.");
      return;
    }
    setOpensOn(reviewDueDate);
    setPhase("sealed");
  }

  async function handleMicro() {
    if (!microSummary.trim()) {
      setError("Name a small, checkable call.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await createMicroDecision({
      decisionSummary: microSummary,
      chosenOption: "",
      expectedOutcome: microSummary,
      confidencePct: microConfidence,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Could not seal.");
      return;
    }
    setMicroOpensOn(result.id ? reviewDueDate : null);
    setPhase("micro-done");
  }

  if (phase === "seal") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">Seal one real open decision</h1>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Decision</label>
          <textarea
            value={decisionSummary}
            onChange={(e) => setDecisionSummary(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What you're going with</label>
          <input
            value={chosenOption}
            onChange={(e) => setChosenOption(e.target.value)}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Expected outcome</label>
          <textarea
            value={expectedOutcome}
            onChange={(e) => setExpectedOutcome(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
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
          {submitting ? "Sealing…" : "Seal it"}
        </button>
      </div>
    );
  }

  if (phase === "sealed") {
    return (
      <div className="flex flex-col items-center gap-4">
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
          className="glass flex h-24 w-24 items-center justify-center rounded-full"
        >
          <div className="gradient-accent h-16 w-16 rounded-full" />
        </motion.div>
        <p className="text-sm text-ink-muted">Opens {opensOn}. We'll come get you.</p>
        <button
          onClick={() => setPhase("micro")}
          className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg"
        >
          One more — a two-day call
        </button>
      </div>
    );
  }

  if (phase === "micro") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">A small, checkable call</h1>
        <p className="text-sm text-ink-muted">Something you'll know the answer to within two days.</p>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <textarea
            value={microSummary}
            onChange={(e) => setMicroSummary(e.target.value)}
            placeholder="Will the client sign by Friday?"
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
            value={microConfidence}
            onChange={(e) => setMicroConfidence(Number(e.target.value))}
          />
          <div className="tabular text-2xl font-semibold text-ink">{microConfidence}%</div>
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={handleMicro}
          disabled={submitting}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          {submitting ? "Sealing…" : "Seal the two-day call"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Two decisions sealed. Your first verdict lands in two days.
      </p>
      <button onClick={onDone} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
        Continue
      </button>
    </div>
  );
}
```

- [x] **Step 6: Checklist from a confession**

Create `apps/web/src/components/onboarding/step-checklist.tsx`:

```tsx
"use client";

import { useState } from "react";
import { requestChecklistDraft } from "@/lib/actions/checklist-draft";
import { createCustomChecklist } from "@/lib/actions/checklists";

interface DraftItem {
  content: string;
  isKiller: boolean;
}

export function StepChecklist({
  hasProviderConfig,
  onDone,
}: {
  hasProviderConfig: boolean;
  onDone: () => void;
}) {
  const [confession, setConfession] = useState("");
  const [name, setName] = useState("My checklist");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [original, setOriginal] = useState<DraftItem[]>([]);
  const [status, setStatus] = useState<"idle" | "drafting" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  const hasEdited = JSON.stringify(items) !== JSON.stringify(original);

  async function handleDraft() {
    setStatus("drafting");
    setError(null);
    const result = await requestChecklistDraft(confession);
    setStatus("idle");
    if (!result.ok) {
      setError(
        result.kind === "refusal"
          ? "The AI declined this one — write your own items below."
          : result.message,
      );
      const manual: DraftItem[] = [{ content: "", isKiller: false }];
      setItems(manual);
      setOriginal(manual);
      return;
    }
    setName(result.draft.name);
    const drafted = result.draft.items.map((i) => ({ content: i.content, isKiller: i.is_killer_item }));
    setItems(drafted);
    setOriginal(drafted);
  }

  function startManual() {
    const manual: DraftItem[] = [{ content: "", isKiller: false }];
    setItems(manual);
    setOriginal(manual);
  }

  function updateItem(index: number, content: string) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, content } : it)));
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSave() {
    setStatus("saving");
    const result = await createCustomChecklist({
      name,
      checklistType: "do_confirm",
      items: items.map((i) => ({ content: i.content, isKiller: i.isKiller })),
    });
    setStatus("idle");
    if (!result.ok) {
      setError(result.error ?? "Could not save.");
      return;
    }
    onDone();
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">Finish this sentence</h1>
        <p className="text-sm text-ink-muted">The way I usually blow it is ___.</p>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <textarea
            value={confession}
            onChange={(e) => setConfession(e.target.value)}
            rows={3}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        {hasProviderConfig ? (
          <button
            onClick={handleDraft}
            disabled={status === "drafting" || !confession.trim()}
            className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
          >
            {status === "drafting" ? "Drafting…" : "Draft with AI"}
          </button>
        ) : (
          <button onClick={startManual} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
            Build it myself
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">{name}</h1>
      <div className="flex flex-col gap-2">
        {items.map((item, i) => (
          <div key={i} className="glass flex items-center gap-2 rounded-2xl px-4 py-2">
            <input
              value={item.content}
              onChange={(e) => updateItem(i, e.target.value)}
              className="flex-1 bg-transparent text-sm text-ink outline-none"
            />
            {item.isKiller && <span className="gradient-text text-[9px] font-semibold uppercase">Killer</span>}
            <button onClick={() => removeItem(i)} className="text-xs text-ink-muted underline">
              Cut
            </button>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-muted">
        {hasEdited ? "Edited — ready to save." : "Edit or cut at least one item. Cut what isn't yours."}
      </p>
      {error && <p className="text-sm text-rating-down">{error}</p>}
      <button
        onClick={handleSave}
        disabled={!hasEdited || status === "saving"}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg disabled:opacity-40"
      >
        {status === "saving" ? "Saving…" : "Save this checklist"}
      </button>
    </div>
  );
}
```

- [x] **Step 7: The Receipt screen**

Create `apps/web/src/components/onboarding/step-receipt.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { getOnboardingReceipt, completeOnboarding, type OnboardingReceipt } from "@/lib/actions/onboarding";
import { useRouter } from "next/navigation";

export function StepReceipt() {
  const router = useRouter();
  const [receipt, setReceipt] = useState<OnboardingReceipt | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getOnboardingReceipt().then(setReceipt);
  }, []);

  async function handleEnter() {
    setSubmitting(true);
    await completeOnboarding();
    router.push("/");
  }

  if (!receipt) return null;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">What you just built</h1>
      <div className="glass flex flex-col gap-3 rounded-2xl p-5 text-sm text-ink">
        <div>
          Judgment Rating: {receipt.isProvisional && "~"}
          {receipt.ratingRounded}, seed-tagged
          {receipt.seedDecisionSummary && (
            <span className="text-ink-muted"> · from “{receipt.seedDecisionSummary}”</span>
          )}
        </div>
        <div>
          2 decisions sealed
          {receipt.liveWireOpensOn && receipt.microDecisionOpensOn && (
            <span className="text-ink-muted">
              {" "}
              (opens {receipt.microDecisionOpensOn}, {receipt.liveWireOpensOn})
            </span>
          )}
        </div>
        <div>
          1 checklist
          {receipt.checklistName && (
            <span className="text-ink-muted">
              {" "}
              — {receipt.checklistName}, {receipt.checklistItemCount} items
              {receipt.checklistKillerItemContent && `, 1 killer item`}
            </span>
          )}
        </div>
        <div>Day 1 ring: {receipt.ringClosedToday ? "closed" : "open"}.</div>
      </div>
      <p className="text-sm text-ink-muted">Nothing here was given. Everything is checkable.</p>
      <button
        onClick={handleEnter}
        disabled={submitting}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        {submitting ? "Entering…" : "Enter Proof OS"}
      </button>
    </div>
  );
}
```

- [x] **Step 8: The stepper shell**

Create `apps/web/src/components/onboarding/onboarding-flow.tsx`:

```tsx
"use client";

import { useState } from "react";
import type { OnboardingStep } from "@/lib/onboarding-validation";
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

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-5 py-10">
      {step === "archetype" && <StepArchetype onDone={() => setStep("connect-ai")} />}
      {step === "connect-ai" && (
        <StepConnectAi
          onDone={(connected) => {
            setHasProviderConfig(connected);
            setStep("verdict-zero");
          }}
        />
      )}
      {step === "verdict-zero" && <StepVerdictZero onDone={() => setStep("constitution")} />}
      {step === "constitution" && <StepConstitution onDone={() => setStep("live-wire")} />}
      {step === "live-wire" && <StepLiveWire onDone={() => setStep("checklist")} />}
      {step === "checklist" && (
        <StepChecklist hasProviderConfig={hasProviderConfig} onDone={() => setStep("receipt")} />
      )}
      {step === "receipt" && <StepReceipt />}
    </main>
  );
}
```

- [x] **Step 9: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 10: Commit**

```bash
git add apps/web/src/components/onboarding
git commit -m "feat(web): add the Verdict Zero onboarding step components and stepper shell"
```

---

### Task 7: Onboarding page and gating

**Files:**
- Create: `apps/web/src/app/onboarding/page.tsx`
- Modify: `apps/web/src/app/page.tsx`

- [x] **Step 1: Create the onboarding page**

Create `apps/web/src/app/onboarding/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getResumeStep } from "@/lib/actions/onboarding";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const step = await getResumeStep();
  if (step === "done") redirect("/");

  return <OnboardingFlow initialStep={step} />;
}
```

- [x] **Step 2: Gate the Today screen on onboarding completion**

In `apps/web/src/app/page.tsx`, change:

```tsx
  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
```

to:

```tsx
  const { data: profile } = await supabase
    .from("users")
    .select("timezone, onboarding_completed_at")
    .eq("id", user.id)
    .single();
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const timezone = profile?.timezone ?? "UTC";
```

- [x] **Step 3: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 4: Verify against the live system**

A fresh signup (no `onboarding_completed_at`) hitting `/` must redirect to `/onboarding`; completing the flow (or reloading mid-flow and resuming via `getResumeStep`) must land back on `/` with `onboarding_completed_at` set. This is proven for real in Task 15's e2e test (`apps/api/test/onboarding.e2e-spec.ts`), which drives the exact same Postgres operations these Server Actions perform under a real signed-in session — the standard verification substitute in this codebase for flows that would otherwise need a real browser (see `CLAUDE.md`'s carried-forward open items).

- [x] **Step 5: Commit**

```bash
git add apps/web/src/app/onboarding/page.tsx apps/web/src/app/page.tsx
git commit -m "feat(web): gate the Today screen on onboarding completion, add /onboarding"
```

---

### Task 8: Ghost states for existing empty screens

**Files:**
- Modify: `apps/web/src/components/docket-list.tsx`
- Modify: `apps/web/src/components/calibration-curve.tsx`
- Modify: `apps/web/src/components/checklists-manager.tsx`
- Modify: `apps/web/src/components/habits-manager.tsx`
- Modify: `apps/web/src/components/metrics-manager.tsx`

- [x] **Step 1: Docket empty state**

In `apps/web/src/components/docket-list.tsx`, replace the existing empty-state block:

```tsx
  if (items.length === 0) {
    return (
      <div className="glass flex flex-col items-center gap-3 rounded-2xl px-5 py-10 text-center">
        <p className="text-sm text-ink-muted">Nothing is due.</p>
        <Link href="/decisions/new" className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
          Seal a decision
        </Link>
      </div>
    );
  }
```

with:

```tsx
  if (items.length === 0) {
    return (
      <GhostState
        copy="Nothing is due. Seal a decision to start your Docket."
        ctaLabel="Seal a decision"
        ctaHref="/decisions/new"
      >
        <div className="glass rounded-2xl px-4 py-3.5 text-left">
          <div className="text-sm text-ink">Example: Whether to raise the price</div>
          <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
            <span>Sealed March 12</span>
            <span className="tabular blur-[12px] select-none">85%</span>
          </div>
        </div>
      </GhostState>
    );
  }
```

Add the import at the top of the file:

```tsx
import { GhostState } from "@/components/ghost-state";
```

- [x] **Step 2: Calibration curve ghost state**

Replace the full contents of `apps/web/src/components/calibration-curve.tsx`:

```tsx
import type { CalibrationBucket } from "@/lib/actions/decisions";
import { GhostState } from "@/components/ghost-state";
import { CALIBRATION_UNLOCK_THRESHOLD } from "@/lib/calibration-unlock";

interface CalibrationCurveProps {
  buckets: CalibrationBucket[];
  gradedCount: number;
  unlockedEverything: boolean;
}

const EXAMPLE_BUCKETS = [
  { bucket: 50, hitRate: 48 },
  { bucket: 60, hitRate: 55 },
  { bucket: 70, hitRate: 68 },
  { bucket: 80, hitRate: 71 },
  { bucket: 90, hitRate: 77 },
];

export function CalibrationCurve({ buckets, gradedCount, unlockedEverything }: CalibrationCurveProps) {
  if (gradedCount < CALIBRATION_UNLOCK_THRESHOLD && !unlockedEverything) {
    return (
      <GhostState
        copy={`Your calibration curve appears after 10 graded decisions — ${gradedCount}/10.`}
        ctaLabel="Grade what's due"
        ctaHref="/docket"
        progress={{ current: gradedCount, target: CALIBRATION_UNLOCK_THRESHOLD, label: `${gradedCount}/10 graded` }}
      >
        <div className="flex items-end gap-2" style={{ height: 100 }}>
          {EXAMPLE_BUCKETS.map((b) => (
            <div key={b.bucket} className="flex flex-1 flex-col items-center gap-1">
              <div className="gradient-accent w-full rounded-t" style={{ height: `${b.hitRate}%` }} />
              <span className="tabular text-[10px] text-ink-muted">{b.bucket}%</span>
            </div>
          ))}
        </div>
      </GhostState>
    );
  }

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-xs uppercase tracking-wide text-ink-muted">Calibration curve</div>
      <div className="flex items-end gap-2" style={{ height: 120 }}>
        {buckets.map((b) => (
          <div key={b.bucket} className="flex flex-1 flex-col items-center gap-1">
            <div
              className="gradient-accent w-full rounded-t"
              style={{ height: `${Math.max(4, b.hitRate)}%` }}
              title={`${b.hitRate}% hit rate across ${b.n}`}
            />
            <span className="tabular text-[10px] text-ink-muted">{b.bucket}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

(Callers of `<CalibrationCurve>` will need `unlockedEverything` — this is wired in Task 9, when the component is first actually rendered on the new `/judgment` page. It was never rendered anywhere before this plan — see the codebase survey in this plan's research: `CalibrationCurve` was an orphaned M3 component.)

- [x] **Step 3: Checklists empty state**

In `apps/web/src/components/checklists-manager.tsx`, add the import:

```tsx
import { GhostState } from "@/components/ghost-state";
```

Replace:

```tsx
        {checklists.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No checklists yet — start from a template above.
          </div>
        )}
```

with:

```tsx
        {checklists.length === 0 && (
          <GhostState
            copy="Describe a failure in one sentence. Get a checklist."
            ctaLabel="Draft from a confession"
            ctaHref="#draft"
          >
            <div className="glass flex flex-col gap-1 rounded-2xl px-4 py-3 text-left text-xs text-ink">
              <div>Review today's calendar for commitments and conflicts.</div>
              <div>Write down the single must-win outcome for today.</div>
              <div>Block the first 90 minutes for it.</div>
            </div>
          </GhostState>
        )}
```

- [x] **Step 4: Habits empty state**

In `apps/web/src/components/habits-manager.tsx`, add the import and replace:

```tsx
import { GhostState } from "@/components/ghost-state";
```

```tsx
        {habits.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No habits yet — add your first one above.
          </div>
        )}
```

with:

```tsx
        {habits.length === 0 && (
          <GhostState copy="One habit is enough to close the ring." ctaLabel="Add a habit" ctaHref="#add">
            <div className="flex justify-center gap-1.5">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className={`h-4 w-4 rounded ${i < 5 ? "gradient-accent" : "bg-ink-muted/20"}`} />
              ))}
            </div>
          </GhostState>
        )}
```

- [x] **Step 5: Metrics empty state**

In `apps/web/src/components/metrics-manager.tsx`, add the import and replace:

```tsx
import { GhostState } from "@/components/ghost-state";
```

```tsx
        {metrics.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No metrics yet — add your first one above.
          </div>
        )}
```

with:

```tsx
        {metrics.length === 0 && (
          <GhostState
            copy="Two entries make a line. Five make a trend."
            ctaLabel="Add a metric"
            ctaHref="#add"
          >
            <svg viewBox="0 0 100 30" className="h-8 w-full">
              <polyline
                points="0,25 20,20 40,22 60,10 80,14 100,5"
                fill="none"
                stroke="var(--accent-teal)"
                strokeWidth="2"
              />
            </svg>
          </GhostState>
        )}
```

- [x] **Step 6: AI-surfaces-no-key copy, matched to the ghost-state inventory**

The experience doc's ghost-state row for "AI surfaces (no key)" specifies exact copy and a CTA ("Connect your AI" / "Runs on your own key. Connect a provider in Settings.") that `checklists-manager.tsx`'s existing no-key message predates and doesn't match. In `apps/web/src/components/checklists-manager.tsx`, replace:

```tsx
        <div className="glass rounded-2xl px-4 py-3 text-xs text-ink-muted">
          Connect an AI provider in Settings to draft checklists from a description.
        </div>
```

with:

```tsx
        <div className="glass flex items-center justify-between rounded-2xl px-4 py-3 text-xs text-ink-muted">
          <span>Runs on your own key.</span>
          <Link href="/settings" className="underline">
            Connect your AI
          </Link>
        </div>
```

Add the import at the top of the file: `import Link from "next/link";`

- [x] **Step 7: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build (the `CalibrationCurve` prop-shape change is not yet a build error because it isn't called anywhere yet — Task 9 wires the one caller)

- [x] **Step 8: Commit**

```bash
git add apps/web/src/components/docket-list.tsx apps/web/src/components/calibration-curve.tsx apps/web/src/components/checklists-manager.tsx apps/web/src/components/habits-manager.tsx apps/web/src/components/metrics-manager.tsx
git commit -m "feat(web): real ghost states for Docket, Checklists, Habits, and Metrics empty states"
```

---

### Task 9: Judgment dossier page

**Files:**
- Modify: `apps/web/src/lib/actions/decisions.ts`
- Create: `apps/web/src/components/brier-trendline.tsx`
- Create: `apps/web/src/components/domain-breakdown.tsx`
- Create: `apps/web/src/app/judgment/page.tsx`

- [x] **Step 1: Add rating-history and calibration-unlock-progress reads**

In `apps/web/src/lib/actions/decisions.ts`, add at the end of the file:

```ts

export interface RatingHistoryPoint {
  createdAt: string;
  brier: number;
}

export async function getRatingHistory(): Promise<RatingHistoryPoint[]> {
  const { supabase, user } = await requireUser();
  if (!user) return [];

  const { data } = await supabase
    .from("rating_history")
    .select("created_at, brier")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  return (data ?? []).map((r) => ({ createdAt: r.created_at, brier: Number(r.brier) }));
}

export interface CalibrationUnlockProgress {
  count: number;
  threshold: number;
}

export async function getCalibrationUnlockProgress(): Promise<CalibrationUnlockProgress> {
  const { supabase, user } = await requireUser();
  if (!user) return { count: 0, threshold: CALIBRATION_UNLOCK_THRESHOLD };

  const { data } = await supabase
    .from("decision_entries")
    .select("stakes_tier")
    .eq("user_id", user.id)
    .eq("status", "reviewed");

  const counts = { standard: 0, seed: 0, sprint: 0 };
  for (const row of data ?? []) {
    if (row.stakes_tier === "seed") counts.seed++;
    else if (row.stakes_tier === "sprint") counts.sprint++;
    else counts.standard++;
  }

  return { count: calibrationUnlockCount(counts), threshold: CALIBRATION_UNLOCK_THRESHOLD };
}
```

Add the import at the top of `apps/web/src/lib/actions/decisions.ts`:

```ts
import { calibrationUnlockCount, CALIBRATION_UNLOCK_THRESHOLD } from "@/lib/calibration-unlock";
```

- [x] **Step 2: Brier trendline component**

Create `apps/web/src/components/brier-trendline.tsx`:

```tsx
import { GhostState } from "@/components/ghost-state";
import type { RatingHistoryPoint } from "@/lib/actions/decisions";

const TRENDLINE_UNLOCK_THRESHOLD = 25;
const EXAMPLE_TRENDLINE = [0.42, 0.38, 0.3, 0.33, 0.22, 0.18, 0.15];

interface BrierTrendlineProps {
  history: RatingHistoryPoint[];
  unlockedEverything: boolean;
}

export function BrierTrendline({ history, unlockedEverything }: BrierTrendlineProps) {
  const unlocked = history.length >= TRENDLINE_UNLOCK_THRESHOLD || unlockedEverything;

  if (!unlocked) {
    return (
      <GhostState
        copy={`Your Brier trendline appears after 25 graded decisions — ${history.length}/25.`}
        ctaLabel="Grade what's due"
        ctaHref="/docket"
        progress={{ current: history.length, target: TRENDLINE_UNLOCK_THRESHOLD, label: `${history.length}/25 graded` }}
      >
        <svg viewBox="0 0 100 30" className="h-8 w-full">
          <polyline
            points={EXAMPLE_TRENDLINE.map((v, i) => `${(i / (EXAMPLE_TRENDLINE.length - 1)) * 100},${v * 60}`).join(
              " ",
            )}
            fill="none"
            stroke="var(--accent-teal)"
            strokeWidth="2"
          />
        </svg>
      </GhostState>
    );
  }

  const points = history.map((h, i) => `${(i / Math.max(1, history.length - 1)) * 100},${h.brier * 60}`);

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-xs uppercase tracking-wide text-ink-muted">Brier trendline</div>
      <svg viewBox="0 0 100 30" className="h-16 w-full">
        <polyline points={points.join(" ")} fill="none" stroke="var(--accent-teal)" strokeWidth="1.5" />
      </svg>
      <p className="text-xs text-ink-muted">Lower is better calibrated. {history.length} grades.</p>
    </div>
  );
}
```

- [x] **Step 3: Domain breakdown — permanently-locked, honest limitation**

Create `apps/web/src/components/domain-breakdown.tsx`:

```tsx
import { GhostState } from "@/components/ghost-state";

const DOMAIN_UNLOCK_THRESHOLD = 50;

/**
 * Per-domain calibration breakdown (experience doc S5.5: unlocks at 50
 * graded decisions). This ships permanently locked: decision_entries has no
 * domain/category column, so there is no real per-domain data to show even
 * past 50 grades. Building a fake breakdown would violate the product's
 * evidence-over-affirmation thesis more than an honest lock does. The
 * progress meter is real; the "unlock" is a future schema addition
 * (decision categorization), out of scope for this milestone -- the same
 * honest-limitation pattern M3 used for the Blind Spot card's topic
 * categorization.
 */
export function DomainBreakdown({ gradedCount }: { gradedCount: number }) {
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

- [x] **Step 4: The Judgment dossier page**

Create `apps/web/src/app/judgment/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getRatingCurrent,
  getCalibration,
  getRatingHistory,
  getCalibrationUnlockProgress,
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

  const [rating, calibration, unlockProgress, history] = await Promise.all([
    getRatingCurrent(),
    getCalibration(),
    getCalibrationUnlockProgress(),
    getRatingHistory(),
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
      <DomainBreakdown gradedCount={rating?.gradedCount ?? 0} />
    </main>
  );
}
```

- [x] **Step 5: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 6: Commit**

```bash
git add apps/web/src/lib/actions/decisions.ts apps/web/src/components/brier-trendline.tsx apps/web/src/components/domain-breakdown.tsx apps/web/src/app/judgment/page.tsx
git commit -m "feat(web): add the Judgment Rating dossier page (curve, trendline, domain breakdown)"
```

---

### Task 10: Receipts engine — pure statistics

**Files:**
- Create: `apps/api/src/modules/receipts/stats.ts`
- Test: `apps/api/src/modules/receipts/stats.spec.ts`

- [x] **Step 1: Write the failing tests**

Create `apps/api/src/modules/receipts/stats.spec.ts`:

```ts
import { stdev, detectsNewMax, longestRun } from './stats';

describe('stdev', () => {
  it('computes population standard deviation', () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2, 5);
  });

  it('is 0 for a single value', () => {
    expect(stdev([5])).toBe(0);
  });
});

describe('detectsNewMax', () => {
  it('fires when the latest value beats the prior max by >= 0.5 sigma, with >= 10 entries', () => {
    const priorValues = [10, 11, 9, 10, 12, 9, 10, 11, 10]; // 9 entries, max 12, sigma ~0.94
    const latest = 13; // 12 + 0.5*0.94 ~= 12.47 -- 13 clears it
    expect(detectsNewMax([...priorValues, latest])).toBe(true);
  });

  it('does not fire with fewer than 10 entries', () => {
    const values = [10, 11, 9, 10, 12, 9, 10, 11, 13]; // 9 entries total
    expect(detectsNewMax(values)).toBe(false);
  });

  it('does not fire when the latest value does not clear the 0.5 sigma bar', () => {
    const values = [10, 11, 9, 10, 12, 9, 10, 11, 10, 12.1]; // barely ties the prior max
    expect(detectsNewMax(values)).toBe(false);
  });
});

describe('longestRun', () => {
  it('finds the longest consecutive run of completed dates', () => {
    const dates = [
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
    ];
    const result = longestRun(dates, '2026-01-08');
    expect(result.best).toBe(4); // Jan 5-8
    expect(result.current).toBe(4); // the run ending "today"
  });

  it('reports current as 0 when the most recent log is not today or yesterday', () => {
    const dates = ['2026-01-01', '2026-01-02', '2026-01-03'];
    const result = longestRun(dates, '2026-01-10');
    expect(result.current).toBe(0);
    expect(result.best).toBe(3);
  });
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `pnpm --filter api test -- stats`
Expected: FAIL — `Cannot find module './stats'`

- [x] **Step 3: Write the implementation**

Create `apps/api/src/modules/receipts/stats.ts`:

```ts
/** Population standard deviation (matches the experience doc's "sigma over the user's trailing 90 days"). */
export function stdev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

const NEW_MAX_MIN_ENTRIES = 10;
const NEW_MAX_SIGMA_MULTIPLIER = 0.5;

/**
 * Receipts rule: "new 90-day maximum" (experience doc S5.4). `values` is the
 * trailing-90-day series in chronological order; the last element is the
 * candidate new entry. Requires >= 10 entries total and the new value must
 * exceed the PRIOR max (excluding itself) by >= 0.5 sigma of the prior series.
 */
export function detectsNewMax(values: number[]): boolean {
  if (values.length < NEW_MAX_MIN_ENTRIES) return false;
  const prior = values.slice(0, -1);
  const latest = values[values.length - 1];
  const priorMax = Math.max(...prior);
  const sigma = stdev(prior);
  return latest > priorMax + NEW_MAX_SIGMA_MULTIPLIER * sigma;
}

export interface RunResult {
  current: number;
  best: number;
}

/**
 * Longest consecutive-day run of completed dates, and whether that run is
 * still "current" (its last date is asOf or the day before -- a gap of more
 * than 1 day breaks the streak). Dates must be sorted ascending, YYYY-MM-DD.
 */
export function longestRun(sortedDates: string[], asOf: string): RunResult {
  if (sortedDates.length === 0) return { current: 0, best: 0 };

  let best = 1;
  let run = 1;
  for (let i = 1; i < sortedDates.length; i++) {
    const gapDays =
      (new Date(sortedDates[i]).getTime() - new Date(sortedDates[i - 1]).getTime()) / 86_400_000;
    run = gapDays === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }

  const lastDate = sortedDates[sortedDates.length - 1];
  const gapToAsOf = (new Date(asOf).getTime() - new Date(lastDate).getTime()) / 86_400_000;
  const current = gapToAsOf <= 1 ? run : 0;

  return { current, best };
}
```

- [x] **Step 4: Run test to verify it passes**

Run: `pnpm --filter api test -- stats`
Expected: PASS (7 tests)

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/receipts/stats.ts apps/api/src/modules/receipts/stats.spec.ts
git commit -m "feat(api): add pure Receipts statistics (new-90-day-max, longest run)"
```

---

### Task 11: Receipts engine — service and controller

**Files:**
- Create: `apps/api/src/modules/receipts/receipts.service.ts`
- Create: `apps/api/src/modules/receipts/receipts.controller.ts`
- Modify: `apps/api/src/app.module.ts`

- [x] **Step 1: Write the service**

Create `apps/api/src/modules/receipts/receipts.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { todayKeyInTimezone } from '../ring/date-window';
import { detectsNewMax, longestRun } from './stats';

export interface ReceiptRecord {
  id: string;
  kind: string;
  headline: string;
  mathDetail: string | null;
  evidenceRefs: { type: string; id: string }[];
  firedAt: string;
  acknowledgedAt: string | null;
}

const MONTHLY_RECEIPT_CAP = 2;
const NEW_MAX_MIN_ENTRIES = 10;
const PERSONAL_RECORD_MIN_HISTORY_DAYS = 30;
const WINDOW_DAYS = 90;

function startOfMonthIso(now: Date): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

function daysAgoIso(now: Date, days: number): string {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class ReceiptsService {
  constructor(private readonly supabase: SupabaseService) {}

  /**
   * Evaluates every metric/habit for genuine milestones and persists any
   * that fire. Both loops guard on "the defining entry/log is dated TODAY
   * (in the user's timezone)" -- without that guard, calling this on every
   * Today-page load would re-detect the SAME already-fired signal (e.g.
   * yesterday's new max, with no new data since) on every subsequent open
   * until the monthly cap silently absorbed the repeats. The monthly cap is
   * a rate limit on genuine new signals, not a substitute for checking
   * whether today produced a new signal at all.
   */
  async evaluate(userId: string): Promise<ReceiptRecord[]> {
    const client = this.supabase.client;
    const now = new Date();
    const fired: ReceiptRecord[] = [];

    const { data: userRow } = await client.from('users').select('timezone').eq('id', userId).single();
    const today = todayKeyInTimezone(userRow?.timezone ?? 'UTC', now);

    const { data: metrics } = await client
      .from('metric_definitions')
      .select('id, name, unit')
      .eq('user_id', userId);

    for (const metric of metrics ?? []) {
      const { data: entries } = await client
        .from('metric_entries')
        .select('id, entry_date, value')
        .eq('metric_definition_id', metric.id)
        .gte('entry_date', daysAgoIso(now, WINDOW_DAYS))
        .order('entry_date', { ascending: true });
      if (!entries || entries.length < NEW_MAX_MIN_ENTRIES) continue;

      const latest = entries[entries.length - 1];
      if (latest.entry_date !== today) continue; // no new log today -- nothing new to report

      const values = entries.map((e) => Number(e.value));
      if (!detectsNewMax(values)) continue;

      const withinCap = await this.underMonthlyCap(userId, 'metric', metric.id, now);
      if (!withinCap) continue;

      const priorMax = Math.max(...values.slice(0, -1));
      const pctAbove = (((latest.value as number) - priorMax) / priorMax) * 100;

      const receipt = await this.insertReceipt(userId, {
        kind: '90_day_max',
        headline: `${metric.name}: highest entry in 90 days`,
        mathDetail: `${pctAbove.toFixed(1)}% above the previous max, logged ${latest.entry_date}`,
        evidenceRefs: [{ type: 'metric_entry', id: latest.id }],
        sourceType: 'metric',
        sourceId: metric.id,
      });
      fired.push(receipt);
    }

    const { data: habits } = await client.from('habits').select('id, name').eq('user_id', userId);
    for (const habit of habits ?? []) {
      const { data: logs } = await client
        .from('habit_logs')
        .select('id, log_date')
        .eq('habit_id', habit.id)
        .eq('completed', true)
        .order('log_date', { ascending: true });
      if (!logs || logs.length === 0) continue;

      const lastLog = logs[logs.length - 1];
      if (lastLog.log_date !== today) continue; // no new log today -- the streak hasn't changed since it last fired

      const firstLogAgeDays =
        (now.getTime() - new Date(logs[0].log_date).getTime()) / 86_400_000;
      if (firstLogAgeDays < PERSONAL_RECORD_MIN_HISTORY_DAYS) continue;

      const dates = logs.map((l) => l.log_date);
      const { current, best } = longestRun(dates, today);
      const priorBest = longestRun(dates.slice(0, -current || undefined), today).best;
      if (current === 0 || current < best || current <= priorBest) continue;

      const withinCap = await this.underMonthlyCap(userId, 'habit', habit.id, now);
      if (!withinCap) continue;

      const receipt = await this.insertReceipt(userId, {
        kind: 'personal_record',
        headline: `${habit.name}: longest run yet`,
        mathDetail: `${current} days in a row, beating the previous best of ${priorBest}`,
        evidenceRefs: [{ type: 'habit_log', id: lastLog.id }],
        sourceType: 'habit',
        sourceId: habit.id,
      });
      fired.push(receipt);
    }

    return fired;
  }

  async list(userId: string): Promise<ReceiptRecord[]> {
    const { data } = await this.supabase.client
      .from('receipts')
      .select('id, kind, headline, math_detail, evidence_refs, fired_at, acknowledged_at')
      .eq('user_id', userId)
      .order('fired_at', { ascending: false });

    return (data ?? []).map((r) => ({
      id: r.id,
      kind: r.kind,
      headline: r.headline,
      mathDetail: r.math_detail,
      evidenceRefs: r.evidence_refs,
      firedAt: r.fired_at,
      acknowledgedAt: r.acknowledged_at,
    }));
  }

  async acknowledge(userId: string, receiptId: string): Promise<void> {
    await this.supabase.client
      .from('receipts')
      .update({ acknowledged_at: new Date().toISOString() })
      .eq('id', receiptId)
      .eq('user_id', userId);
  }

  private async underMonthlyCap(
    userId: string,
    sourceType: 'metric' | 'habit',
    sourceId: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await this.supabase.client
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('source_type', sourceType)
      .eq('source_id', sourceId)
      .gte('fired_at', startOfMonthIso(now));
    return (count ?? 0) < MONTHLY_RECEIPT_CAP;
  }

  private async insertReceipt(
    userId: string,
    input: {
      kind: string;
      headline: string;
      mathDetail: string;
      evidenceRefs: { type: string; id: string }[];
      sourceType: 'metric' | 'habit';
      sourceId: string;
    },
  ): Promise<ReceiptRecord> {
    const { data, error } = await this.supabase.client
      .from('receipts')
      .insert({
        user_id: userId,
        kind: input.kind,
        headline: input.headline,
        math_detail: input.mathDetail,
        evidence_refs: input.evidenceRefs,
        source_type: input.sourceType,
        source_id: input.sourceId,
      })
      .select('id, kind, headline, math_detail, evidence_refs, fired_at, acknowledged_at')
      .single();
    if (error || !data) throw new Error(error?.message ?? 'Failed to insert receipt');

    return {
      id: data.id,
      kind: data.kind,
      headline: data.headline,
      mathDetail: data.math_detail,
      evidenceRefs: data.evidence_refs,
      firedAt: data.fired_at,
      acknowledgedAt: data.acknowledged_at,
    };
  }
}
```

- [x] **Step 2: Write the controller**

Create `apps/api/src/modules/receipts/receipts.controller.ts`:

```ts
import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ReceiptsService, type ReceiptRecord } from './receipts.service';

@Controller('receipts')
@UseGuards(SupabaseAuthGuard)
export class ReceiptsController {
  constructor(private readonly receiptsService: ReceiptsService) {}

  /** Evaluates for new milestones and returns any that just fired -- called on every Today-page load, matching "fires... on the next app open". */
  @Get('evaluate')
  async evaluate(@CurrentUser() user: AuthenticatedUser): Promise<ReceiptRecord[]> {
    return this.receiptsService.evaluate(user.id);
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser): Promise<ReceiptRecord[]> {
    return this.receiptsService.list(user.id);
  }

  @Post(':id/acknowledge')
  async acknowledge(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser): Promise<{ ok: true }> {
    await this.receiptsService.acknowledge(user.id, id);
    return { ok: true };
  }
}
```

- [x] **Step 3: Wire into the module**

In `apps/api/src/app.module.ts`, add imports:

```ts
import { ReceiptsController } from './modules/receipts/receipts.controller';
import { ReceiptsService } from './modules/receipts/receipts.service';
```

Add `ReceiptsController` to `controllers` and `ReceiptsService` to `providers`.

- [x] **Step 4: Type-check**

Run: `pnpm --filter api build`
Expected: clean build

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/receipts/receipts.service.ts apps/api/src/modules/receipts/receipts.controller.ts apps/api/src/app.module.ts
git commit -m "feat(api): add the Receipts engine service, controller, and module wiring"
```

---

### Task 12: Receipts frontend — takeover moment and ledger

**Files:**
- Create: `apps/web/src/lib/actions/receipts.ts`
- Create: `apps/web/src/components/receipt-moment.tsx`
- Create: `apps/web/src/components/receipts-ledger.tsx`
- Create: `apps/web/src/app/receipts/page.tsx`
- Modify: `apps/web/src/app/page.tsx`

- [x] **Step 1: Receipts Server Actions**

Create `apps/web/src/lib/actions/receipts.ts`:

```ts
"use server";

import { createClient } from "@/lib/supabase/server";

export interface ReceiptView {
  id: string;
  kind: string;
  headline: string;
  mathDetail: string | null;
  firedAt: string;
  acknowledgedAt: string | null;
}

async function callReceiptsEndpoint(path: string, method: "GET" | "POST" = "GET") {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}

/** Evaluates for new milestones and returns any that just fired -- call once per Today-page load. */
export async function evaluateReceipts(): Promise<ReceiptView[]> {
  const result = await callReceiptsEndpoint("/receipts/evaluate");
  return result ?? [];
}

export async function listReceipts(): Promise<ReceiptView[]> {
  const result = await callReceiptsEndpoint("/receipts");
  return result ?? [];
}

export async function acknowledgeReceipt(id: string): Promise<void> {
  await callReceiptsEndpoint(`/receipts/${id}/acknowledge`, "POST");
}
```

- [x] **Step 2: The full-screen receipt moment**

Create `apps/web/src/components/receipt-moment.tsx`:

```tsx
"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { acknowledgeReceipt, type ReceiptView } from "@/lib/actions/receipts";

export function ReceiptMoment({ receipts }: { receipts: ReceiptView[] }) {
  const [queue, setQueue] = useState(receipts);

  if (queue.length === 0) return null;
  const current = queue[0];

  async function dismiss() {
    await acknowledgeReceipt(current.id);
    setQueue((prev) => prev.slice(1));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/95 px-6">
      <motion.div
        initial={{ scale: 1.06, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.34, 1.2, 0.64, 1] }}
        className="glass flex w-full max-w-sm flex-col gap-4 rounded-2xl p-6 text-center"
      >
        <div className="text-xs uppercase tracking-wide text-ink-muted">Receipt</div>
        <h2 className="text-lg font-semibold text-ink">{current.headline}</h2>
        {current.mathDetail && <p className="text-sm text-ink-muted">{current.mathDetail}</p>}
        <button onClick={dismiss} className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg">
          {queue.length > 1 ? "Next" : "Close"}
        </button>
      </motion.div>
    </div>
  );
}
```

- [x] **Step 3: The Receipts ledger**

Create `apps/web/src/components/receipts-ledger.tsx`:

```tsx
import { GhostState } from "@/components/ghost-state";
import type { ReceiptView } from "@/lib/actions/receipts";

export function ReceiptsLedger({ receipts }: { receipts: ReceiptView[] }) {
  if (receipts.length === 0) {
    return (
      <GhostState
        copy="Receipts print when a number beats your own baseline. Nothing yet — that's honest."
        ctaLabel="Log today's metric"
        ctaHref="/metrics"
      >
        <div className="glass rounded-2xl px-4 py-3 text-left text-xs text-ink">
          <div className="font-medium">Deep work: highest entry in 90 days</div>
          <div className="text-ink-muted">4.1% above the previous max</div>
        </div>
      </GhostState>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {receipts.map((r) => (
        <div key={r.id} className="glass rounded-2xl px-4 py-3">
          <div className="text-sm text-ink">{r.headline}</div>
          {r.mathDetail && <div className="mt-1 text-xs text-ink-muted">{r.mathDetail}</div>}
          <div className="mt-1 text-[10px] text-ink-muted">{new Date(r.firedAt).toLocaleDateString()}</div>
        </div>
      ))}
    </div>
  );
}
```

- [x] **Step 4: The Receipts ledger page**

Create `apps/web/src/app/receipts/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listReceipts } from "@/lib/actions/receipts";
import { ReceiptsLedger } from "@/components/receipts-ledger";

export default async function ReceiptsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const receipts = await listReceipts();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Receipts</h1>
      <ReceiptsLedger receipts={receipts} />
    </main>
  );
}
```

- [x] **Step 5: Wire the takeover into the Today page**

In `apps/web/src/app/page.tsx`, add the import:

```tsx
import { evaluateReceipts } from "@/lib/actions/receipts";
import { ReceiptMoment } from "@/components/receipt-moment";
```

Add `evaluateReceipts()` to the existing `Promise.all` alongside `fetchRingToday()` etc.:

```tsx
  const [ring, checklists, habits, metrics, rating, docket, pendingReceipts] = await Promise.all([
    fetchRingToday(),
    getChecklistRunsForDate(todayKey),
    getHabitsForDate(todayKey),
    getMetricsForDate(todayKey),
    getRatingCurrent(),
    getDocket(),
    evaluateReceipts(),
  ]);
```

Render the takeover above `<TodayView>`'s return (still inside the same component's JSX, wrapping the existing return in a fragment):

```tsx
  return (
    <>
      <ReceiptMoment receipts={pendingReceipts} />
      <TodayView
        timezone={timezone}
        todayKey={todayKey}
        initialRing={ring}
        initialChecklists={checklists}
        initialHabits={habits}
        initialMetrics={metrics}
        rating={rating}
        docketCount={docket.length}
      />
    </>
  );
```

- [x] **Step 6: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 7: Commit**

```bash
git add apps/web/src/lib/actions/receipts.ts apps/web/src/components/receipt-moment.tsx apps/web/src/components/receipts-ledger.tsx apps/web/src/app/receipts/page.tsx apps/web/src/app/page.tsx
git commit -m "feat(web): wire the Receipts full-screen takeover and ledger into the Today page"
```

---

### Task 13: Settings → Unlocks

**Files:**
- Create: `apps/web/src/lib/actions/unlocks.ts`
- Create: `apps/web/src/components/unlocks-settings.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

- [x] **Step 1: Unlocks Server Actions**

Create `apps/web/src/lib/actions/unlocks.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function getUnlockedEverything(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data } = await supabase
    .from("users")
    .select("unlocked_everything_at")
    .eq("id", user.id)
    .single();
  return !!data?.unlocked_everything_at;
}

export async function unlockEverything(): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("users")
    .update({ unlocked_everything_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  revalidatePath("/judgment");
  return { ok: true };
}
```

- [x] **Step 2: The Unlocks settings component**

Create `apps/web/src/components/unlocks-settings.tsx`:

```tsx
"use client";

import { useState } from "react";
import { unlockEverything } from "@/lib/actions/unlocks";

const LOCKS = [
  { surface: "Calibration curve", reason: "Ten points make a curve. Fewer make noise." },
  { surface: "Brier trendline", reason: "A trend needs 25 points before it stops lying." },
  { surface: "Per-domain breakdown", reason: "Buckets under 5 grades produce fake patterns." },
];

export function UnlocksSettings({ initiallyUnlocked }: { initiallyUnlocked: boolean }) {
  const [unlocked, setUnlocked] = useState(initiallyUnlocked);
  const [status, setStatus] = useState<"idle" | "saving">("idle");

  async function handleUnlock() {
    setStatus("saving");
    const result = await unlockEverything();
    setStatus("idle");
    if (result.ok) setUnlocked(true);
  }

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-sm text-ink-muted">Unlocks</div>
      <div className="flex flex-col gap-2">
        {LOCKS.map((l) => (
          <div key={l.surface} className="text-xs text-ink-muted">
            <span className="text-ink">{l.surface}</span> — {l.reason}
          </div>
        ))}
      </div>
      {unlocked ? (
        <p className="text-xs text-rating-up">Unlocked. Sparse data renders sparse — that's the honest version.</p>
      ) : (
        <button
          onClick={handleUnlock}
          disabled={status === "saving"}
          className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
        >
          {status === "saving" ? "Unlocking…" : "Unlock everything"}
        </button>
      )}
    </div>
  );
}
```

- [x] **Step 3: Wire into the Settings page**

In `apps/web/src/app/settings/page.tsx`, add the import:

```tsx
import { UnlocksSettings } from "@/components/unlocks-settings";
import { getUnlockedEverything } from "@/lib/actions/unlocks";
```

Add the fetch alongside the existing ones and render it:

```tsx
  const providerConfig = await getProviderConfig();
  const unlockedEverything = await getUnlockedEverything();
```

```tsx
      <AiProviderSettings initial={providerConfig} />
      <UnlocksSettings initiallyUnlocked={unlockedEverything} />
```

- [x] **Step 4: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 5: Commit**

```bash
git add apps/web/src/lib/actions/unlocks.ts apps/web/src/components/unlocks-settings.tsx apps/web/src/app/settings/page.tsx
git commit -m "feat(web): add Settings -> Unlocks with the one-tap unlock-everything override"
```

---

### Task 14: Nav links to the new screens

**Files:**
- Modify: `apps/web/src/components/today-view.tsx`

- [x] **Step 1: Add Judgment and Receipts links**

In `apps/web/src/components/today-view.tsx`, in the `<nav>` block, add after the existing `/settings` link:

```tsx
          <a href="/judgment" className="underline">
            Judgment
          </a>
          <a href="/receipts" className="underline">
            Receipts
          </a>
```

- [x] **Step 2: Type-check**

Run: `pnpm --filter @proof-os/web build`
Expected: clean build

- [x] **Step 3: Commit**

```bash
git add apps/web/src/components/today-view.tsx
git commit -m "feat(web): link Judgment and Receipts from the Today screen"
```

---

### Task 15: Receipts engine e2e test (live local Supabase)

**Files:**
- Create: `apps/api/test/receipts.e2e-spec.ts`

Mirrors `apps/api/test/grading.e2e-spec.ts`'s pattern exactly: a real signed-in user against the real local Supabase, seeding realistic metric/habit data via the service-role admin client, then hitting the real endpoints.

- [x] **Step 1: Write the test**

Create `apps/api/test/receipts.e2e-spec.ts`:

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

  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token };
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

describe('Receipts (e2e, live local Supabase)', () => {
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
      await admin.auth.admin.deleteUser(id);
    }
    await app.close();
  });

  it('fires a 90-day-max receipt when a metric genuinely beats its own baseline', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Deep work', unit: 'hours' })
      .select('id')
      .single();

    // 9 steady entries around 10, then a clear outlier -- a genuine new max.
    const steady = [10, 11, 9, 10, 12, 9, 10, 11, 10];
    for (let i = 0; i < steady.length; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(steady.length - i),
        value: steady[i],
      });
    }
    await admin.from('metric_entries').insert({
      metric_definition_id: metric!.id,
      entry_date: daysAgo(0),
      value: 20,
    });

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].kind).toBe('90_day_max');
    expect(res.body[0].evidenceRefs).toHaveLength(1);
    expect(res.body[0].evidenceRefs[0].type).toBe('metric_entry');

    const { data: stored } = await admin.from('receipts').select('*').eq('user_id', userId);
    expect(stored).toHaveLength(1);
    expect(stored![0].evidence_refs).toBeTruthy();
  });

  it('stays silent when nothing genuine happened', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Net worth', unit: 'USD' })
      .select('id')
      .single();

    // Flat, unremarkable series -- no signal.
    for (let i = 0; i < 12; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(12 - i),
        value: 100 + (i % 2),
      });
    }

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });

  it('enforces the monthly cap of 2 receipts per metric', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: metric } = await admin
      .from('metric_definitions')
      .insert({ user_id: userId, name: 'Sales', unit: 'count' })
      .select('id')
      .single();

    // Pre-seed 2 receipts already fired this month for this metric.
    for (let i = 0; i < 2; i++) {
      await admin.from('receipts').insert({
        user_id: userId,
        kind: '90_day_max',
        headline: 'Pre-seeded',
        evidence_refs: [{ type: 'metric_entry', id: '00000000-0000-0000-0000-000000000000' }],
        source_type: 'metric',
        source_id: metric!.id,
      });
    }

    const steady = [10, 11, 9, 10, 12, 9, 10, 11, 10];
    for (let i = 0; i < steady.length; i++) {
      await admin.from('metric_entries').insert({
        metric_definition_id: metric!.id,
        entry_date: daysAgo(steady.length - i),
        value: steady[i],
      });
    }
    await admin.from('metric_entries').insert({
      metric_definition_id: metric!.id,
      entry_date: daysAgo(0),
      value: 30,
    });

    const res = await request(app.getHttpServer())
      .get('/receipts/evaluate')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0); // genuine signal, but the cap blocks a 3rd this month

    const { count } = await admin
      .from('receipts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    expect(count).toBe(2);
  });

  it('lists and acknowledges receipts', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `receipt-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: receipt } = await admin
      .from('receipts')
      .insert({
        user_id: userId,
        kind: 'personal_record',
        headline: 'Test receipt',
        evidence_refs: [{ type: 'habit_log', id: '00000000-0000-0000-0000-000000000000' }],
      })
      .select('id')
      .single();

    const listRes = await request(app.getHttpServer())
      .get('/receipts')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].acknowledgedAt).toBeNull();

    const ackRes = await request(app.getHttpServer())
      .post(`/receipts/${receipt!.id}/acknowledge`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(ackRes.status).toBe(201);

    const { data: updated } = await admin.from('receipts').select('acknowledged_at').eq('id', receipt!.id).single();
    expect(updated!.acknowledged_at).toBeTruthy();
  });
});
```

- [x] **Step 2: Run the test against the live local Supabase**

Run: `pnpm --filter api test:e2e -- receipts` (with `apps/api`'s dev env vars loaded, matching how `grading.e2e-spec.ts` is run)
Expected: PASS (4 tests)

- [x] **Step 3: Commit**

```bash
git add apps/api/test/receipts.e2e-spec.ts
git commit -m "test(api): add live e2e coverage for the Receipts engine (fires, silence, monthly cap)"
```

---

### Task 16: Onboarding e2e test (live local Supabase)

**Files:**
- Create: `apps/api/test/onboarding.e2e-spec.ts`

Per `CLAUDE.md`'s carried-forward note, there is no browser or browser-automation tool in this environment, so onboarding's Server Actions (which are almost entirely direct Postgres writes under RLS, plus one call to the already-e2e-tested grading endpoint) are verified the same way M2-M4's Server Actions were: a test that replicates their exact Postgres operations under a real signed-in session.

- [x] **Step 1: Write the test**

Create `apps/api/test/onboarding.e2e-spec.ts`:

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

  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token, client: anon };
}

describe('Onboarding (e2e, live local Supabase) -- replicates the exact Postgres operations the Server Actions perform', () => {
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
      await admin.auth.admin.deleteUser(id);
    }
    await app.close();
  });

  it('a fresh signup has no archetype and onboarding_completed_at is null', async () => {
    const { userId, client } = await createSignedInUser(admin, `onboard-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data } = await client
      .from('users')
      .select('archetype, onboarding_completed_at')
      .eq('id', userId)
      .single();
    expect(data!.archetype).toBeNull();
    expect(data!.onboarding_completed_at).toBeNull();
  });

  it('completes the full Verdict Zero flow end to end and produces a real, checkable rating', async () => {
    const { userId, accessToken, client } = await createSignedInUser(
      admin,
      `onboard-b-${Date.now()}@example.com`,
    );
    createdUserIds.push(userId);
    const today = new Date().toISOString().slice(0, 10);

    // Step 1: Pick Your Proof
    await client.from('users').update({ archetype: "I trust my gut..." }).eq('id', userId);

    // Step 2: Verdict Zero -- seed decision, sealed at 85% confidence.
    const { data: seedDecision } = await client
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: today,
        decision_summary: 'Hired the agency',
        chosen_option: 'Hired them',
        expected_outcome: 'They ship on time',
        confidence_pct: 85,
        review_due_date: today,
        is_seed: true,
        stakes_tier: 'seed',
        sealed_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    // Grade it immediately via the EXISTING, unmodified grading endpoint.
    const gradeRes = await request(app.getHttpServer())
      .post(`/decisions/${seedDecision!.id}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'They missed the deadline', outcomeScore: 0, wasGoodDecision: null, lesson: null });
    expect(gradeRes.status).toBe(201);

    const { data: history } = await admin
      .from('rating_history')
      .select('weight, delta')
      .eq('decision_review_id', gradeRes.body.reviewId)
      .single();
    expect(Number(history!.weight)).toBe(0.25); // seed weight, proven live
    // 1200 confident-miss at 25% weight is a small negative delta, not the full -30 cap.
    expect(Number(history!.delta)).toBeLessThan(0);
    expect(Number(history!.delta)).toBeGreaterThan(-30);

    // Step 3: One Live Wire -- a real sealed decision, plus the 48h micro-decision.
    const reviewDate = new Date();
    reviewDate.setDate(reviewDate.getDate() + 14);
    const { data: liveWire } = await client
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: today,
        decision_summary: 'Raise prices 10%',
        chosen_option: 'Raise them',
        expected_outcome: 'Churn stays under 5%',
        confidence_pct: 70,
        review_due_date: reviewDate.toISOString().slice(0, 10),
        stakes_tier: 'standard',
        sealed_at: new Date().toISOString(),
      })
      .select('id, review_due_date')
      .single();
    expect(liveWire!.review_due_date).toBe(reviewDate.toISOString().slice(0, 10));

    const microDate = new Date();
    microDate.setDate(microDate.getDate() + 2);
    const { data: micro } = await client
      .from('decision_entries')
      .insert({
        user_id: userId,
        decision_date: today,
        decision_summary: 'Will the client sign by Friday?',
        chosen_option: '',
        expected_outcome: 'Will the client sign by Friday?',
        confidence_pct: 60,
        review_due_date: microDate.toISOString().slice(0, 10),
        stakes_tier: 'sprint',
        sealed_at: new Date().toISOString(),
      })
      .select('id, stakes_tier')
      .single();
    expect(micro!.stakes_tier).toBe('sprint');

    // Step 4: checklist from a confession.
    const { data: checklist } = await client
      .from('checklists')
      .insert({ user_id: userId, name: 'My checklist', checklist_type: 'do_confirm' })
      .select('id')
      .single();
    await client.from('checklist_items').insert([
      { checklist_id: checklist!.id, position: 1, content: 'Write the tripwire first', is_killer_item: true },
      { checklist_id: checklist!.id, position: 2, content: 'Set a review date', is_killer_item: false },
    ]);

    // Step 5: complete onboarding.
    await client.from('users').update({ onboarding_completed_at: new Date().toISOString() }).eq('id', userId);

    const { data: finalUser } = await admin
      .from('users')
      .select('archetype, onboarding_completed_at')
      .eq('id', userId)
      .single();
    expect(finalUser!.archetype).toBe("I trust my gut...");
    expect(finalUser!.onboarding_completed_at).toBeTruthy();

    const { data: allDecisions } = await admin
      .from('decision_entries')
      .select('stakes_tier, is_seed')
      .eq('user_id', userId);
    expect(allDecisions).toHaveLength(3); // seed + live-wire + micro
    expect(allDecisions!.filter((d) => d.is_seed)).toHaveLength(1);
    expect(allDecisions!.filter((d) => d.stakes_tier === 'sprint')).toHaveLength(1);

    const { data: ratingCurrent } = await admin
      .from('rating_current')
      .select('rating, graded_count')
      .eq('user_id', userId)
      .single();
    expect(ratingCurrent!.graded_count).toBe(1); // only the seed decision has been graded so far
    expect(Number(ratingCurrent!.rating)).not.toBe(1200); // moved from the starting rating
  });
});
```

- [x] **Step 2: Run the test against the live local Supabase**

Run: `pnpm --filter api test:e2e -- onboarding`
Expected: PASS (2 tests)

- [x] **Step 3: Commit**

```bash
git add apps/api/test/onboarding.e2e-spec.ts
git commit -m "test(api): add live e2e coverage proving the Verdict Zero onboarding flow end to end"
```

---

### Task 17: Full workspace verification and docs

**Files:**
- Modify: `CLAUDE.md`, `AGENTS.md`, `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

- [x] **Step 1: Run the full test suite**

Run: `pnpm -r test`
Expected: all packages pass (existing M0-M4 tests + this plan's new unit and e2e tests)

- [x] **Step 2: Run the full build**

Run: `pnpm -r build`
Expected: clean build across `packages/shared`, `apps/api`, `apps/web`

- [x] **Step 3: Update the master plan tracker and add M5 completion notes**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, change the milestone tracker line:

```
- [ ] **M5 — Onboarding & Moments**: Verdict Zero flow, ghost states, Receipts rules engine
```

to:

```
- [~] **M5 — Onboarding & Moments**: Verdict Zero flow, ghost states for every currently-shippable screen, and 2-of-3 Receipts rule types — **partial by design**: Card Wall/Weekly review ghost states and the "trend crossing" receipt rule are deferred (their underlying screens/spec ambiguity, respectively — see the M5 plan header and completion notes)
```

Check off the M5 brief's own step-0/execute checkboxes in the same file's Milestone 5 section, and add an "M5 Completion Notes" section (mirroring the M3/M4 notes' style) documenting: the three explicit deferrals (Card Wall/weekly-review ghost states, trend-crossing rule, real domain breakdown), and that onboarding's seed-decision grading reused the existing M3 grading endpoint/weight logic with zero backend changes — proven live via `apps/api/test/onboarding.e2e-spec.ts`'s `weight === 0.25` assertion.

- [x] **Step 4: Update `CLAUDE.md` and `AGENTS.md`**

Add an M5 entry to the Progress section of both files (keeping them mirrored), following the exact style of the M4 entry: what shipped, what's explicitly deferred, and the completion-notes callouts. Update "What's Remaining" to remove the M5 bullet and add the three deferred items (Card Wall/weekly-review ghost states already tracked under the M4-continuation bullet; add the trend-crossing receipt rule and real domain breakdown as new tracked items). Update the Document Map table to add this plan's row.

- [x] **Step 5: Commit**

```bash
git add CLAUDE.md AGENTS.md docs/superpowers/plans/2026-07-05-proof-os-mlp.md
git commit -m "docs: record M5 (onboarding, ghost states, partial Receipts engine) progress"
```
