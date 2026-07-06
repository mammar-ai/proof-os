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

/** The One Live Wire micro-decision's fixed 48-hour review window. */
export function microDecisionDueDate(fromDateKey: string): string {
  const [y, m, d] = fromDateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 2);
  return dt.toISOString().slice(0, 10);
}
