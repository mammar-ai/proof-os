"use client";

import { useState } from "react";
import { setArchetype } from "@/lib/actions/onboarding";

const CARDS = [
  { copy: "I start strong and fade by week 3.", suggestion: "Suggested: a daily anchor habit." },
  {
    copy: "I trust my gut, but I've never checked its batting average.",
    suggestion: "Suggested: track decisions sealed and their hit rate.",
  },
  {
    copy: "I build the perfect system, then don't run it.",
    suggestion: "Suggested: a checklist runs / runs-per-week metric.",
  },
  { copy: "I say yes to everything and lose the week.", suggestion: "Suggested: track deep-work hours." },
  {
    copy: "I'm confident in the room and wrong in the postmortem.",
    suggestion: "Suggested: track verdicts graded and calibration gap.",
  },
  {
    copy: "I'm busy every day and can't prove any of it mattered.",
    suggestion: "Suggested: one tracked metric, logged daily.",
  },
];

export function StepArchetype({ onDone }: { onDone: () => void }) {
  const [freeText, setFreeText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(value: string) {
    setSaving(true);
    setError(null);
    const result = await setArchetype(value);
    setSaving(false);
    if (!result.ok) {
      setError(result.error ?? "Could not save.");
      return;
    }
    onDone();
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">Which of these is you?</h1>
      <div className="flex flex-col gap-2">
        {CARDS.map((card) => (
          <button
            key={card.copy}
            disabled={saving}
            onClick={() => pick(card.copy)}
            className="glass flex flex-col gap-1 rounded-2xl px-4 py-3 text-left"
          >
            <span className="text-sm text-ink">{card.copy}</span>
            <span className="text-xs text-ink-muted">{card.suggestion}</span>
          </button>
        ))}
      </div>
      <div className="glass flex flex-col gap-2 rounded-2xl p-4">
        <label className="text-xs uppercase tracking-wide text-ink-muted">Or describe your own</label>
        <textarea
          value={freeText}
          onChange={(e) => setFreeText(e.target.value)}
          rows={2}
          className="bg-transparent text-sm text-ink outline-none"
        />
        <button
          disabled={saving || !freeText.trim()}
          onClick={() => pick(freeText)}
          className="gradient-accent rounded-xl py-2 text-sm font-medium text-bg"
        >
          Use this
        </button>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
