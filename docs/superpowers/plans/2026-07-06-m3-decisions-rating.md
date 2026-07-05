# Milestone 3 — Decision Journal & Judgment Rating — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the mocked Judgment Rating badge with the real thing end to end: capture a decision, seal it, have it surface on the Docket when due, blind-grade it, and watch a real rating move — persisted, immutable where it must be, and never gameable.

**Architecture:**
- **Decision capture + seal** is owner-CRUD: written directly from `apps/web` via a Server Action, matching every table in this schema section (`decision_entries` has an `owner_all` RLS policy and is already `GRANT`ed to `authenticated`). Sealing happens in the same write as capture — M3's manual form has no separate draft state (that two-pass "probe → structure → confirm → seal" flow is M4's AI capture, not this one).
- **Reading the Docket, the calibration curve, and the current rating** all go through three views the schema *already defines* for exactly this purpose — `docket`, `decision_calibration`, `rating_current` — all `GRANT`ed `SELECT` to `authenticated` already. These are plain Server Action reads in `apps/web`; no `apps/api` round trip needed just to *display* rating data.
- **Grading is the one write that must go through `apps/api`.** `rating_state`/`rating_history` are owner-READ (service-role only), and a grade submission has to atomically write three tables (`decision_reviews`, `rating_state`, `rating_history`) plus flip `decision_entries.status`. PostgREST/`supabase-js` has no multi-statement transaction API, so this plan adds two small Postgres functions (`apply_grade`, `apply_grade_revision`) that perform *only the writes* — the Brier/Elo math itself still happens exclusively in TypeScript via `updateRating` from `@proof-os/shared`, matching the schema's own instruction that the math is "implemented ONLY in the shared domain package... never reimplemented elsewhere." `apps/api` computes the numbers, then calls the function with the already-computed values to persist them as one transaction.
- **The Docket view deliberately excludes `confidence_pct`.** The blur on a Docket card is a placeholder, not a blurred *real* number — matching the view's own comment: "fetched only inside the grading flow." Once a card is opened, a single Server Action fetch (`getDecisionForGrading`) reads the full row (confidence, expected outcome, rationale included) *once*; the client then chooses what to render at each step (blurred at entry, hidden during blind grading, revealed after submission) — no second fetch needed for the reveal.

**Tech Stack:** Next.js 16 Server Actions/Components (`apps/web`), NestJS 11 + the existing `SupabaseAuthGuard`/`SupabaseService` pattern (`apps/api`), `updateRating`/`stakePreview`/`tierFor` from `@proof-os/shared` (now consumed by *both* apps — `apps/web` needs it client-side for the live stake preview on the capture form), two new Postgres functions for atomic multi-table writes.

---

## File Structure

**Schema:**
- Modify: `proof-os-schema.sql` (add `apply_grade`/`apply_grade_revision` functions, in the JUDGMENT RATING section, plus their grants)
- Create: `supabase/migrations/0006_grading_functions.sql`

**apps/web:**
- Create: `apps/web/src/lib/decision-validation.ts` — pure: capture-form validation + `resolveStakesTier`
- Create: `apps/web/test/decision-validation.test.ts`
- Create: `apps/web/src/lib/actions/decisions.ts` — capture/seal, allowed post-seal edits, extend-due, Docket/calibration/rating reads, get-for-grading
- Create: `apps/web/src/lib/grading.ts` — server-to-server calls to `apps/api`'s grade/revise endpoints
- Modify: `apps/web/package.json` — add `@proof-os/shared`
- Create: `apps/web/src/app/decisions/new/page.tsx` + `apps/web/src/components/decision-capture-form.tsx`
- Create: `apps/web/src/app/docket/page.tsx` + `apps/web/src/components/docket-list.tsx`
- Create: `apps/web/src/app/docket/[id]/grade/page.tsx` + `apps/web/src/components/grading-flow.tsx` + `apps/web/src/components/blind-spot-card.tsx`
- Create: `apps/web/src/components/calibration-curve.tsx`
- Modify: `apps/web/src/components/rating-badge.tsx` — make `delta` optional (no pill when absent; Today's badge shows standing only, the reveal moment gets its own dedicated animation in `grading-flow.tsx`)
- Modify: `apps/web/src/app/page.tsx` + `apps/web/src/components/today-view.tsx` — real rating, Docket-count pill, nav links

**apps/api:**
- Create: `apps/api/src/modules/grading/grading.service.ts`
- Create: `apps/api/src/modules/grading/grading.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/grading.e2e-spec.ts`

---

### Task 1: Grading functions — the atomic-write layer

**Files:**
- Modify: `proof-os-schema.sql`
- Create: `supabase/migrations/0006_grading_functions.sql`

- [ ] **Step 1: Add the functions to the canonical schema**

In `proof-os-schema.sql`, immediately after the `rating_history` table's `CREATE INDEX idx_rating_history_review` line (end of the JUDGMENT RATING section, before "THE RING"), add:

```sql
-- ----------------------------------------------------------------------------
-- GRADING FUNCTIONS (Milestone 3): the only way rating_state/rating_history
-- get written. These do NOT compute the Brier/Elo math -- that stays
-- exclusively in @proof-os/shared, per this file's convention above ("never
-- reimplemented elsewhere"). apps/api computes rating_before/rating_after/
-- delta/brier/k_factor in TypeScript, then calls one of these two functions
-- with the already-computed numbers so the multi-table write (decision
-- review + rating state + rating history + decision status) happens as one
-- Postgres transaction -- something PostgREST's request-per-statement model
-- can't give you across separate supabase-js calls.
-- ----------------------------------------------------------------------------

-- Initial grade: creates the one-and-only decision_reviews row (schema-
-- enforced via decision_reviews' UNIQUE(decision_entry_id)), applies the
-- rating, and flips decision_entries.status.
CREATE OR REPLACE FUNCTION apply_grade(
  p_decision_entry_id UUID,
  p_user_id UUID,
  p_actual_outcome TEXT,
  p_outcome_score NUMERIC,
  p_was_good_decision BOOLEAN,
  p_lesson TEXT,
  p_new_rating NUMERIC,
  p_delta NUMERIC,
  p_brier NUMERIC,
  p_k_factor NUMERIC,
  p_weight NUMERIC
) RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_review_id UUID;
  v_rating_before NUMERIC;
BEGIN
  SELECT rating INTO v_rating_before FROM rating_state WHERE user_id = p_user_id FOR UPDATE;

  INSERT INTO decision_reviews
    (decision_entry_id, user_id, actual_outcome, outcome_score, was_good_decision, lesson)
  VALUES
    (p_decision_entry_id, p_user_id, p_actual_outcome, p_outcome_score, p_was_good_decision, p_lesson)
  RETURNING id INTO v_review_id;

  UPDATE rating_state
  SET rating = p_new_rating, graded_count = graded_count + 1
  WHERE user_id = p_user_id;

  INSERT INTO rating_history
    (user_id, decision_review_id, rating_before, rating_after, delta, brier, k_factor, weight)
  VALUES
    (p_user_id, v_review_id, v_rating_before, p_new_rating, p_delta, p_brier, p_k_factor, p_weight);

  UPDATE decision_entries SET status = 'reviewed'
  WHERE id = p_decision_entry_id AND user_id = p_user_id;

  RETURN v_review_id;
END;
$$;

-- One post-reveal revision: updates the existing decision_reviews row in
-- place (marking revised_after_reveal), and appends a SECOND rating_history
-- row for the re-computed delta -- the original row is never edited, so the
-- full audit trail survives.
CREATE OR REPLACE FUNCTION apply_grade_revision(
  p_decision_review_id UUID,
  p_user_id UUID,
  p_actual_outcome TEXT,
  p_outcome_score NUMERIC,
  p_was_good_decision BOOLEAN,
  p_lesson TEXT,
  p_new_rating NUMERIC,
  p_delta NUMERIC,
  p_brier NUMERIC,
  p_k_factor NUMERIC,
  p_weight NUMERIC
) RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_rating_before NUMERIC;
BEGIN
  SELECT rating INTO v_rating_before FROM rating_state WHERE user_id = p_user_id FOR UPDATE;

  UPDATE decision_reviews
  SET actual_outcome = p_actual_outcome,
      outcome_score = p_outcome_score,
      was_good_decision = p_was_good_decision,
      lesson = p_lesson,
      revised_after_reveal = TRUE
  WHERE id = p_decision_review_id AND user_id = p_user_id;

  UPDATE rating_state
  SET rating = p_new_rating, graded_count = graded_count + 1
  WHERE user_id = p_user_id;

  INSERT INTO rating_history
    (user_id, decision_review_id, rating_before, rating_after, delta, brier, k_factor, weight)
  VALUES
    (p_user_id, p_decision_review_id, v_rating_before, p_new_rating, p_delta, p_brier, p_k_factor, p_weight);
END;
$$;

-- Functions get EXECUTE granted to PUBLIC by default in plain Postgres, but
-- this project has already been burned twice (see file header, convention 5)
-- by assuming a default that Supabase's own ACL setup didn't actually give
-- us -- grant explicitly rather than trust it.
GRANT EXECUTE ON FUNCTION apply_grade(UUID, UUID, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION apply_grade_revision(UUID, UUID, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO service_role;
```

- [ ] **Step 2: Write the migration file**

Create `supabase/migrations/0006_grading_functions.sql` with the exact same SQL as Step 1 (both the two `CREATE OR REPLACE FUNCTION` blocks and the two `GRANT EXECUTE` lines).

- [ ] **Step 3: Apply and verify**

```bash
npx supabase db reset
```

Expected: all 6 migrations (0001-0006) apply cleanly.

- [ ] **Step 4: Commit**

```bash
git add proof-os-schema.sql supabase/migrations/0006_grading_functions.sql
git commit -m "feat(schema): add apply_grade/apply_grade_revision functions

Atomic-write layer for grading -- performs the multi-table write
(decision_reviews + rating_state + rating_history + decision_entries
status) as one Postgres transaction, without reimplementing any of the
Brier/Elo math (that stays exclusively in @proof-os/shared; these
functions just persist already-computed numbers)."
```

---

### Task 2: Pure logic — seal-immutability guard, capture validation, stakes-tier resolution

**Files:**
- Create: `apps/web/src/lib/decision-validation.ts`
- Test: `apps/web/test/decision-validation.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `apps/web/test/decision-validation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  validateDecisionCapture,
  assertNoSealedFieldEdit,
  resolveStakesTier,
} from "../src/lib/decision-validation";

