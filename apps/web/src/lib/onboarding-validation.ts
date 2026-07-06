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
