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
