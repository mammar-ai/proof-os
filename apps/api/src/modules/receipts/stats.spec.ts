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