describe("validateDecisionCapture", () => {
  const valid = {
    decisionSummary: "Ship the pricing change",
    expectedOutcome: "Conversion rate holds or improves",
    confidencePct: 70,
    reviewDueDate: "2026-08-01",
  };

  it("accepts a fully filled capture", () => {
    expect(validateDecisionCapture(valid)).toEqual({ ok: true });
  });

  it("rejects a missing decision summary", () => {
    expect(validateDecisionCapture({ ...valid, decisionSummary: "  " })).toEqual({
      ok: false,
      error: "Decision summary is required.",
    });
  });

  it("rejects a missing expected outcome", () => {
    expect(validateDecisionCapture({ ...valid, expectedOutcome: "" })).toEqual({
      ok: false,
      error: "Expected outcome is required.",
    });
  });

  it("rejects confidence out of 0-100 range", () => {
    expect(validateDecisionCapture({ ...valid, confidencePct: 101 })).toEqual({
      ok: false,
      error: "Confidence must be between 0 and 100.",
    });
    expect(validateDecisionCapture({ ...valid, confidencePct: -1 })).toEqual({
      ok: false,
      error: "Confidence must be between 0 and 100.",
    });
  });

  it("rejects a review date that isn't after the decision date", () => {
    expect(validateDecisionCapture({ ...valid, reviewDueDate: "2020-01-01" })).toEqual({
      ok: false,
      error: "Review date must be in the future.",
    });
  });
});

describe("assertNoSealedFieldEdit", () => {
  it("allows edits to non-sealed fields once sealed", () => {
    expect(() =>
      assertNoSealedFieldEdit({ context: "new context", tripwire: "new tripwire" }),
    ).not.toThrow();
  });

  it("rejects an attempt to edit confidence_pct", () => {
    expect(() => assertNoSealedFieldEdit({ confidencePct: 90 })).toThrow(
      "confidencePct is immutable once sealed",
    );
  });

  it("rejects an attempt to edit expectedOutcome", () => {
    expect(() => assertNoSealedFieldEdit({ expectedOutcome: "different" })).toThrow(
      "expectedOutcome is immutable once sealed",
    );
  });

  it("rejects an attempt to edit chosenOption", () => {
    expect(() => assertNoSealedFieldEdit({ chosenOption: "different" })).toThrow(
      "chosenOption is immutable once sealed",
    );
  });
});

describe("resolveStakesTier", () => {
  it("is 'sprint' when the review gap is under 7 days", () => {
    expect(resolveStakesTier("2026-07-06", "2026-07-10")).toBe("sprint");
  });

  it("is 'standard' when the review gap is 7 days or more", () => {
    expect(resolveStakesTier("2026-07-06", "2026-07-13")).toBe("standard");
    expect(resolveStakesTier("2026-07-06", "2026-08-01")).toBe("standard");
  });
});
```

- [ ] **Step 2: Run and confirm failure**

```bash
pnpm --filter web exec vitest run test/decision-validation.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `apps/web/src/lib/decision-validation.ts`:

```ts
export interface DecisionCaptureInput {
  decisionSummary: string;
  expectedOutcome: string;
  confidencePct: number;
  reviewDueDate: string; // YYYY-MM-DD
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
  return { ok: true };
}

export interface SealedFieldEdit {
  confidencePct?: number;
  expectedOutcome?: string;
  chosenOption?: string;
  context?: string;
  tripwire?: string;
  keyAssumptions?: string;
  emotionalState?: string;
}

/**
 * Belt for the DB trigger's suspenders (enforce_decision_seal): the API layer
 * refuses to even attempt an update to a sealed field, rather than relying
 * solely on the trigger to reject it after the fact.
 */
export function assertNoSealedFieldEdit(edit: SealedFieldEdit): void {
  if (edit.confidencePct !== undefined) {
    throw new Error("confidencePct is immutable once sealed");
  }
  if (edit.expectedOutcome !== undefined) {
    throw new Error("expectedOutcome is immutable once sealed");
  }
  if (edit.chosenOption !== undefined) {
    throw new Error("chosenOption is immutable once sealed");
  }
}

const SPRINT_THRESHOLD_DAYS = 7;

/** 'sprint' if the review gap is under 7 days (schema convention); else 'standard'. */
export function resolveStakesTier(decisionDate: string, reviewDueDate: string): "standard" | "sprint" {
  const gapMs = new Date(reviewDueDate).getTime() - new Date(decisionDate).getTime();
  const gapDays = gapMs / (1000 * 60 * 60 * 24);
  return gapDays < SPRINT_THRESHOLD_DAYS ? "sprint" : "standard";
}
```

