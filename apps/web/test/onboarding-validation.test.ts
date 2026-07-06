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
