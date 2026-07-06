"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { stakePreview } from "@proof-os/shared";
import {
  startDecisionCaptureInterview,
  sendDecisionCaptureTurn,
  completeDecisionCaptureInterview,
  type DecisionCaptureDraft,
} from "@/lib/actions/decision-capture-interview";
import { createAndSealDecision, type RatingCurrent } from "@/lib/actions/decisions";
import { DecisionCaptureForm } from "@/components/decision-capture-form";
import { DECISION_DOMAINS } from "@/lib/decision-validation";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const DOMAIN_LABELS: Record<(typeof DECISION_DOMAINS)[number], string> = {
  work: "Work",
  financial: "Financial",
  relationship: "Relationship",
  health: "Health",
  other: "Other",
};

/**
 * Confirm-and-seal step. Deliberately reuses decision-capture-form.tsx's exact
 * field/state pattern, changing only the initial values to come from the AI
 * draft. The AI's confidence_pct is a DRAFT DEFAULT for the slider, never
 * auto-sealed -- the immutable-once-sealed values (confidence %, expected
 * outcome) are set here by the user's final confirmation, then handed to the
 * existing, unmodified createAndSealDecision (the same seal path the manual
 * form uses). This component never inserts a decision itself.
 */
function DecisionDraftConfirm({ draft, rating }: { draft: DecisionCaptureDraft; rating: RatingCurrent | null }) {
  const router = useRouter();
  const [decisionSummary, setDecisionSummary] = useState(draft.decision_summary);
  const [context, setContext] = useState(draft.context ?? "");
  const [chosenOption, setChosenOption] = useState(draft.chosen_option);
  const [chosenRationale, setChosenRationale] = useState(draft.chosen_rationale ?? "");
  const [expectedOutcome, setExpectedOutcome] = useState(draft.expected_outcome);
  const [confidencePct, setConfidencePct] = useState(draft.confidence_pct);
  const [keyAssumptions, setKeyAssumptions] = useState(draft.key_assumptions ?? "");
  const [tripwire, setTripwire] = useState(draft.tripwire ?? "");
  const [reviewDueDate, setReviewDueDate] = useState(draft.review_due_date);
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
      <div className="text-sm text-ink-muted">
        Here is the draft from your conversation. Nothing is sealed until you confirm it below.
      </div>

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

export function DecisionCaptureInterview({
  rating,
  hasProviderConfig,
}: {
  rating: RatingCurrent | null;
  hasProviderConfig: boolean;
}) {
  // With no provider connected, only the existing manual path is available.
  const [mode, setMode] = useState<"choose" | "ai" | "manual">(hasProviderConfig ? "choose" : "manual");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState<DecisionCaptureDraft | null>(null);
  const [status, setStatus] = useState<"idle" | "starting" | "sending">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStatus("starting");
    const result = await startDecisionCaptureInterview();
    setStatus("idle");
    if (!result.sessionId) {
      setError(result.error ?? "Could not start.");
      return;
    }
    setSessionId(result.sessionId);
    setMessages([
      { role: "assistant", content: "Let us think this decision through. What are you trying to decide?" },
    ]);
  }

  async function handleSend() {
    if (!sessionId || !input.trim()) return;
    const userMessage = input;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setStatus("sending");
    const result = await sendDecisionCaptureTurn(sessionId, userMessage);
    setStatus("idle");
    if (result.error) {
      setError(result.error);
      return;
    }
    setMessages((prev) => [...prev, { role: "assistant", content: result.reply ?? "" }]);
    if (result.done) {
      const outcome = await completeDecisionCaptureInterview(sessionId);
      if (outcome.ok && outcome.draft) {
        setDraft(outcome.draft);
      } else {
        setError(outcome.error ?? "Could not complete the interview.");
      }
    }
  }

  if (mode === "manual") {
    return <DecisionCaptureForm rating={rating} />;
  }

  if (mode === "choose") {
    return (
      <div className="flex flex-col gap-3">
        <button
          onClick={() => setMode("ai")}
          className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
        >
          Talk it through with AI
        </button>
        <button
          onClick={() => setMode("manual")}
          className="glass rounded-xl py-3 text-sm font-medium text-ink"
        >
          Fill it in manually
        </button>
      </div>
    );
  }

  // mode === "ai"
  if (draft) {
    return <DecisionDraftConfirm draft={draft} rating={rating} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {sessionId === null ? (
        <div className="flex flex-col gap-3">
          <button
            onClick={handleStart}
            disabled={status === "starting"}
            className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
          >
            {status === "starting" ? "Starting…" : "Start the interview"}
          </button>
          <button onClick={() => setMode("manual")} className="text-xs text-ink-muted underline">
            Prefer to fill it in manually?
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {messages.map((m, i) => (
              <div key={i} className={`glass rounded-2xl p-3 text-sm ${m.role === "user" ? "text-ink" : "text-ink-muted"}`}>
                {m.content}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              className="glass flex-1 rounded-xl px-4 py-2 text-sm text-ink outline-none"
            />
            <button onClick={handleSend} disabled={status === "sending"} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
              Send
            </button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
