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

const TREND_MIN_ENTRIES = 10;
const TREND_SIGMA_MULTIPLIER = 0.75;
export const TREND_SUSTAIN_DAYS = 3;

function daysBetween(a: string, b: string): number {
  return (new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;
}

function windowMean(entries: { date: string; value: number }[], asOf: string, windowDays: number): number | null {
  const inWindow = entries.filter((e) => {
    const age = daysBetween(asOf, e.date);
    return age >= 0 && age < windowDays;
  });
  if (inWindow.length === 0) return null;
  return inWindow.reduce((sum, e) => sum + e.value, 0) / inWindow.length;
}

function crossesOnDay(entries: { date: string; value: number }[], asOf: string): boolean {
  const window90 = entries.filter((e) => {
    const age = daysBetween(asOf, e.date);
    return age >= 0 && age < 90;
  });
  if (window90.length < TREND_MIN_ENTRIES) return false;

  const mean7 = windowMean(entries, asOf, 7);
  if (mean7 === null) return false;

  const values90 = window90.map((e) => e.value);
  const mean90 = values90.reduce((a, b) => a + b, 0) / values90.length;
  const sigma90 = stdev(values90);

  return mean7 > mean90 + TREND_SIGMA_MULTIPLIER * sigma90;
}

/**
 * Receipts rule: "trend crossing" (experience doc S5.4): trailing 7-day mean
 * crosses above the trailing 90-day mean by >= 0.75 sigma, "sustained 3
 * days".
 *
 * JUDGMENT CALL (the spec is ambiguous here, resolved explicitly): "sustained
 * 3 days" means the crossing condition holds independently on each of the
 * last 3 CALENDAR days ending on `asOf` (asOf, asOf-1, asOf-2), each with its
 * own trailing-7-day and trailing-90-day windows computed as of that day --
 * not "3 consecutive logged entries" (which could span far more or fewer
 * than 3 calendar days for sparse data) and not a single day's crossing
 * treated as automatically sustained. Both windows overlap (the 7-day window
 * is a subset of the 90-day one) -- standard moving-average-crossover
 * semantics, matching the spec's literal wording.
 *
 * `entries` are {date: "YYYY-MM-DD", value}, any order (windowed internally
 * by date, not position). Requires >= 10 entries within the trailing 90 days
 * as of each checked day (matching detectsNewMax's floor).
 */
export function detectsTrendCrossing(entries: { date: string; value: number }[], asOf: string): boolean {
  for (let i = 0; i < TREND_SUSTAIN_DAYS; i++) {
    const day = new Date(asOf);
    day.setUTCDate(day.getUTCDate() - i);
    const dayKey = day.toISOString().slice(0, 10);
    if (!crossesOnDay(entries, dayKey)) return false;
  }
  return true;
}
