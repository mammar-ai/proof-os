import type { CalibrationBucket } from "@/lib/actions/decisions";

interface CalibrationCurveProps {
  buckets: CalibrationBucket[];
  gradedCount: number;
}

export function CalibrationCurve({ buckets, gradedCount }: CalibrationCurveProps) {
  if (gradedCount < 10) {
    return (
      <div className="glass flex flex-col items-center gap-2 rounded-2xl px-5 py-8 text-center">
        <p className="text-sm text-ink-muted">
          Your calibration curve appears after 10 graded decisions — {gradedCount}/10.
        </p>
        <div className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-ink-muted/20">
          <div
            className="gradient-accent h-full rounded-full"
            style={{ width: `${Math.min(100, (gradedCount / 10) * 100)}%` }}
          />
        </div>
      </div>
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
