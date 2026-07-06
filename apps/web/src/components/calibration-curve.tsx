import type { CalibrationBucket } from "@/lib/actions/decisions";
import { GhostState } from "@/components/ghost-state";
import { CALIBRATION_UNLOCK_THRESHOLD } from "@/lib/calibration-unlock";

interface CalibrationCurveProps {
  buckets: CalibrationBucket[];
  gradedCount: number;
  unlockedEverything: boolean;
}

const EXAMPLE_BUCKETS = [
  { bucket: 50, hitRate: 48 },
  { bucket: 60, hitRate: 55 },
  { bucket: 70, hitRate: 68 },
  { bucket: 80, hitRate: 71 },
  { bucket: 90, hitRate: 77 },
];

export function CalibrationCurve({ buckets, gradedCount, unlockedEverything }: CalibrationCurveProps) {
  if (gradedCount < CALIBRATION_UNLOCK_THRESHOLD && !unlockedEverything) {
    return (
      <GhostState
        copy={`Your calibration curve appears after 10 graded decisions — ${gradedCount}/10.`}
        ctaLabel="Grade what's due"
        ctaHref="/docket"
        progress={{ current: gradedCount, target: CALIBRATION_UNLOCK_THRESHOLD, label: `${gradedCount}/10 graded` }}
      >
        <div className="flex items-end gap-2" style={{ height: 100 }}>
          {EXAMPLE_BUCKETS.map((b) => (
            <div key={b.bucket} className="flex flex-1 flex-col items-center gap-1">
              <div className="gradient-accent w-full rounded-t" style={{ height: `${b.hitRate}%` }} />
              <span className="tabular text-[10px] text-ink-muted">{b.bucket}%</span>
            </div>
          ))}
        </div>
      </GhostState>
    );
  }

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-xs uppercase tracking-wide text-ink-muted">Calibration curve</div>
      <div className="flex items-end gap-2" style={{ height: 120 }}>
        {buckets.map((b) => (
          <div key={b.bucket} className="flex flex-1 flex-col items-center gap-1">
            <div
              className="gradient-accent w-full rounded-t"
              style={{ height: `${Math.max(4, b.hitRate)}%` }}
              title={`${b.hitRate}% hit rate across ${b.n}`}
            />
            <span className="tabular text-[10px] text-ink-muted">{b.bucket}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}
