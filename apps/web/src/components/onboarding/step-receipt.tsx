"use client";

import { useEffect, useState } from "react";
import { getOnboardingReceipt, completeOnboarding, type OnboardingReceipt } from "@/lib/actions/onboarding";
import { useRouter } from "next/navigation";

interface StepReceiptProps {
  seedDecisionId?: string;
  liveWireDecisionId?: string;
  microDecisionId?: string;
  checklistId?: string;
}

export function StepReceipt({ seedDecisionId, liveWireDecisionId, microDecisionId, checklistId }: StepReceiptProps) {
  const router = useRouter();
  const [receipt, setReceipt] = useState<OnboardingReceipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getOnboardingReceipt({ seedDecisionId, liveWireDecisionId, microDecisionId, checklistId }).then(setReceipt);
  }, [seedDecisionId, liveWireDecisionId, microDecisionId, checklistId]);

  async function handleEnter() {
    setSubmitting(true);
    setError(null);
    const result = await completeOnboarding();
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Could not finish onboarding.");
      return;
    }
    router.push("/");
  }

  if (!receipt) return null;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">What you just built</h1>
      <div className="glass flex flex-col gap-3 rounded-2xl p-5 text-sm text-ink">
        <div>
          Judgment Rating: {receipt.isProvisional && "~"}
          {receipt.ratingRounded}, seed-tagged
          {receipt.seedDecisionSummary && (
            <span className="text-ink-muted"> · from "{receipt.seedDecisionSummary}"</span>
          )}
        </div>
        <div>
          2 decisions sealed
          {receipt.liveWireOpensOn && receipt.microDecisionOpensOn && (
            <span className="text-ink-muted">
              {" "}
              (opens {receipt.microDecisionOpensOn}, {receipt.liveWireOpensOn})
            </span>
          )}
        </div>
        <div>
          1 checklist
          {receipt.checklistName && (
            <span className="text-ink-muted">
              {" "}
              — {receipt.checklistName}, {receipt.checklistItemCount} items
              {receipt.checklistKillerItemContent && `, 1 killer item`}
            </span>
          )}
        </div>
        <div>Day 1 ring: {receipt.ringClosedToday ? "closed" : "open"}.</div>
      </div>
      <p className="text-sm text-ink-muted">Nothing here was given. Everything is checkable.</p>
      {error && <p className="text-sm text-rating-down">{error}</p>}
      <button
        onClick={handleEnter}
        disabled={submitting}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        {submitting ? "Entering…" : "Enter Proof OS"}
      </button>
    </div>
  );
}
