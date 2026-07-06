/** Population standard deviation (matches the experience doc's "sigma over the user's trailing 90 days"). */
export function stdev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

const NEW_MAX_MIN_ENTRIES = 10;
const NEW_MAX_SIGMA_MULTIPLIER = 0.5;

/**
 * Receipts rule: "new 90-day maximum" (experience doc S5.4). `values` is the
 * trailing-90-day series in chronological order; the last element is the
 * candidate new entry. Requires >= 10 entries total and the new value must
 * exceed the PRIOR max (excluding itself) by >= 0.5 sigma of the prior series.
 */
export function detectsNewMax(values: number[]): boolean {
  if (values.length < NEW_MAX_MIN_ENTRIES) return false;
  const prior = values.slice(0, -1);
  const latest = values[values.length - 1];
  const priorMax = Math.max(...prior);
  const sigma = stdev(prior);
  return latest > priorMax + NEW_MAX_SIGMA_MULTIPLIER * sigma;
}

export interface RunResult {
  current: number;
  best: number;
}

/**
 * Longest consecutive-day run of completed dates, and whether that run is
 * still "current" (its last date is asOf or the day before -- a gap of more
 * than 1 day breaks the streak). Dates must be sorted ascending, YYYY-MM-DD.
 */
export function longestRun(sortedDates: string[], asOf: string): RunResult {
  if (sortedDates.length === 0) return { current: 0, best: 0 };

  let best = 1;
  let run = 1;
  for (let i = 1; i < sortedDates.length; i++) {
    const gapDays =
      (new Date(sortedDates[i]).getTime() - new Date(sortedDates[i - 1]).getTime()) / 86_400_000;
    run = gapDays === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }

  const lastDate = sortedDates[sortedDates.length - 1];
  const gapToAsOf = (new Date(asOf).getTime() - new Date(lastDate).getTime()) / 86_400_000;
  const current = gapToAsOf <= 1 ? run : 0;

  return { current, best };
}
