"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { createLiveWireDecision, createMicroDecision } from "@/lib/actions/onboarding";

type Phase = "seal" | "sealed" | "micro" | "micro-done";

export function StepLiveWire({ onDone }: { onDone: (liveWireDecisionId: string, microDecisionId: string) => void }) {
  const [phase, setPhase] = useState<Phase>("seal");
  const [decisionSummary, setDecisionSummary] = useState("");
  const [chosenOption, setChosenOption] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [reviewDueDate, setReviewDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [liveWireId, setLiveWireId] = useState<string | null>(null);
  const [opensOn, setOpensOn] = useState<string | null>(null);
  const [microSummary, setMicroSummary] = useState("");
  const [microConfidence, setMicroConfidence] = useState(70);
  const [microId, setMicroId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSeal() {
    if (!decisionSummary.trim() || !expectedOutcome.trim()) {
      setError("Fill in the decision and what you expect to happen.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await createLiveWireDecision({
      decisionSummary,
      chosenOption,
      expectedOutcome,
      confidencePct,
      reviewDueDate,
    });
    setSubmitting(false);
    if (!result.ok || !result.id) {
      setError(result.error ?? "Could not seal.");
      return;
    }
    setLiveWireId(result.id);
    setOpensOn(reviewDueDate);
    setPhase("sealed");
  }

  async function handleMicro() {
    if (!microSummary.trim()) {
      setError("Name a small, checkable call.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await createMicroDecision({
      decisionSummary: microSummary,
      chosenOption: "",
      expectedOutcome: microSummary,
      confidencePct: microConfidence,
    });
    setSubmitting(false);
    if (!result.ok || !result.id) {
      setError(result.error ?? "Could not seal.");
      return;
    }
    setMicroId(result.id);
    setPhase("micro-done");
  }

  if (phase === "seal") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">Seal one real open decision</h1>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Decision</label>
          <textarea
            value={decisionSummary}
            onChange={(e) => setDecisionSummary(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What you're going with</label>
          <input
            value={chosenOption}
            onChange={(e) => setChosenOption(e.target.value)}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Expected outcome</label>
          <textarea
            value={expectedOutcome}
            onChange={(e) => setExpectedOutcome(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-3 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Confidence</label>
          <input
            type="range"
            min={0}
            max={100}
            value={confidencePct}
            onChange={(e) => setConfidencePct(Number(e.target.value))}
          />
          <div className="tabular text-2xl font-semibold text-ink">{confidencePct}%</div>
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Review date</label>
          <input
            type="date"
            value={reviewDueDate}
            onChange={(e) => setReviewDueDate(e.target.value)}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={handleSeal}
          disabled={submitting}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          {submitting ? "Sealing…" : "Seal it"}
        </button>
      </div>
    );
  }

  if (phase === "sealed") {
    return (
      <div className="flex flex-col items-center gap-4">
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
          className="glass flex h-24 w-24 items-center justify-center rounded-full"
        >
          <div className="gradient-accent h-16 w-16 rounded-full" />
        </motion.div>
        <p className="text-sm text-ink-muted">Opens {opensOn}. We'll come get you.</p>
        <button
          onClick={() => setPhase("micro")}
          className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg"
        >
          One more — a two-day call
        </button>
      </div>
    );
  }

  if (phase === "micro") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">A small, checkable call</h1>
        <p className="text-sm text-ink-muted">Something you'll know the answer to within two days.</p>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <textarea
            value={microSummary}
            onChange={(e) => setMicroSummary(e.target.value)}
            placeholder="Will the client sign by Friday?"
            rows={2}
            className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        </div>
        <div className="glass flex flex-col gap-3 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Confidence</label>
          <input
            type="range"
            min={0}
            max={100}
            value={microConfidence}
            onChange={(e) => setMicroConfidence(Number(e.target.value))}
          />
          <div className="tabular text-2xl font-semibold text-ink">{microConfidence}%</div>
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={handleMicro}
          disabled={submitting}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          {submitting ? "Sealing…" : "Seal the two-day call"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Two decisions sealed. Your first verdict lands in two days.
      </p>
      <button
        onClick={() => onDone(liveWireId!, microId!)}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        Continue
      </button>
    </div>
  );
}
