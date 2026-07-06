import { GhostState } from "@/components/ghost-state";
import type { DomainCalibration } from "@/lib/actions/decisions";

const DOMAIN_UNLOCK_THRESHOLD = 50;
const DOMAIN_LABELS: Record<string, string> = {
  work: "Work decisions",
  financial: "Financial decisions",
  relationship: "Relationship decisions",
  health: "Health decisions",
  other: "Other decisions",
};

interface DomainBreakdownProps {
  gradedCount: number;
  unlockedEverything: boolean;
  breakdown: DomainCalibration[];
}

/**
 * Per-domain calibration breakdown (experience doc S5.5: unlocks at 50
 * graded decisions). Real data as of M5 continuation -- decision_entries.domain
 * and decision_calibration_by_domain (see proof-os-schema.sql) exist now.
 * Decisions with no domain (historical, or every onboarding-created decision,
 * which stays frictionless by design) simply don't appear in `breakdown` --
 * an honest "not enough categorized decisions yet" state covers that case
 * rather than a fake, padded-out table.
 */
export function DomainBreakdown({ gradedCount, unlockedEverything, breakdown }: DomainBreakdownProps) {
  const pastThreshold = gradedCount >= DOMAIN_UNLOCK_THRESHOLD || unlockedEverything;

  if (pastThreshold) {
    if (breakdown.length === 0) {
      return (
        <div className="glass flex flex-col gap-2 rounded-2xl p-5 text-center">
          <div className="text-xs uppercase tracking-wide text-ink-muted">Per-domain calibration</div>
          <p className="text-sm text-ink-muted">
            No graded decisions have a domain yet -- pick one next time you seal a decision at /decisions/new.
          </p>
        </div>
      );
    }

    return (
      <div className="glass flex flex-col gap-3 rounded-2xl p-5">
        <div className="text-xs uppercase tracking-wide text-ink-muted">Per-domain calibration</div>
        <div className="flex flex-col gap-2">
          {breakdown.map((d) => (
            <div key={d.domain} className="flex items-center justify-between text-sm">
              <span className="text-ink-muted">
                {DOMAIN_LABELS[d.domain] ?? d.domain} <span className="text-xs">({d.n})</span>
              </span>
              <span className="tabular text-ink">{d.hitRate.toFixed(0)}%</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <GhostState
      copy={`Per-domain calibration appears after 50 graded decisions — ${gradedCount}/50.`}
      ctaLabel="Seal a decision"
      ctaHref="/decisions/new"
      progress={{ current: gradedCount, target: DOMAIN_UNLOCK_THRESHOLD, label: `${gradedCount}/50 graded` }}
    >
      <div className="flex flex-col gap-1 text-xs text-ink-muted">
        <div className="flex justify-between">
          <span>Vendor decisions</span>
          <span className="tabular">62%</span>
        </div>
        <div className="flex justify-between">
          <span>Hiring decisions</span>
          <span className="tabular">78%</span>
        </div>
      </div>
    </GhostState>
  );
}
