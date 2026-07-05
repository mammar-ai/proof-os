import {
  K_PROVISIONAL, K_STANDARD, PROVISIONAL_GRADES, FLOOR_GRADES,
  RATING_FLOOR, MAX_SINGLE_LOSS, SEED_WEIGHT, SPRINT_WEIGHT,
} from "./constants.js";

export type OutcomeScore = 0 | 0.5 | 1;
export type DecisionKind = "standard" | "seed" | "sprint";
export type Tier =
  | "Calibrating" | "Sound" | "Sharp" | "Shrewd" | "Master Operator" | "Oracle";

/** Brier score of a confidence (0-100) against an outcome. Lower is better. */
export function brier(confidence: number, outcome: OutcomeScore): number {
  const c = confidence / 100;
  return (c - outcome) ** 2;
}

/** Par score for a rating: logistic anchored at 1200, clamped to [-0.2, 0.85]. */
export function expectedScore(rating: number): number {
  const e = 2 / (1 + Math.exp(-(rating - 1200) / 350)) - 1;
  return Math.min(0.85, Math.max(-0.2, e));
}

export function kFactor(gradedCount: number): number {
  return gradedCount < PROVISIONAL_GRADES ? K_PROVISIONAL : K_STANDARD;
}

function weightFor(kind: DecisionKind): number {
  if (kind === "seed") return SEED_WEIGHT;
  if (kind === "sprint") return SPRINT_WEIGHT;
  return 1;
}

export interface RatingUpdateInput {
  rating: number;
  gradedCount: number; // grades completed BEFORE this one
  confidence: number;  // 0-100, locked at seal time
  outcome: OutcomeScore;
  kind: DecisionKind;
}

export interface RatingUpdate {
  newRating: number;
  delta: number;
  brier: number;
  k: number;
}

export function updateRating(input: RatingUpdateInput): RatingUpdate {
  const b = brier(input.confidence, input.outcome);
  const s = 1 - 2 * b;
  const e = expectedScore(input.rating);
  const k = kFactor(input.gradedCount);
  const raw = k * (s - e) * weightFor(input.kind);
  const capped = Math.max(raw, -MAX_SINGLE_LOSS);
  let newRating = input.rating + capped;
  if (input.gradedCount < FLOOR_GRADES && newRating < RATING_FLOOR) {
    newRating = RATING_FLOOR;
  }
  return { newRating, delta: newRating - input.rating, brier: b, k };
}

export function tierFor(rating: number): Tier {
  if (rating >= 2000) return "Oracle";
  if (rating >= 1800) return "Master Operator";
  if (rating >= 1600) return "Shrewd";
  if (rating >= 1400) return "Sharp";
  if (rating >= 1200) return "Sound";
  return "Calibrating";
}

/** Live stake preview for the capture slider: "At 85%: right +9 / wrong -24". */
export function stakePreview(
  p: Omit<RatingUpdateInput, "outcome">,
): { ifHit: number; ifMiss: number } {
  return {
    ifHit: updateRating({ ...p, outcome: 1 }).delta,
    ifMiss: updateRating({ ...p, outcome: 0 }).delta,
  };
}
