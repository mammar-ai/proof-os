import { GhostState } from "@/components/ghost-state";

const DOMAIN_UNLOCK_THRESHOLD = 50;

/**
 * Per-domain calibration breakdown (experience doc S5.5: unlocks at 50
 * graded decisions). This ships permanently locked: decision_entries has no
 * domain/category column, so there is no real per-domain data to show even
 * past 50 grades. Building a fake breakdown would violate the product's
 * evidence-over-affirmation thesis more than an honest lock does. The
 * progress meter is real; the "unlock" is a future schema addition
 * (decision categorization), out of scope for this milestone -- the same
 * honest-limitation pattern M3 used for the Blind Spot card's topic
 * categorization.
 */
export function DomainBreakdown({ gradedCount }: { gradedCount: number }) {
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
