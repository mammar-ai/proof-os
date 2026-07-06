"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { stakePreview } from "@proof-os/shared";
import { createAndSealDecision } from "@/lib/actions/decisions";
import { DECISION_DOMAINS } from "@/lib/decision-validation";
import type { RatingCurrent } from "@/lib/actions/decisions";

interface DecisionCaptureFormProps {
  rating: RatingCurrent | null;
}

function defaultReviewDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

const DOMAIN_LABELS: Record<(typeof DECISION_DOMAINS)[number], string> = {
  work: "Work",
  financial: "Financial",
  relationship: "Relationship",
  health: "Health",
  other: "Other",
};

export function DecisionCaptureForm({ rating }: DecisionCaptureFormProps) {
  const router = useRouter();
  const [decisionSummary, setDecisionSummary] = useState("");
  const [context, setContext] = useState("");
  const [chosenOption, setChosenOption] = useState("");
  const [chosenRationale, setChosenRationale] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [confidencePct, setConfidencePct] = useState(70);
  const [keyAssumptions, setKeyAssumptions] = useState("");
  const [tripwire, setTripwire] = useState("");
  const [reviewDueDate, setReviewDueDate] = useState(defaultReviewDate());
  const [domain, setDomain] = useState<(typeof DECISION_DOMAINS)[number] | "">("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => {
    if (!rating) return null;
    return stakePreview({
      rating: rating.rating,
      gradedCount: rating.gradedCount,
      confidence: confidencePct,
      kind: "standard",
    });
  }, [rating, confidencePct]);

  async function handleSeal() {
    if (!domain) {
      setError("Pick a domain for this decision.");
      return;
    }
    setSubmitting(true);
    const result = await createAndSealDecision({
      decisionSummary,
      context,
      options: chosenOption ? [{ label: chosenOption, description: chosenRationale }] : [],
      chosenOption,
      chosenRationale,
      expectedOutcome,
      confidencePct,
      keyAssumptions,
      tripwire,
      emotionalState: null,
      reviewDueDate,
      domain,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error ?? "Could not seal decision.");
      return;
    }
    router.push("/docket");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Decision</label>
        <textarea
          value={decisionSummary}
          onChange={(e) => setDecisionSummary(e.target.value)}
          placeholder="What are you deciding?"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Domain</label>
        <div className="flex flex-wrap gap-2">
          {DECISION_DOMAINS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDomain(d)}
              className={`rounded-xl px-3 py-1.5 text-xs ${
                domain === d ? "gradient-accent text-bg" : "glass text-ink-muted"
              }`}
            >
              {DOMAIN_LABELS[d]}
            </button>
          ))}
        </div>
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Chosen option</label>
        <input
          value={chosenOption}
          onChange={(e) => setChosenOption(e.target.value)}
          placeholder="What are you going with?"
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <textarea
          value={chosenRationale}
          onChange={(e) => setChosenRationale(e.target.value)}
          placeholder="Why (optional)"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Expected outcome</label>
        <textarea
          value={expectedOutcome}
          onChange={(e) => setExpectedOutcome(e.target.value)}
          placeholder="What do you expect to happen?"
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
          value={confidencePct}
          onChange={(e) => setConfidencePct(Number(e.target.value))}
        />
        <div className="tabular text-2xl font-semibold text-ink">{confidencePct}%</div>
        {preview && (
          <div className="text-xs text-ink-muted">
            At {confidencePct}%: right{" "}
            <span className="text-rating-up">+{Math.round(preview.ifHit)}</span> / wrong{" "}
            <span className="text-rating-down">{Math.round(preview.ifMiss)}</span>
          </div>
        )}
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Tripwire</label>
        <textarea
          value={tripwire}
          onChange={(e) => setTripwire(e.target.value)}
          placeholder="What observable result would prove this wrong?"
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Key assumptions (optional)</label>
        <textarea
          value={keyAssumptions}
          onChange={(e) => setKeyAssumptions(e.target.value)}
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Context (optional)</label>
        <textarea
          value={context}
          onChange={(e) => setContext(e.target.value)}
          rows={2}
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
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
        {submitting ? "Sealing…" : "Seal this decision"}
      </button>
    </div>
  );
}
