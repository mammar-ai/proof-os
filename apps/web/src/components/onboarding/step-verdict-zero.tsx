"use client";

import { useState } from "react";
import { createSeedDecision } from "@/lib/actions/onboarding";
import { submitGrade } from "@/lib/grading";

type Phase = "capture" | "outcome";

export function StepVerdictZero({ onDone }: { onDone: (seedDecisionId: string) => void }) {
  const [phase, setPhase] = useState<Phase>("capture");
  const [decisionSummary, setDecisionSummary] = useState("");
  const [chosenOption, setChosenOption] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [actualOutcome, setActualOutcome] = useState("");
  const [outcomeScore, setOutcomeScore] = useState<0 | 0.5 | 1 | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdDecisionId, setCreatedDecisionId] = useState<string | null>(null);

  // Confidence is captured and locked in the "capture" phase, BEFORE this
  // phase ever asks what happened -- the exact ordering the experience doc
  // requires ("Before we get to how it turned out -- at the moment you
  // decided, how sure were you?").
  //
  // createSeedDecision and submitGrade are two separate calls; if the first
  // succeeds but the second fails (network drop, apps/api down), retrying
  // must not create a second, disconnected seed decision. The created id is
  // cached in state once creation succeeds, so a retry only re-attempts
  // submitGrade against the already-created decision.
  async function handleGrade() {
    if (outcomeScore === null) {
      setError("Grade the outcome first.");
      return;
    }
    setSubmitting(true);
    setError(null);

    let decisionId = createdDecisionId;
    if (!decisionId) {
      const created = await createSeedDecision({ decisionSummary, chosenOption, expectedOutcome, confidencePct });
      if (!created.ok || !created.id) {
        setSubmitting(false);
        setError(created.error ?? "Could not save.");
        return;
      }
      decisionId = created.id;
      setCreatedDecisionId(created.id);
    }

    const graded = await submitGrade(decisionId, {
      actualOutcome,
      outcomeScore,
      wasGoodDecision: null,
      lesson: null,
    });
    setSubmitting(false);
    if ("error" in graded) {
      setError(graded.error);
      return;
    }
    onDone(decisionId);
  }

  if (phase === "capture") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">A decision from 6+ months ago</h1>
        <p className="text-sm text-ink-muted">One with a known outcome — you already know how it went.</p>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What did you decide?</label>
          <textarea
            value={decisionSummary}
            onChange={(e) => setDecisionSummary(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What you went with</label>
          <input
            value={chosenOption}
            onChange={(e) => setChosenOption(e.target.value)}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">
            What you expected to happen
          </label>
          <textarea
            value={expectedOutcome}
            onChange={(e) => setExpectedOutcome(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        <div className="glass flex flex-col gap-3 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">
            Before we get to how it turned out — at the moment you decided, how sure were you?
          </label>
          <input
            type="range"
            min={0}
            max={100}
            value={confidencePct}
            onChange={(e) => setConfidencePct(Number(e.target.value))}
          />
          <div className="tabular text-2xl font-semibold text-ink">{confidencePct}%</div>
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={() => setPhase("outcome")}
          disabled={!decisionSummary.trim() || !expectedOutcome.trim()}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          Now, what happened?
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">What actually happened?</h1>
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <textarea
          value={actualOutcome}
          onChange={(e) => setActualOutcome(e.target.value)}
          rows={3}
          className="bg-transparent text-sm text-ink outline-none"
        />
      </div>
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Outcome</label>
        <div className="flex gap-2">
          {[
            { label: "Missed", value: 0 as const },
            { label: "Partial", value: 0.5 as const },
            { label: "Hit", value: 1 as const },
          ].map((opt) => (
            <button
              key={opt.label}
              onClick={() => setOutcomeScore(opt.value)}
              className={`flex-1 rounded-xl py-2 text-sm ${
                outcomeScore === opt.value ? "gradient-accent text-bg" : "glass text-ink-muted"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-ink-muted">
        Seed decision — graded in hindsight, so it moves your rating at 25% weight.
      </p>
      {error && <p className="text-sm text-rating-down">{error}</p>}
      <button
        onClick={handleGrade}
        disabled={submitting}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        {submitting ? "Grading…" : "Grade it"}
      </button>
    </div>
  );
}
