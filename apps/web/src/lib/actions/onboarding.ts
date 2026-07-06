"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { validateDecisionCapture, resolveStakesTier } from "@/lib/decision-validation";
import { userTimezone } from "@/lib/actions/decisions";
import { microDecisionDueDate, resolveResumeStep, type OnboardingState, type OnboardingStep } from "@/lib/onboarding-validation";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

interface LiveWireInsertParams {
  decisionDate: string;
  decisionSummary: string;
  chosenOption: string;
  expectedOutcome: string;
  confidencePct: number;
  reviewDueDate: string;
  stakesTier: "standard" | "sprint";
}

/**
 * The shared INSERT for both the One Live Wire decision and its 48-hour
 * micro-decision sibling -- extracted so createLiveWireDecision and
 * createMicroDecision can each do their own single auth/timezone round trip
 * (see createMicroDecision's comment) without duplicating the insert itself.
 */
async function insertLiveWireDecision(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  params: LiveWireInsertParams,
): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { data, error } = await supabase
    .from("decision_entries")
    .insert({
      user_id: userId,
      decision_date: params.decisionDate,
      decision_summary: params.decisionSummary.trim(),
      chosen_option: params.chosenOption.trim(),
      expected_outcome: params.expectedOutcome.trim(),
      confidence_pct: params.confidencePct,
      review_due_date: params.reviewDueDate,
      stakes_tier: params.stakesTier,
      sealed_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: error?.message ?? "Failed." };

  return { ok: true, id: data.id };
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

  const timezone = await userTimezone(supabase, user.id);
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

  const check = validateDecisionCapture({
    decisionSummary: input.decisionSummary,
    expectedOutcome: input.expectedOutcome,
    confidencePct: input.confidencePct,
    reviewDueDate: input.reviewDueDate,
    domain: "other",
  });
  if (!check.ok) return { ok: false, error: check.error };

  const timezone = await userTimezone(supabase, user.id);
  const today = todayKeyInTimezone(timezone);
  const stakesTier = resolveStakesTier(today, input.reviewDueDate);

  return insertLiveWireDecision(supabase, user.id, {
    decisionDate: today,
    decisionSummary: input.decisionSummary,
    chosenOption: input.chosenOption,
    expectedOutcome: input.expectedOutcome,
    confidencePct: input.confidencePct,
    reviewDueDate: input.reviewDueDate,
    stakesTier,
  });
}

/**
 * The One Live Wire flow's 48-hour micro-decision. This used to delegate to
 * createLiveWireDecision as a plain function call, which meant a single
 * micro-decision creation ran requireUser() and the timezone SELECT twice
 * (once here, once inside createLiveWireDecision). It now does its own single
 * auth + timezone round trip and shares only the insert logic via
 * insertLiveWireDecision.
 */
export async function createMicroDecision(
  input: Omit<LiveWireDecisionInput, "reviewDueDate">,
): Promise<{ ok: boolean; error?: string; id?: string }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const timezone = await userTimezone(supabase, user.id);
  const today = todayKeyInTimezone(timezone);
  const reviewDueDate = microDecisionDueDate(today);

  const check = validateDecisionCapture({
    decisionSummary: input.decisionSummary,
    expectedOutcome: input.expectedOutcome,
    confidencePct: input.confidencePct,
    reviewDueDate,
    domain: "other",
  });
  if (!check.ok) return { ok: false, error: check.error };

  const stakesTier = resolveStakesTier(today, reviewDueDate);

  return insertLiveWireDecision(supabase, user.id, {
    decisionDate: today,
    decisionSummary: input.decisionSummary,
    chosenOption: input.chosenOption,
    expectedOutcome: input.expectedOutcome,
    confidencePct: input.confidencePct,
    reviewDueDate,
    stakesTier,
  });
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

export interface OnboardingReceiptIds {
  seedDecisionId?: string;
  liveWireDecisionId?: string;
  microDecisionId?: string;
  checklistId?: string;
}

/**
 * The Receipt screen (experience doc S5.3, step 5): everything built, every
 * line real. Matching by explicit id is exact; the stakes-tier/is_seed
 * heuristic below is a fallback for when a caller doesn't have the id (there
 * is no onboarding-navigation gating yet, and /decisions/new stays reachable
 * for real use even once there is, so an unrelated real decision sealed
 * elsewhere could otherwise be misattributed here). Task 6 (the onboarding
 * step UI, not yet built) is responsible for threading the ids returned by
 * createSeedDecision/createLiveWireDecision/createMicroDecision and the
 * checklist-creation action through to this call.
 */
export async function getOnboardingReceipt(ids: OnboardingReceiptIds = {}): Promise<OnboardingReceipt> {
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
    .select("id, decision_summary, review_due_date, stakes_tier, is_seed")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  const seed = ids.seedDecisionId
    ? decisions?.find((d) => d.id === ids.seedDecisionId) ?? null
    : decisions?.find((d) => d.is_seed) ?? null;
  const liveWire = ids.liveWireDecisionId
    ? decisions?.find((d) => d.id === ids.liveWireDecisionId) ?? null
    : decisions?.find((d) => !d.is_seed && d.stakes_tier === "standard") ?? null;
  const micro = ids.microDecisionId
    ? decisions?.find((d) => d.id === ids.microDecisionId) ?? null
    : decisions?.find((d) => !d.is_seed && d.stakes_tier === "sprint") ?? null;

  const checklist = ids.checklistId
    ? ((
        await supabase
          .from("checklists")
          .select("id, name, checklist_items(content, is_killer_item)")
          .eq("user_id", user.id)
          .eq("id", ids.checklistId)
          .maybeSingle()
      ).data ?? null)
    : ((
        await supabase
          .from("checklists")
          .select("id, name, checklist_items(content, is_killer_item)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true })
          .limit(1)
      ).data?.[0] ?? null);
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

/** Persists the exact in-progress onboarding step on every transition, so a reload resumes precisely -- not just from the coarser derived-state heuristic. */
export async function setOnboardingStep(step: OnboardingStep): Promise<{ ok: boolean }> {
  const { supabase, user } = await requireUser();
  if (!user) return { ok: false };

  const { error } = await supabase.from("users").update({ onboarding_current_step: step }).eq("id", user.id);
  return { ok: !error };
}

/** Server-side resume-step resolution, used by /onboarding/page.tsx. */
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
