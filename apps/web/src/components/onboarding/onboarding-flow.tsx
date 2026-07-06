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
