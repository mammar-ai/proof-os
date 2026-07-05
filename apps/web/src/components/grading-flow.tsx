"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import type { DecisionForGrading, CalibrationBucket } from "@/lib/actions/decisions";
import { submitGrade, submitGradeRevision } from "@/lib/grading";
import { BlindSpotCard } from "@/components/blind-spot-card";

type Step = "entry" | "blind" | "revealed";

interface GradingFlowProps {
  decision: DecisionForGrading;
  calibration: CalibrationBucket[];
}

export function GradingFlow({ decision, calibration }: GradingFlowProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("entry");
  const [actualOutcome, setActualOutcome] = useState("");
  const [outcomeScore, setOutcomeScore] = useState<0 | 0.5 | 1 | null>(null);
  const [wasGoodDecision, setWasGoodDecision] = useState<boolean | null>(null);
  const [lesson, setLesson] = useState("");
  const [result, setResult] = useState<{ delta: number; ratingAfter: number; isProvisional: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [canRevise, setCanRevise] = useState(true);

  const bucket =
    calibration.find((b) => decision.confidencePct >= b.bucket && decision.confidencePct < b.bucket + 10) ?? null;

  async function handleSubmit() {
    if (outcomeScore === null) {
      setError("Grade the outcome first.");
      return;
    }
    setError(null);
    setSubmitting(true);
    const res = await submitGrade(decision.id, {
      actualOutcome,
      outcomeScore,
      wasGoodDecision,
      lesson: lesson || null,
    });
    setSubmitting(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setResult({ delta: res.delta, ratingAfter: res.ratingAfter, isProvisional: res.isProvisional });
    setStep("revealed");
  }

  async function handleRevise() {
    if (outcomeScore === null) return;
    setError(null);
    setSubmitting(true);
    const res = await submitGradeRevision(decision.id, {
      actualOutcome,
      outcomeScore,
      wasGoodDecision,
      lesson: lesson || null,
    });
    setSubmitting(false);
    if ("error" in res) {
      setError(res.error);
      return;
    }
    setResult({ delta: res.delta, ratingAfter: res.ratingAfter, isProvisional: res.isProvisional });
    setCanRevise(false);
    setStep("revealed");
  }

  if (step === "entry") {
    return (
      <div className="flex flex-col gap-4">
        <div className="glass rounded-2xl px-5 py-6">
          <div className="text-xs text-ink-muted">Sealed {decision.decisionDate}</div>
          <h1 className="mt-1 text-lg font-semibold text-ink">{decision.decisionSummary}</h1>
          <div className="mt-3 tabular text-3xl blur-[12px] select-none">85%</div>
        </div>
        <button
          onClick={() => setStep("blind")}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          Record what happened
        </button>
      </div>
    );
  }

  if (step === "blind") {
    return (
      <div className="flex flex-col gap-4">
        <div className="glass rounded-2xl px-5 py-4 text-sm text-ink-muted">
          {decision.decisionSummary}
          {decision.context && <p className="mt-1">{decision.context}</p>}
          <p className="mt-1">Chose: {decision.chosenOption}</p>
        </div>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">What actually happened?</label>
          <textarea
            value={actualOutcome}
            onChange={(e) => setActualOutcome(e.target.value)}
            rows={3}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Outcome, from memory</label>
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

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">
            Was this a good decision, independent of luck?
          </label>
          <p className="text-xs text-ink-muted">This never moves your rating.</p>
          <div className="flex gap-2">
            <button
              onClick={() => setWasGoodDecision(true)}
              className={`flex-1 rounded-xl py-2 text-sm ${wasGoodDecision === true ? "gradient-accent text-bg" : "glass text-ink-muted"}`}
            >
              Yes
            </button>
            <button
              onClick={() => setWasGoodDecision(false)}
              className={`flex-1 rounded-xl py-2 text-sm ${wasGoodDecision === false ? "gradient-accent text-bg" : "glass text-ink-muted"}`}
            >
              No
            </button>
          </div>
        </div>

        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <label className="text-xs uppercase tracking-wide text-ink-muted">Lesson (optional)</label>
          <textarea
            value={lesson}
            onChange={(e) => setLesson(e.target.value)}
            rows={2}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>

        {error && <p className="text-sm text-rating-down">{error}</p>}

        <button
          onClick={result ? handleRevise : handleSubmit}
          disabled={submitting}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          {submitting ? "Sealing the verdict…" : result ? "Reveal revised verdict" : "Reveal"}
        </button>
      </div>
    );
  }

  // step === "revealed"
  const isDrop = (result?.delta ?? 0) < 0;

  return (
    <div className="flex flex-col gap-4">
      {isDrop && <BlindSpotCard confidencePct={decision.confidencePct} bucket={bucket} delta={result!.delta} />}

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3, duration: 0.6 }}
        className="glass rounded-2xl px-5 py-6"
      >
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs uppercase tracking-wide text-ink-muted">You expected</div>
            <p className="mt-1 text-ink">{decision.expectedOutcome}</p>
            <p className="tabular mt-2 text-2xl font-semibold text-ink">{decision.confidencePct}%</p>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wide text-ink-muted">What happened</div>
            <p className="mt-1 text-ink">{actualOutcome}</p>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.6, duration: 0.9 }}
        className="glass flex items-center justify-between rounded-2xl px-5 py-4"
      >
        <span className="text-sm text-ink-muted">Judgment Rating</span>
        <span className={`tabular text-2xl font-semibold ${isDrop ? "text-rating-down" : "text-rating-up"}`}>
          {result!.delta >= 0 ? "+" : ""}
          {Math.round(result!.delta)} → {result!.isProvisional && "~"}
          {Math.round(result!.ratingAfter)}
        </span>
      </motion.div>

      {canRevise && (
        <button onClick={() => setStep("blind")} className="text-xs text-ink-muted underline">
          Revise my grade (allowed once)
        </button>
      )}

      <button
        onClick={() => router.push("/docket")}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
      >
        Close
      </button>
    </div>
  );
}
