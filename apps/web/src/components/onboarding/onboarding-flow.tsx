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
  const [seedDecisionId, setSeedDecisionId] = useState<string | undefined>(undefined);
  const [liveWireDecisionId, setLiveWireDecisionId] = useState<string | undefined>(undefined);
  const [microDecisionId, setMicroDecisionId] = useState<string | undefined>(undefined);
  const [checklistId, setChecklistId] = useState<string | undefined>(undefined);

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
      {step === "verdict-zero" && (
        <StepVerdictZero
          onDone={(id) => {
            setSeedDecisionId(id);
            setStep("constitution");
          }}
        />
      )}
      {step === "constitution" && <StepConstitution onDone={() => setStep("live-wire")} />}
      {step === "live-wire" && (
        <StepLiveWire
          onDone={(liveWireId, microId) => {
            setLiveWireDecisionId(liveWireId);
            setMicroDecisionId(microId);
            setStep("checklist");
          }}
        />
      )}
      {step === "checklist" && (
        <StepChecklist
          hasProviderConfig={hasProviderConfig}
          onDone={(id) => {
            setChecklistId(id);
            setStep("receipt");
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
