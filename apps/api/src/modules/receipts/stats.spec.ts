import { stdev, detectsNewMax, longestRun, detectsTrendCrossing } from './stats';

describe('stdev', () => {
  it('computes population standard deviation', () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2, 5);
  });

  it('is 0 for a single value', () => {
    expect(stdev([5])).toBe(0);
  });
});

describe('detectsNewMax', () => {
  it('fires when the latest value beats the prior max by >= 0.5 sigma, with >= 10 entries', () => {
    const priorValues = [10, 11, 9, 10, 12, 9, 10, 11, 10]; // 9 entries, max 12, sigma ~0.94
    const latest = 13; // 12 + 0.5*0.94 ~= 12.47 -- 13 clears it
    expect(detectsNewMax([...priorValues, latest])).toBe(true);
  });

  it('does not fire with fewer than 10 entries', () => {
    const values = [10, 11, 9, 10, 12, 9, 10, 11, 13]; // 9 entries total
    expect(detectsNewMax(values)).toBe(false);
  });

  it('does not fire when the latest value does not clear the 0.5 sigma bar', () => {
    const values = [10, 11, 9, 10, 12, 9, 10, 11, 10, 12.1]; // barely ties the prior max
    expect(detectsNewMax(values)).toBe(false);
  });
});

describe('longestRun', () => {
  it('finds the longest consecutive run of completed dates', () => {
    const dates = [
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-05',
      '2026-01-06',
      '2026-01-07',
      '2026-01-08',
    ];
    const result = longestRun(dates, '2026-01-08');
    expect(result.best).toBe(4); // Jan 5-8
    expect(result.current).toBe(4); // the run ending "today"
  });

  it('reports current as 0 when the most recent log is not today or yesterday', () => {
    const dates = ['2026-01-01', '2026-01-02', '2026-01-03'];
    const result = longestRun(dates, '2026-01-10');
    expect(result.current).toBe(0);
    expect(result.best).toBe(3);
  });
});

function makeEntries(count: number, value: number, startDaysAgo: number, asOfIso = '2026-04-01T00:00:00Z') {
  const out: { date: string; value: number }[] = [];
  for (let i = 0; i < count; i++) {
    const daysAgo = startDaysAgo - i;
    const d = new Date(asOfIso);
    d.setUTCDate(d.getUTCDate() - daysAgo);
    out.push({ date: d.toISOString().slice(0, 10), value });
  }
  return out;
}

describe('detectsTrendCrossing', () => {
  const asOf = '2026-04-01';

  it('fires when the trailing 7-day mean sustains a >= 0.75 sigma crossing above the trailing 90-day mean for 3 days', () => {
    const baseline = makeEntries(80, 10, 89); // days -89..-10, value 10
    const elevated = makeEntries(10, 20, 9); // days -9..0, value 20 -- a large, unambiguous jump
    expect(detectsTrendCrossing([...baseline, ...elevated], asOf)).toBe(true);
  });

  it('does not fire when the elevation only lasts 1 day (not sustained 3)', () => {
    const baseline = makeEntries(89, 10, 89); // days -89..-1
    const elevated = makeEntries(1, 20, 0); // just today
    expect(detectsTrendCrossing([...baseline, ...elevated], asOf)).toBe(false);
  });

  it('does not fire on a flat series with no real elevation', () => {
    const flat = makeEntries(90, 10, 89);
    expect(detectsTrendCrossing(flat, asOf)).toBe(false);
  });

  it('does not fire with fewer than 10 entries in the trailing 90-day window', () => {
    const sparse = makeEntries(5, 20, 4);
    expect(detectsTrendCrossing(sparse, asOf)).toBe(false);
  });
});

import { monthlyCompletionRate, detectsChecklistPersonalRecord } from './stats';

describe('monthlyCompletionRate', () => {
  it('computes numerator/denominator over calendar days elapsed so far in the month', () => {
    // Month starts 2026-03-01, checklist created 2026-03-01, 10 days elapsed
    // (asOf 2026-03-10), 6 of those days completed.
    const completed = ['2026-03-01', '2026-03-03', '2026-03-04', '2026-03-06', '2026-03-08', '2026-03-10'];
    const rate = monthlyCompletionRate(completed, '2026-03-01', '2026-03-01', '2026-03-10');
    expect(rate).toBeCloseTo(60, 5); // 6/10 * 100
  });

  it('starts the range at the checklist creation date when created mid-month', () => {
    // Checklist created 2026-03-05 (mid-month) -- days before that don't
    // count against the denominator even though the month started earlier.
    const completed = ['2026-03-05', '2026-03-06', '2026-03-07'];
    const rate = monthlyCompletionRate(completed, '2026-03-01', '2026-03-05', '2026-03-07');
    expect(rate).toBeCloseTo(100, 5); // 3/3 (days 5,6,7) * 100
  });

  it('ignores completions outside the given month range', () => {
    const completed = ['2026-02-28', '2026-03-01', '2026-03-02'];
    const rate = monthlyCompletionRate(completed, '2026-03-01', '2026-01-01', '2026-03-02');
    expect(rate).toBeCloseTo(100, 5); // 2/2 (Mar 1-2 only; Feb 28 excluded)
  });
});

describe('detectsChecklistPersonalRecord', () => {
  it('fires when this month\'s rate-so-far beats every prior complete month, with >= 30 days of history', () => {
    const created = '2026-01-01';
    const today = '2026-03-10'; // 68 days old -- clears the 30-day floor
    // January (31 days): completed 10 days -> ~32%.
    // February (28 days): completed 14 days -> 50%.
    // March so far (10 days elapsed): completed 9 days -> 90% -- a new record.
    const jan = Array.from({ length: 10 }, (_, i) => `2026-01-${String(i * 3 + 1).padStart(2, '0')}`);
    const feb = Array.from({ length: 14 }, (_, i) => `2026-02-${String(i * 2 + 1).padStart(2, '0')}`);
    const mar = Array.from({ length: 9 }, (_, i) => `2026-03-${String(i + 1).padStart(2, '0')}`);
    const result = detectsChecklistPersonalRecord([...jan, ...feb, ...mar], created, today);
    expect(result.isRecord).toBe(true);
    expect(result.currentRate).toBeGreaterThan(result.priorBestRate);
  });

  it('does not fire with fewer than 30 days of history', () => {
    const created = '2026-03-01';
    const today = '2026-03-10'; // only 9 days old
    const result = detectsChecklistPersonalRecord(['2026-03-01', '2026-03-02'], created, today);
    expect(result.isRecord).toBe(false);
  });

  it('does not fire when this month is not actually better than the best prior month', () => {
    const created = '2026-01-01';
    const today = '2026-03-10';
    const jan = Array.from({ length: 25 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`); // ~81%
    const mar = ['2026-03-01', '2026-03-02']; // 2/10 = 20%, far below January
    const result = detectsChecklistPersonalRecord([...jan, ...mar], created, today);
    expect(result.isRecord).toBe(false);
  });
});