- [ ] **Step 4: Run and confirm pass**

```bash
pnpm --filter web exec vitest run test/decision-validation.test.ts
```

Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/decision-validation.ts apps/web/test/decision-validation.test.ts
git commit -m "feat(web): add decision capture validation, seal guard, stakes-tier resolution"
```

---

### Task 3: `apps/web` — decisions Server Actions

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/src/lib/actions/decisions.ts`

- [ ] **Step 1: Add the shared package dependency**

In `apps/web/package.json`, add to `dependencies`:

```json
"@proof-os/shared": "workspace:*",
```

Run:

```bash
pnpm install
```

- [ ] **Step 2: Implement the Server Actions**

Create `apps/web/src/lib/actions/decisions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import {
  validateDecisionCapture,
  assertNoSealedFieldEdit,
  resolveStakesTier,
  type SealedFieldEdit,
} from "@/lib/decision-validation";

export interface DocketCard {
  decisionEntryId: string;
  decisionSummary: string;
  decisionDate: string;
  reviewDueDate: string;
  stakesTier: "standard" | "sprint" | "seed";
  tripwire: string | null;
  daysOverdue: number;
}

export interface DecisionForGrading {
  id: string;
  decisionSummary: string;
  context: string | null;
  chosenOption: string;
  decisionDate: string;
  confidencePct: number;
  expectedOutcome: string;
  chosenRationale: string | null;
  stakesTier: "standard" | "sprint" | "seed";
  alreadyReviewed: boolean;
  reviewRevised: boolean;
}

export interface RatingCurrent {
  rating: number;
  gradedCount: number;
  isProvisional: boolean;
  tier: string;
}

export interface CalibrationBucket {
  bucket: number;
  n: number;
  hitRate: number;
  avgConfidence: number;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

async function userTimezone(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<string> {
  const { data } = await supabase.from("users").select("timezone").eq("id", userId).single();
  return data?.timezone ?? "UTC";
}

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
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const check = validateDecisionCapture({
    decisionSummary: input.decisionSummary,
    expectedOutcome: input.expectedOutcome,
    confidencePct: input.confidencePct,
    reviewDueDate: input.reviewDueDate,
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
      sealed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Failed." };

  revalidatePath("/docket");
  revalidatePath("/");
  return { ok: true, id: data.id };
}

/** Only fields allowed to change post-seal; throws if a sealed field sneaks in. */
export async function updateDecisionEntry(
  id: string,
  edit: SealedFieldEdit,
): Promise<{ ok: boolean; error?: string }> {
  assertNoSealedFieldEdit(edit);

  const { supabase } = await requireUser();
  const patch: Record<string, string> = {};
  if (edit.context !== undefined) patch.context = edit.context;
  if (edit.tripwire !== undefined) patch.tripwire = edit.tripwire;
  if (edit.keyAssumptions !== undefined) patch.key_assumptions = edit.keyAssumptions;
  if (edit.emotionalState !== undefined) patch.emotional_state = edit.emotionalState;

  const { error } = await supabase.from("decision_entries").update(patch).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/docket");
  return { ok: true };
}

export async function extendReviewDue(id: string): Promise<{ ok: boolean; error?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const timezone = await userTimezone(supabase, user.id);
  const today = new Date(todayKeyInTimezone(timezone));
  today.setDate(today.getDate() + 30);
  const newDueDate = today.toISOString().slice(0, 10);

  const { error } = await supabase
    .from("decision_entries")
    .update({ review_due_date: newDueDate })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/docket");
  return { ok: true, error: undefined };
}

export async function getDocket(): Promise<DocketCard[]> {
  const { supabase, user } = await requireUser();
  if (!user) return [];

  const { data } = await supabase
    .from("docket")
    .select("decision_entry_id, decision_summary, decision_date, review_due_date, stakes_tier, tripwire, days_overdue")
    .order("review_due_date", { ascending: true });

  return (data ?? []).map((d) => ({
    decisionEntryId: d.decision_entry_id,
    decisionSummary: d.decision_summary,
    decisionDate: d.decision_date,
    reviewDueDate: d.review_due_date,
    stakesTier: d.stakes_tier,
    tripwire: d.tripwire,
    daysOverdue: d.days_overdue,
  }));
}

export async function getDecisionForGrading(id: string): Promise<DecisionForGrading | null> {
  const { supabase, user } = await requireUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("decision_entries")
    .select(
      "id, decision_summary, context, chosen_option, decision_date, confidence_pct, expected_outcome, chosen_rationale, stakes_tier, decision_reviews(revised_after_reveal)",
    )
    .eq("id", id)
    .eq("user_id", user.id)
    .single();
  if (error || !data) return null;

  const review = Array.isArray(data.decision_reviews) ? data.decision_reviews[0] : data.decision_reviews;

  return {
    id: data.id,
    decisionSummary: data.decision_summary,
    context: data.context,
    chosenOption: data.chosen_option,
    decisionDate: data.decision_date,
    confidencePct: data.confidence_pct,
    expectedOutcome: data.expected_outcome,
    chosenRationale: data.chosen_rationale,
    stakesTier: data.stakes_tier,
    alreadyReviewed: !!review,
    reviewRevised: !!review?.revised_after_reveal,
  };
}

export async function getRatingCurrent(): Promise<RatingCurrent | null> {
  const { supabase, user } = await requireUser();
  if (!user) return null;

  const { data } = await supabase
    .from("rating_current")
    .select("rating, graded_count, is_provisional, tier")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return null;

  return {
    rating: Math.round(Number(data.rating)),
    gradedCount: data.graded_count,
    isProvisional: data.is_provisional,
    tier: data.tier,
  };
}

export async function getCalibration(): Promise<CalibrationBucket[]> {
  const { supabase, user } = await requireUser();
  if (!user) return [];

  const { data } = await supabase
    .from("decision_calibration")
    .select("bucket, n, hit_rate, avg_confidence")
    .eq("user_id", user.id)
    .order("bucket", { ascending: true });

  return (data ?? []).map((b) => ({
    bucket: b.bucket,
    n: b.n,
    hitRate: Number(b.hit_rate),
    avgConfidence: Number(b.avg_confidence),
  }));
}
```

- [ ] **Step 3: Build to confirm no type errors**

```bash
pnpm --filter web build
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/lib/actions/decisions.ts
git commit -m "feat(web): add decisions Server Actions (capture/seal, Docket, grading reads)"
```

---

### Task 4: `apps/api` — GradingService + GradingController

**Files:**
- Create: `apps/api/src/modules/grading/grading.service.ts`
- Create: `apps/api/src/modules/grading/grading.controller.ts`
- Modify: `apps/api/src/app.module.ts`

- [ ] **Step 1: Implement GradingService**

