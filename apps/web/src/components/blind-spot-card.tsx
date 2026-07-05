"use client";

import { motion } from "motion/react";
import type { CalibrationBucket } from "@/lib/actions/decisions";

interface BlindSpotCardProps {
  confidencePct: number;
  bucket: CalibrationBucket | null;
  delta: number;
}

/**
 * The canonical copy in the experience doc ("You were 85% confident on
 * vendor decisions...") needs decision categorization/tagging that doesn't
 * exist in this schema yet (that's AI-categorization territory, M4+). This
 * uses the confidence-bucket pattern from decision_calibration instead --
 * still data-derived and pattern-level, just bucketed by confidence rather
 * than by topic. Falls back to a single-decision framing when the bucket
 * doesn't have enough decisions yet to honestly claim a pattern (n < 3).
 */
export function BlindSpotCard({ confidencePct, bucket, delta }: BlindSpotCardProps) {
  const hasPattern = bucket && bucket.n >= 3;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="glass rounded-2xl px-5 py-6"
    >
      <div className="text-xs uppercase tracking-wide text-ink-muted">Blind spot</div>
      <p className="mt-2 text-sm text-ink">
        {hasPattern ? (
          <>
            You were {bucket!.avgConfidence}% confident on decisions like this; graded hit rate{" "}
            {bucket!.hitRate}% across {bucket!.n}.
          </>
        ) : (
          <>You were {confidencePct}% confident on this one. It didn&apos;t land.</>
        )}
      </p>
      <p className="tabular mt-3 text-lg font-semibold text-rating-down">{Math.round(delta)}</p>
    </motion.div>
  );
}
