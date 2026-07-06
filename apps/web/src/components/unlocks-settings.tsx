"use client";

import { useState } from "react";
import { unlockEverything } from "@/lib/actions/unlocks";

const LOCKS = [
  { surface: "Calibration curve", reason: "Ten points make a curve. Fewer make noise." },
  { surface: "Brier trendline", reason: "A trend needs 25 points before it stops lying." },
  { surface: "Per-domain breakdown", reason: "Buckets under 5 grades produce fake patterns." },
];

export function UnlocksSettings({ initiallyUnlocked }: { initiallyUnlocked: boolean }) {
  const [unlocked, setUnlocked] = useState(initiallyUnlocked);
  const [status, setStatus] = useState<"idle" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleUnlock() {
    setStatus("saving");
    setError(null);
    const result = await unlockEverything();
    setStatus("idle");
    if (result.ok) {
      setUnlocked(true);
    } else {
      setError(result.error ?? "Could not unlock. Try again.");
    }
  }

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-sm text-ink-muted">Unlocks</div>
      <div className="flex flex-col gap-2">
        {LOCKS.map((l) => (
          <div key={l.surface} className="text-xs text-ink-muted">
            <span className="text-ink">{l.surface}</span> — {l.reason}
          </div>
        ))}
      </div>
      {unlocked ? (
        <p className="text-xs text-rating-up">Unlocked. Sparse data renders sparse — that's the honest version.</p>
      ) : (
        <>
          {error && <p className="text-sm text-rating-down">{error}</p>}
          <button
            onClick={handleUnlock}
            disabled={status === "saving"}
            className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
          >
            {status === "saving" ? "Unlocking…" : "Unlock everything"}
          </button>
        </>
      )}
    </div>
  );
}
