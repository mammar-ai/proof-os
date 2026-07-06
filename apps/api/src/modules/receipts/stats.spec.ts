import { stdev, detectsNewMax, longestRun } from './stats';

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
