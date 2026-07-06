import { GhostState } from "@/components/ghost-state";

const DOMAIN_UNLOCK_THRESHOLD = 50;

interface DomainBreakdownProps {
  gradedCount: number;
  unlockedEverything: boolean;
}

/**
 * Per-domain calibration breakdown (experience doc S5.5: unlocks at 50
 * graded decisions). This ships permanently locked: decision_entries has no
 * domain/category column, so there is no real per-domain data to show even
 * past 50 grades or under the Unlocks override. Building a fake breakdown
 * would violate the product's evidence-over-affirmation thesis more than an
 * honest lock does -- the same honest-limitation pattern M3 used for the
 * Blind Spot card's topic categorization. The permanence itself must be
 * user-visible, not just documented in source, once the count/override
 * would otherwise suggest an unlock is imminent or already granted.
 */
export function DomainBreakdown({ gradedCount, unlockedEverything }: DomainBreakdownProps) {
  const pastThreshold = gradedCount >= DOMAIN_UNLOCK_THRESHOLD || unlockedEverything;

  if (pastThreshold) {
    return (
      <div className="glass flex flex-col gap-2 rounded-2xl p-5 text-center">
        <div className="text-xs uppercase tracking-wide text-ink-muted">Per-domain calibration</div>
        <p className="text-sm text-ink-muted">
          Not built yet -- it needs decision categorization, which the app doesn't track. A future update
          will add it.
        </p>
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
