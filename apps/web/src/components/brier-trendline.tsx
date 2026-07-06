import { GhostState } from "@/components/ghost-state";
import type { RatingHistoryPoint } from "@/lib/actions/decisions";

const TRENDLINE_UNLOCK_THRESHOLD = 25;
const EXAMPLE_TRENDLINE = [0.42, 0.38, 0.3, 0.33, 0.22, 0.18, 0.15];

interface BrierTrendlineProps {
  history: RatingHistoryPoint[];
  unlockedEverything: boolean;
}

export function BrierTrendline({ history, unlockedEverything }: BrierTrendlineProps) {
  const unlocked = history.length >= TRENDLINE_UNLOCK_THRESHOLD || unlockedEverything;

  if (!unlocked) {
    return (
      <GhostState
        copy={`Your Brier trendline appears after 25 graded decisions — ${history.length}/25.`}
        ctaLabel="Grade what's due"
        ctaHref="/docket"
        progress={{ current: history.length, target: TRENDLINE_UNLOCK_THRESHOLD, label: `${history.length}/25 graded` }}
      >
        <svg viewBox="0 0 100 30" className="h-8 w-full">
          <polyline
            points={EXAMPLE_TRENDLINE.map((v, i) => `${(i / (EXAMPLE_TRENDLINE.length - 1)) * 100},${v * 30}`).join(
              " ",
            )}
            fill="none"
            stroke="var(--accent-teal)"
            strokeWidth="2"
          />
        </svg>
      </GhostState>
    );
  }

  const points = history.map((h, i) => `${(i / Math.max(1, history.length - 1)) * 100},${h.brier * 30}`);

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-xs uppercase tracking-wide text-ink-muted">Brier trendline</div>
      {history.length < 2 ? (
        <p className="text-xs text-ink-muted">
          Not enough grades yet for a trendline — {history.length}/2 minimum.
        </p>
      ) : (
        <svg viewBox="0 0 100 30" className="h-16 w-full">
          <polyline points={points.join(" ")} fill="none" stroke="var(--accent-teal)" strokeWidth="1.5" />
        </svg>
      )}
      <p className="text-xs text-ink-muted">
        Lower is better calibrated. {history.length} grade{history.length === 1 ? "" : "s"}.
      </p>
    </div>
  );
}