Create `apps/api/src/modules/grading/grading.service.ts`:

```ts
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { updateRating, type DecisionKind, type OutcomeScore } from '@proof-os/shared';
import { SupabaseService } from '../supabase/supabase.service';

export interface GradeInput {
  actualOutcome: string;
  outcomeScore: OutcomeScore;
  wasGoodDecision: boolean | null;
  lesson: string | null;
}

export interface GradeResult {
  reviewId: string;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
  isProvisional: boolean;
  gradedCount: number;
}

@Injectable()
export class GradingService {
  constructor(private readonly supabase: SupabaseService) {}

  async grade(userId: string, decisionEntryId: string, input: GradeInput): Promise<GradeResult> {
    const client = this.supabase.client;

    const { data: decision, error: decisionError } = await client
      .from('decision_entries')
      .select('id, confidence_pct, stakes_tier, sealed_at, user_id')
      .eq('id', decisionEntryId)
      .single();
    if (decisionError || !decision) throw new NotFoundException('Decision not found');
    if (decision.user_id !== userId) throw new ForbiddenException('Not your decision');
    if (!decision.sealed_at) throw new BadRequestException('Decision is not sealed yet');

    const { data: existingReview } = await client
      .from('decision_reviews')
      .select('id')
      .eq('decision_entry_id', decisionEntryId)
      .maybeSingle();
    if (existingReview) throw new BadRequestException('Decision already graded -- use the revise endpoint');

    const { data: ratingRow, error: ratingError } = await client
      .from('rating_state')
      .select('rating, graded_count')
      .eq('user_id', userId)
      .single();
    if (ratingError || !ratingRow) throw new NotFoundException('Rating state not found for user');

    const result = updateRating({
      rating: Number(ratingRow.rating),
      gradedCount: ratingRow.graded_count,
      confidence: decision.confidence_pct,
      outcome: input.outcomeScore,
      kind: decision.stakes_tier as DecisionKind,
    });

    const weight = decision.stakes_tier === 'seed' ? 0.25 : decision.stakes_tier === 'sprint' ? 0.5 : 1.0;

    const { data: reviewId, error: rpcError } = await client.rpc('apply_grade', {
      p_decision_entry_id: decisionEntryId,
      p_user_id: userId,
      p_actual_outcome: input.actualOutcome,
      p_outcome_score: input.outcomeScore,
      p_was_good_decision: input.wasGoodDecision,
      p_lesson: input.lesson,
      p_new_rating: result.newRating,
      p_delta: result.delta,
      p_brier: result.brier,
      p_k_factor: result.k,
      p_weight: weight,
    });
    if (rpcError) throw new BadRequestException(rpcError.message);

    return {
      reviewId: reviewId as string,
      ratingBefore: Number(ratingRow.rating),
      ratingAfter: result.newRating,
      delta: result.delta,
      isProvisional: ratingRow.graded_count + 1 < 10,
      gradedCount: ratingRow.graded_count + 1,
    };
  }

  async revise(userId: string, decisionEntryId: string, input: GradeInput): Promise<GradeResult> {
    const client = this.supabase.client;

    const { data: decision, error: decisionError } = await client
      .from('decision_entries')
      .select('id, confidence_pct, stakes_tier, user_id')
      .eq('id', decisionEntryId)
      .single();
    if (decisionError || !decision) throw new NotFoundException('Decision not found');
    if (decision.user_id !== userId) throw new ForbiddenException('Not your decision');

    const { data: review, error: reviewError } = await client
      .from('decision_reviews')
      .select('id, revised_after_reveal')
      .eq('decision_entry_id', decisionEntryId)
      .single();
    if (reviewError || !review) throw new NotFoundException('No grade to revise');
    if (review.revised_after_reveal) throw new BadRequestException('Already revised once -- no further revisions allowed');

    const { data: ratingRow, error: ratingError } = await client
      .from('rating_state')
      .select('rating, graded_count')
      .eq('user_id', userId)
      .single();
    if (ratingError || !ratingRow) throw new NotFoundException('Rating state not found for user');

    const result = updateRating({
      rating: Number(ratingRow.rating),
      gradedCount: ratingRow.graded_count,
      confidence: decision.confidence_pct,
      outcome: input.outcomeScore,
      kind: decision.stakes_tier as DecisionKind,
    });
    const weight = decision.stakes_tier === 'seed' ? 0.25 : decision.stakes_tier === 'sprint' ? 0.5 : 1.0;

    const { error: rpcError } = await client.rpc('apply_grade_revision', {
      p_decision_review_id: review.id,
      p_user_id: userId,
      p_actual_outcome: input.actualOutcome,
      p_outcome_score: input.outcomeScore,
      p_was_good_decision: input.wasGoodDecision,
      p_lesson: input.lesson,
      p_new_rating: result.newRating,
      p_delta: result.delta,
      p_brier: result.brier,
      p_k_factor: result.k,
      p_weight: weight,
    });
    if (rpcError) throw new BadRequestException(rpcError.message);

    return {
      reviewId: review.id,
      ratingBefore: Number(ratingRow.rating),
      ratingAfter: result.newRating,
      delta: result.delta,
      isProvisional: ratingRow.graded_count + 1 < 10,
      gradedCount: ratingRow.graded_count + 1,
    };
  }
}
```

- [ ] **Step 2: Implement GradingController**

Create `apps/api/src/modules/grading/grading.controller.ts`:

```ts
import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { GradingService, type GradeInput, type GradeResult } from './grading.service';

@Controller('decisions')
@UseGuards(SupabaseAuthGuard)
export class GradingController {
  constructor(private readonly gradingService: GradingService) {}

  @Post(':id/grade')
  async grade(
    @Param('id') id: string,
    @Body() body: GradeInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GradeResult> {
    return this.gradingService.grade(user.id, id, body);
  }

  @Post(':id/grade/revise')
  async revise(
    @Param('id') id: string,
    @Body() body: GradeInput,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GradeResult> {
    return this.gradingService.revise(user.id, id, body);
  }
}
```

- [ ] **Step 3: Register in the module**

Modify `apps/api/src/app.module.ts` — add the imports and register `GradingController`/`GradingService`:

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
import { GradingController } from './modules/grading/grading.controller';
import { GradingService } from './modules/grading/grading.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [AppController, HealthController, UsersController, RingController, GradingController],
  providers: [AppService, SupabaseService, RingService, GradingService],
})
export class AppModule {}
```

- [ ] **Step 4: Add the shared dependency and build**

`@proof-os/shared` is already a dependency of `apps/api` (added in M2). Build:

```bash
pnpm --filter api build
```

Expected: clean build.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/grading apps/api/src/app.module.ts
git commit -m "feat(api): add GradingService + POST /decisions/:id/grade(/revise)

Computes the rating update in TypeScript via updateRating from
@proof-os/shared, then persists it atomically through the apply_grade /
apply_grade_revision Postgres functions added in the schema task."
```

---

### Task 5: `apps/api` — grading e2e tests (happy path, revision, floor/cap property test, immutability)

**Files:**
- Create: `apps/api/test/grading.e2e-spec.ts`

- [ ] **Step 1: Write the tests**

Create `apps/api/test/grading.e2e-spec.ts`:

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

