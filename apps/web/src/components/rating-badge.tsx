"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";

interface RatingBadgeProps {
  value: number;
  tier: string;
  delta?: number;
  provisional?: boolean;
}

/** Eases a number from 0 to `target` over `duration`ms, updating on every frame. */
function useCountUp(target: number, duration = 900): number {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      setDisplay(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);

  return display;
}

export function RatingBadge({ value, tier, delta, provisional }: RatingBadgeProps) {
  const displayed = useCountUp(value);
  const positive = (delta ?? 0) >= 0;

  return (
    <div className="glass flex items-center justify-between rounded-2xl px-5 py-4">
      <div>
        <div className="text-xs uppercase tracking-wide text-ink-muted">
          Judgment Rating
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="tabular text-3xl font-semibold text-ink">
            {provisional && "~"}
            {displayed}
          </span>
          <span className="text-sm text-ink-muted">{tier}</span>
        </div>
      </div>
      {delta !== undefined && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.4 }}
          className={`tabular rounded-full px-3 py-1 text-sm font-medium ${
            positive
              ? "bg-rating-up/10 text-rating-up"
              : "bg-rating-down/10 text-rating-down"
          }`}
        >
          {positive ? "+" : ""}
          {delta}
        </motion.div>
      )}
    </div>
  );
}
