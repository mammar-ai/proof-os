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
import { calibrationUnlockCount, CALIBRATION_UNLOCK_THRESHOLD } from "@/lib/calibration-unlock";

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

export async function userTimezone(supabase: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<string> {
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
  return { ok: true };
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
