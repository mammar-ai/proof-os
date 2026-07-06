export const CALIBRATION_UNLOCK_THRESHOLD = 10;
const MAX_SPRINTS_COUNTED = 2;

export interface GradedCountsByTier {
  standard: number;
  seed: number;
  sprint: number;
}

/**
 * Calibration curve unlock counter (experience doc S5.5: "10 graded
 * decisions, max 2 sprints count"). Standard and seed grades always count;
 * sprint grades count too, but only the first 2 -- this is deliberately
 * separate from rating_state.graded_count, which counts every grade
 * unweighted to drive the K-factor switch.
 */
export function calibrationUnlockCount(counts: GradedCountsByTier): number {
  return counts.standard + counts.seed + Math.min(counts.sprint, MAX_SPRINTS_COUNTED);
}