async function sealDecision(
  admin: SupabaseClient,
  userId: string,
  overrides: Partial<{ confidence_pct: number; stakes_tier: string }> = {},
) {
  const { data, error } = await admin
    .from('decision_entries')
    .insert({
      user_id: userId,
      decision_date: new Date().toISOString().slice(0, 10),
      decision_summary: 'Test decision',
      chosen_option: 'Option A',
      expected_outcome: 'It works out',
      confidence_pct: overrides.confidence_pct ?? 85,
      review_due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      stakes_tier: overrides.stakes_tier ?? 'standard',
      sealed_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

describe('Grading (e2e, live local Supabase)', () => {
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

  it('grades a decision and moves the rating, persisting all three tables atomically', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId, { confidence_pct: 85 });

    const res = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'It worked', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    expect(res.status).toBe(201);
    expect(res.body.ratingAfter).toBeGreaterThan(res.body.ratingBefore);

    const { data: review } = await admin
      .from('decision_reviews')
      .select('id, outcome_score')
      .eq('decision_entry_id', decisionId)
      .single();
    expect(review).toBeTruthy();

    const { data: ratingState } = await admin.from('rating_state').select('rating, graded_count').eq('user_id', userId).single();
    expect(Number(ratingState!.rating)).toBeCloseTo(res.body.ratingAfter, 5);
    expect(ratingState!.graded_count).toBe(1);

    const { data: history } = await admin.from('rating_history').select('*').eq('decision_review_id', review!.id).single();
    expect(history).toBeTruthy();
    expect(Number(history!.delta)).toBeCloseTo(res.body.delta, 5);

    const { data: decisionRow } = await admin.from('decision_entries').select('status').eq('id', decisionId).single();
    expect(decisionRow!.status).toBe('reviewed');
  });

  it('rejects grading the same decision twice via /grade', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId);

    await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'It worked', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    const res = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'again', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    expect(res.status).toBe(400);
  });

  it('allows exactly one revision, appending a second rating_history row', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-c-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId, { confidence_pct: 85 });

    await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'Thought it worked', outcomeScore: 1, wasGoodDecision: true, lesson: null });

    const reviseRes = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade/revise`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'Actually it missed', outcomeScore: 0, wasGoodDecision: false, lesson: 'Misremembered' });
    expect(reviseRes.status).toBe(201);

    const { data: review } = await admin
      .from('decision_reviews')
      .select('id, revised_after_reveal, outcome_score')
      .eq('decision_entry_id', decisionId)
      .single();
    expect(review!.revised_after_reveal).toBe(true);
    expect(Number(review!.outcome_score)).toBe(0);

    const { data: historyRows } = await admin
      .from('rating_history')
      .select('id')
      .eq('decision_review_id', review!.id);
    expect(historyRows).toHaveLength(2);

    const secondRevise = await request(app.getHttpServer())
      .post(`/decisions/${decisionId}/grade/revise`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ actualOutcome: 'once more', outcomeScore: 1, wasGoodDecision: true, lesson: null });
    expect(secondRevise.status).toBe(400);
  });

  it('never breaches the -30 single-loss cap or the 1000 floor across a run of confident misses', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `grade-d-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    for (let i = 0; i < 8; i++) {
      const decisionId = await sealDecision(admin, userId, { confidence_pct: 95 });
      const res = await request(app.getHttpServer())
        .post(`/decisions/${decisionId}/grade`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ actualOutcome: 'missed', outcomeScore: 0, wasGoodDecision: false, lesson: null });

      expect(res.body.delta).toBeGreaterThanOrEqual(-30);
      expect(res.body.ratingAfter).toBeGreaterThanOrEqual(1000);
    }

    const { data: ratingState } = await admin.from('rating_state').select('rating, graded_count').eq('user_id', userId).single();
    expect(Number(ratingState!.rating)).toBeGreaterThanOrEqual(1000);
    expect(ratingState!.graded_count).toBe(8);

    const { data: history } = await admin.from('rating_history').select('delta').eq('user_id', userId);
    for (const row of history!) {
      expect(Number(row.delta)).toBeGreaterThanOrEqual(-30);
    }
  });

  it('the DB trigger rejects a direct service-role edit of a sealed field, bypassing the API entirely', async () => {
    const { userId } = await createSignedInUser(admin, `grade-e-${Date.now()}@example.com`);
    createdUserIds.push(userId);
    const decisionId = await sealDecision(admin, userId, { confidence_pct: 70 });

    const { error } = await admin
      .from('decision_entries')
      .update({ confidence_pct: 99 })
      .eq('id', decisionId);

    expect(error).toBeTruthy();
    expect(error!.message).toMatch(/immutable/i);

    const { data: unchanged } = await admin
      .from('decision_entries')
      .select('confidence_pct')
      .eq('id', decisionId)
      .single();
    expect(unchanged!.confidence_pct).toBe(70);
  });
});
```

- [ ] **Step 2: Run against the live local Supabase instance**

```bash
pnpm --filter api exec jest --config test/jest-e2e.json grading.e2e-spec.ts
```

Expected: PASS (5 tests).

- [ ] **Step 3: Commit**

```bash
git add apps/api/test/grading.e2e-spec.ts
git commit -m "test(api): add grading e2e tests (happy path, revision, floor/cap, trigger)"
```

---

### Task 6: `apps/web` — decision capture form

**Files:**
- Create: `apps/web/src/app/decisions/new/page.tsx`
- Create: `apps/web/src/components/decision-capture-form.tsx`

- [ ] **Step 1: Page**

Create `apps/web/src/app/decisions/new/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRatingCurrent } from "@/lib/actions/decisions";
import { DecisionCaptureForm } from "@/components/decision-capture-form";

export default async function NewDecisionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const rating = await getRatingCurrent();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Seal a decision</h1>
      <DecisionCaptureForm rating={rating} />
    </main>
  );
}
```

- [ ] **Step 2: Form component with the live stake preview**

Create `apps/web/src/components/decision-capture-form.tsx`:

```tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { stakePreview } from "@proof-os/shared";
import { createAndSealDecision } from "@/lib/actions/decisions";
import type { RatingCurrent } from "@/lib/actions/decisions";

interface DecisionCaptureFormProps {
  rating: RatingCurrent | null;
}

function defaultReviewDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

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

- [ ] **Step 3: Build**

```bash
pnpm --filter web build
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/decisions apps/web/src/components/decision-capture-form.tsx
git commit -m "feat(web): add the decision capture + seal form with live stake preview"
```

---

### Task 7: `apps/web` — the Docket

**Files:**
- Create: `apps/web/src/app/docket/page.tsx`
- Create: `apps/web/src/components/docket-list.tsx`

- [ ] **Step 1: Page**

Create `apps/web/src/app/docket/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDocket } from "@/lib/actions/decisions";
import { DocketList } from "@/components/docket-list";

export default async function DocketPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const cards = await getDocket();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">The Docket</h1>
      <DocketList cards={cards} />
    </main>
  );
}
```

- [ ] **Step 2: List component**

Create `apps/web/src/components/docket-list.tsx`:

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { extendReviewDue, type DocketCard } from "@/lib/actions/decisions";

export function DocketList({ cards }: { cards: DocketCard[] }) {
  const [items, setItems] = useState(cards);
  const [extendedIds, setExtendedIds] = useState<Set<string>>(new Set());
  const surfaced = items.slice(0, 3);
  const hiddenCount = Math.max(0, items.length - 3);

  async function handleExtend(id: string) {
    setExtendedIds((prev) => new Set(prev).add(id));
    await extendReviewDue(id);
    setItems((prev) => prev.filter((c) => c.decisionEntryId !== id));
  }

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

  return (
    <div className="flex flex-col gap-3">
      {surfaced.map((card) => (
        <div key={card.decisionEntryId} className="glass rounded-2xl px-4 py-3.5">
          <div className="text-sm text-ink">{card.decisionSummary}</div>
          <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
            <span>Sealed {card.decisionDate}</span>
            <span className="tabular blur-[12px] select-none">85%</span>
          </div>
          <div className="mt-3 flex gap-2">
            <Link
              href={`/docket/${card.decisionEntryId}/grade`}
              className="gradient-accent rounded-xl px-3 py-1.5 text-xs font-medium text-bg"
            >
              Record what happened
            </Link>
            <button
              onClick={() => handleExtend(card.decisionEntryId)}
              disabled={extendedIds.has(card.decisionEntryId)}
              className="text-xs text-ink-muted underline"
            >
              Still unresolved — extend 30 days
            </button>
          </div>
        </div>
      ))}
      {hiddenCount > 0 && (
        <p className="text-center text-xs text-ink-muted">+{hiddenCount} more behind these.</p>
      )}
    </div>
  );
}
```

Note: the `85%` under the blur is a fixed placeholder, never the real value — the `docket` view deliberately excludes `confidence_pct` (see this plan's Architecture section), so there is no real number here to leak.

- [ ] **Step 3: Build**

```bash
pnpm --filter web build
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/docket/page.tsx apps/web/src/components/docket-list.tsx
git commit -m "feat(web): add the Docket list (max 3 surfaced, extend-30-days action)"
```

---

### Task 8: `apps/web` — server-to-server grading calls + the blind grading/reveal flow

**Files:**
- Create: `apps/web/src/lib/grading.ts`
- Create: `apps/web/src/components/blind-spot-card.tsx`
- Create: `apps/web/src/components/grading-flow.tsx`
- Create: `apps/web/src/app/docket/[id]/grade/page.tsx`

- [ ] **Step 1: Server-to-server grading calls**

Create `apps/web/src/lib/grading.ts`:

```ts
import { createClient } from "@/lib/supabase/server";

export interface GradeResult {
  reviewId: string;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
  isProvisional: boolean;
  gradedCount: number;
}

export interface GradeInput {
  actualOutcome: string;
  outcomeScore: 0 | 0.5 | 1;
  wasGoodDecision: boolean | null;
  lesson: string | null;
}

async function callGradingEndpoint(path: string, input: GradeInput): Promise<GradeResult | { error: string }> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { error: "Not signed in." };

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { error: body.message ?? `Request failed (${res.status})` };
  }
  return res.json();
}

export async function submitGrade(decisionId: string, input: GradeInput) {
  "use server";
  return callGradingEndpoint(`/decisions/${decisionId}/grade`, input);
}

export async function submitGradeRevision(decisionId: string, input: GradeInput) {
  "use server";
  return callGradingEndpoint(`/decisions/${decisionId}/grade/revise`, input);
}
```

- [ ] **Step 2: Blind Spot card**

Create `apps/web/src/components/blind-spot-card.tsx`:

```tsx
"use client";

import { motion } from "motion/react";
import type { CalibrationBucket } from "@/lib/actions/decisions";

interface BlindSpotCardProps {
  confidencePct: number;
  bucket: CalibrationBucket | null;
  delta: number;
}

/**
 * The canonical copy in the experience doc ("You were 85% confident on
 * vendor decisions...") needs decision categorization/tagging that doesn't
 * exist in this schema yet (that's AI-categorization territory, M4+). This
 * uses the confidence-bucket pattern from decision_calibration instead --
 * still data-derived and pattern-level, just bucketed by confidence rather
 * than by topic. Falls back to a single-decision framing when the bucket
 * doesn't have enough decisions yet to honestly claim a pattern (n < 3).
 */
export function BlindSpotCard({ confidencePct, bucket, delta }: BlindSpotCardProps) {
  const hasPattern = bucket && bucket.n >= 3;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="glass rounded-2xl px-5 py-6"
    >
      <div className="text-xs uppercase tracking-wide text-ink-muted">Blind spot</div>
      <p className="mt-2 text-sm text-ink">
        {hasPattern ? (
          <>
            You were {bucket!.avgConfidence}% confident on decisions like this; graded hit rate{" "}
            {bucket!.hitRate}% across {bucket!.n}.
          </>
        ) : (
          <>You were {confidencePct}% confident on this one. It didn't land.</>
        )}
      </p>
      <p className="tabular mt-3 text-lg font-semibold text-rating-down">{Math.round(delta)}</p>
    </motion.div>
  );
}
```

- [ ] **Step 3: The grading flow (entry → blind → reveal)**

Create `apps/web/src/components/grading-flow.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import type { DecisionForGrading, CalibrationBucket } from "@/lib/actions/decisions";
import { submitGrade, submitGradeRevision } from "@/lib/grading";
import { BlindSpotCard } from "@/components/blind-spot-card";

type Step = "entry" | "blind" | "revealing" | "revised";

interface GradingFlowProps {
  decision: DecisionForGrading;
  calibration: CalibrationBucket[];
}

export function GradingFlow({ decision, calibration }: GradingFlowProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("entry");
  const [actualOutcome, setActualOutcome] = useState("");
  const [outcomeScore, setOutcomeScore] = useState<0 | 0.5 | 1 | null>(null);
  const [wasGoodDecision, setWasGoodDecision] = useState<boolean | null>(null);
  const [lesson, setLesson] = useState("");
  const [result, setResult] = useState<{ delta: number; ratingAfter: number; isProvisional: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [canRevise, setCanRevise] = useState(true);

  const bucket = calibration.find((b) => decision.confidencePct >= b.bucket && decision.confidencePct < b.bucket + 10) ?? null;

  async function handleSubmit() {
    if (outcomeScore === null) {
      setError("Grade the outcome first.");
      return;
    }
    setSubmitting(true);
    const res = await submitGrade(decision.id, {
      actualOutcome,
      outcomeScore,
      wasGoodDecision,
      lesson: lesson || null,
    });
    setSubmitting(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setResult({ delta: res.delta, ratingAfter: res.ratingAfter, isProvisional: res.isProvisional });
    setStep("revealing");
  }

  async function handleRevise() {
    if (outcomeScore === null) return;
    setSubmitting(true);
    const res = await submitGradeRevision(decision.id, {
      actualOutcome,
      outcomeScore,
      wasGoodDecision,
      lesson: lesson || null,
    });
    setSubmitting(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setResult({ delta: res.delta, ratingAfter: res.ratingAfter, isProvisional: res.isProvisional });
    setCanRevise(false);
    setStep("revised");
  }

  if (step === "entry") {
    return (
      <div className="flex flex-col gap-4">
        <div className="glass rounded-2xl px-5 py-6">
          <div className="text-xs text-ink-muted">Sealed {decision.decisionDate}</div>
          <h1 className="mt-1 text-lg font-semibold text-ink">{decision.decisionSummary}</h1>
          <div className="mt-3 tabular text-3xl blur-[12px] select-none">85%</div>
        </div>
        <button
          onClick={() => setStep("blind")}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          Record what happened
        </button>
      </div>
    );
  }

  if (step === "blind") {
    return (
      <div className="flex flex-col gap-4">
        <div className="glass rounded-2xl px-5 py-4 text-sm text-ink-muted">
          {decision.decisionSummary}
          {decision.context && <p className="mt-1">{decision.context}</p>}
          <p className="mt-1">Chose: {decision.chosenOption}</p>
        </div>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What actually happened?</label>
          <textarea
            value={actualOutcome}
            onChange={(e) => setActualOutcome(e.target.value)}
            rows={3}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Outcome, from memory</label>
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

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">
            Was this a good decision, independent of luck?
          </label>
          <p className="text-xs text-ink-muted">This never moves your rating.</p>
          <div className="flex gap-2">
            <button
              onClick={() => setWasGoodDecision(true)}
              className={`flex-1 rounded-xl py-2 text-sm ${wasGoodDecision === true ? "gradient-accent text-bg" : "glass text-ink-muted"}`}
            >
              Yes
            </button>
            <button
              onClick={() => setWasGoodDecision(false)}
              className={`flex-1 rounded-xl py-2 text-sm ${wasGoodDecision === false ? "gradient-accent text-bg" : "glass text-ink-muted"}`}
            >
              No
            </button>
          </div>
        </div>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Lesson (optional)</label>
          <textarea value={lesson} onChange={(e) => setLesson(e.target.value)} rows={2} className="bg-transparent text-sm text-ink outline-none" />
        </div>

        {error && <p className="text-sm text-rating-down">{error}</p>}

        <button
          onClick={handleSubmit}
          disabled={submitting}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          {submitting ? "Sealing the verdict…" : "Reveal"}
        </button>
      </div>
    );
  }

  // step === "revealing" or "revised"
  const isDrop = (result?.delta ?? 0) < 0;

  return (
    <div className="flex flex-col gap-4">
      {isDrop && (
        <BlindSpotCard confidencePct={decision.confidencePct} bucket={bucket} delta={result!.delta} />
      )}

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.6 }} className="glass rounded-2xl px-5 py-6">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs uppercase tracking-wide text-ink-muted">You expected</div>
            <p className="mt-1 text-ink">{decision.expectedOutcome}</p>
            <p className="tabular mt-2 text-2xl font-semibold text-ink">{decision.confidencePct}%</p>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-ink-muted">What happened</div>
            <p className="mt-1 text-ink">{actualOutcome}</p>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.6, duration: 0.9 }}
        className="glass flex items-center justify-between rounded-2xl px-5 py-4"
      >
        <span className="text-sm text-ink-muted">Judgment Rating</span>
        <span className={`tabular text-2xl font-semibold ${isDrop ? "text-rating-down" : "text-rating-up"}`}>
          {result!.delta >= 0 ? "+" : ""}
          {Math.round(result!.delta)} → {result!.isProvisional && "~"}
          {Math.round(result!.ratingAfter)}
        </span>
      </motion.div>

      {step === "revealing" && canRevise && (
        <button onClick={() => setStep("blind")} className="text-xs text-ink-muted underline">
          Revise my grade (allowed once)
        </button>
      )}

      <button onClick={() => router.push("/docket")} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
        Close
      </button>
    </div>
  );
}
```

Note: "Revise my grade" simply returns to the `blind` step, which now calls `submitGradeRevision` instead of `submitGrade` on the next reveal — handled by tracking that a result already exists (`step === "revised"` after the revision completes) rather than re-deriving revise-vs-grade from scratch. `handleRevise` is wired to the same submit button by checking whether `result` is already set before `handleSubmit` — for clarity, the simplest correct fix is: change the "blind" step's submit button's `onClick` to call `result ? handleRevise : handleSubmit`.

- [ ] **Step 4: Fix the submit handler to route to revision after a first reveal**

In `grading-flow.tsx`, change the blind step's submit button:

```tsx
        <button
          onClick={result ? handleRevise : handleSubmit}
          disabled={submitting}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          {submitting ? "Sealing the verdict…" : result ? "Reveal revised verdict" : "Reveal"}
        </button>
```

- [ ] **Step 5: Page wiring**

Create `apps/web/src/app/docket/[id]/grade/page.tsx`:

```tsx
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDecisionForGrading, getCalibration } from "@/lib/actions/decisions";
import { GradingFlow } from "@/components/grading-flow";

export default async function GradeDecisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [decision, calibration] = await Promise.all([getDecisionForGrading(id), getCalibration()]);
  if (!decision) notFound();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <GradingFlow decision={decision} calibration={calibration} />
    </main>
  );
}
```

- [ ] **Step 6: Build**

```bash
pnpm --filter web build
```

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/lib/grading.ts apps/web/src/components/blind-spot-card.tsx apps/web/src/components/grading-flow.tsx apps/web/src/app/docket/[id]
git commit -m "feat(web): add the blind grading + reveal flow, wired to apps/api"
```

---

### Task 9: `apps/web` — calibration curve + rating badge wiring

**Files:**
- Create: `apps/web/src/components/calibration-curve.tsx`
- Modify: `apps/web/src/components/rating-badge.tsx`

- [ ] **Step 1: Make `delta` optional on RatingBadge**

In `apps/web/src/components/rating-badge.tsx`, change the props and the pill's render guard:

```tsx
interface RatingBadgeProps {
  value: number;
  tier: string;
  delta?: number;
  provisional?: boolean;
}
```

```tsx
export function RatingBadge({ value, tier, delta, provisional }: RatingBadgeProps) {
  const displayed = useCountUp(value);
  const positive = (delta ?? 0) >= 0;

  return (
    <div className="glass flex items-center justify-between rounded-2xl px-5 py-4">
      <div>
        <div className="text-xs uppercase tracking-wide text-ink-muted">
          Judgment Rating
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tabular text-3xl font-semibold text-ink">
            {provisional && "~"}
            {displayed}
          </span>
          <span className="text-sm text-ink-muted">{tier}</span>
        </div>
      </div>
      {delta !== undefined && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.4 }}
          className={`tabular rounded-full px-3 py-1 text-sm font-medium ${
            positive ? "bg-rating-up/10 text-rating-up" : "bg-rating-down/10 text-rating-down"
          }`}
        >
          {positive ? "+" : ""}
          {delta}
        </motion.div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Calibration curve component**

Create `apps/web/src/components/calibration-curve.tsx`:

```tsx
import type { CalibrationBucket } from "@/lib/actions/decisions";

interface CalibrationCurveProps {
  buckets: CalibrationBucket[];
  gradedCount: number;
}

export function CalibrationCurve({ buckets, gradedCount }: CalibrationCurveProps) {
  if (gradedCount < 10) {
    return (
      <div className="glass flex flex-col items-center gap-2 rounded-2xl px-5 py-8 text-center">
        <p className="text-sm text-ink-muted">
          Your calibration curve appears after 10 graded decisions — {gradedCount}/10.
        </p>
        <div className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-ink-muted/20">
          <div
            className="gradient-accent h-full rounded-full"
            style={{ width: `${Math.min(100, (gradedCount / 10) * 100)}%` }}
          />
        </div>
      </div>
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

- [ ] **Step 3: Build**

```bash
pnpm --filter web build
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/rating-badge.tsx apps/web/src/components/calibration-curve.tsx
git commit -m "feat(web): add calibration curve (with 10-grade ghost state) and make RatingBadge's delta optional"
```

---

### Task 10: Wire the Today screen to the real rating and a Docket entry point

**Files:**
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/components/today-view.tsx`
- Modify: `apps/web/src/lib/mock-data.ts` — remove `MOCK_RATING` entirely (no longer needed by anything)

- [ ] **Step 1: Remove the now-unused mock**

Replace the full contents of `apps/web/src/lib/mock-data.ts` with nothing meaningful left to keep — delete the file:

```bash
git rm apps/web/src/lib/mock-data.ts
```

- [ ] **Step 2: Update `page.tsx`**

In `apps/web/src/app/page.tsx`, replace the `MOCK_RATING` import and usage:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { fetchRingToday } from "@/lib/ring";
import { getChecklistRunsForDate } from "@/lib/actions/checklists";
import { getHabitsForDate } from "@/lib/actions/habits";
import { getMetricsForDate } from "@/lib/actions/metrics";
import { getRatingCurrent, getDocket } from "@/lib/actions/decisions";
import { TodayView } from "@/components/today-view";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const todayKey = todayKeyInTimezone(timezone);

  const [ring, checklists, habits, metrics, rating, docket] = await Promise.all([
    fetchRingToday(),
    getChecklistRunsForDate(todayKey),
    getHabitsForDate(todayKey),
    getMetricsForDate(todayKey),
    getRatingCurrent(),
    getDocket(),
  ]);

  return (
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
  );
}
```

- [ ] **Step 3: Update `today-view.tsx`**

In `apps/web/src/components/today-view.tsx`:

- Replace the `rating` prop type and remove the hardcoded shape:

```tsx
import type { RatingCurrent } from "@/lib/actions/decisions";
```

```tsx
interface TodayViewProps {
  timezone: string;
  todayKey: string;
  initialRing: RingToday | null;
  initialChecklists: ChecklistRunView[];
  initialHabits: HabitTodayView[];
  initialMetrics: MetricTodayView[];
  rating: RatingCurrent | null;
  docketCount: number;
}
```

- Update the function signature and the `RatingBadge` usage (drop the mocked `delta`):

```tsx
export function TodayView({
  timezone,
  todayKey,
  initialRing,
  initialChecklists,
  initialHabits,
  initialMetrics,
  rating,
  docketCount,
}: TodayViewProps) {
```

```tsx
      {rating && (
        <RatingBadge value={rating.rating} tier={rating.tier} provisional={rating.isProvisional} />
      )}
```

- Add a Docket link with the due-count pill to the header nav:

```tsx
        <nav className="flex items-center gap-3 text-xs text-ink-muted">
          <a href="/docket" className="flex items-center gap-1 underline">
            Docket
            {docketCount > 0 && (
              <span className="tabular rounded-full bg-ink-muted/15 px-1.5 py-0.5 text-[10px] text-ink">
                {docketCount}
              </span>
            )}
          </a>
          <a href="/decisions/new" className="underline">
            Seal a decision
          </a>
          <a href="/checklists" className="underline">
            Checklists
          </a>
          <a href="/habits" className="underline">
            Habits
          </a>
          <a href="/metrics" className="underline">
            Metrics
          </a>
          <a href="/settings" className="underline">
            Settings
          </a>
        </nav>
```

- [ ] **Step 4: Build and run the full test suite**

```bash
pnpm --filter web build
pnpm --filter web exec vitest run
```

Expected: clean build, all tests pass (no test referenced `MOCK_RATING`, so nothing breaks).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/page.tsx apps/web/src/components/today-view.tsx
git commit -m "feat(web): wire the Today screen to the real Judgment Rating and Docket count

Removes mock-data.ts entirely -- every number on the Today screen is now
backed by real persistence."
```

---

### Task 11: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Run every automated check**

```bash
pnpm -r build
pnpm -r test
```

Expected: all green, including the new `decision-validation.test.ts`, `grading.e2e-spec.ts` (requires local Supabase running).

- [ ] **Step 2: Manual smoke test with both servers running**

Terminal 1: `pnpm --filter api start:dev`
Terminal 2: `pnpm --filter web dev`

Since driving Server Actions requires a real browser session (same PKCE limitation documented for M1/M2), verify the underlying data path with a throwaway script mirroring the exact operations (create+seal a decision with a past `review_due_date` so it's immediately due, confirm it appears on `/docket` conceptually via the `docket` view query, call `POST /decisions/:id/grade` with a real session token, confirm `decision_reviews`/`rating_state`/`rating_history` all land correctly and `decision_entries.status` flips to `reviewed`) — matching M2's Task 14 verification approach.

- [ ] **Step 3: Update the master plan's tracker**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, check off Milestone 3's tracker line and its brief section's two step-0 checkboxes, and add an "M3 Completion Notes" subsection (matching M0/M1/M2's style) documenting:
- The two new Postgres functions and why the math still lives only in `@proof-os/shared`.
- The Blind Spot card's confidence-bucket approximation (vs. the canonical topic-based copy, which needs categorization that doesn't exist until an AI-driven milestone).
- Any real bugs found during this milestone's live verification (update this list once the work is actually done — do not invent bugs that didn't happen).

- [ ] **Step 4: Update `CLAUDE.md` / `AGENTS.md`**

Move Milestone 3 from "What's Remaining" into "Progress", following the exact style already established for M0/M1/M2.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/plans/2026-07-05-proof-os-mlp.md CLAUDE.md AGENTS.md
git commit -m "docs: mark Milestone 3 complete, record M3 completion notes"
```

---

## Self-Review Notes (author)

- **Spec coverage:** capture+seal (Task 6), immutability enforced at both the API layer (Task 2's `assertNoSealedFieldEdit`, wired into Task 3's `updateDecisionEntry`) and the DB trigger (already existed; proven live in Task 5), the Docket at max-3/oldest-first/blurred-placeholder/extend-30-days (Task 7), blind grading two-step + reveal + Blind Spot card + one revision (Task 8), rating integration via `updateRating` persisted atomically (Tasks 1/4/5), provisional band + tier (Task 9/10), calibration curve with the 10-grade ghost state (Task 9). All acceptance criteria from the brief are covered.
- **Placeholder scan:** no `TODO`/`TBD` — every step has real, complete code.
- **Type consistency:** `DocketCard`, `DecisionForGrading`, `RatingCurrent`, `CalibrationBucket`, `GradeInput`, `GradeResult` are each defined once (in `actions/decisions.ts` or `grading.ts`/`grading.service.ts`) and imported by name everywhere else — checked across `docket-list.tsx`, `grading-flow.tsx`, `blind-spot-card.tsx`, `calibration-curve.tsx`, `today-view.tsx`.
- **Explicitly out of scope, matching the brief:** the AI-driven decision capture (probe → structure → confirm) is M4. Topic-based Blind Spot categorization ("vendor decisions") needs tagging/AI categorization not in this schema — approximated with the confidence-bucket pattern instead, documented inline. The "seed" stakes tier (Verdict Zero retro-graded decision) is M5's onboarding scope; this plan's capture flow only ever produces `standard`/`sprint`.
