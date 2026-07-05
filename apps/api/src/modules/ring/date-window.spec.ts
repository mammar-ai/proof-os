import { addDaysToKey, dateKeyInTimezone, eachDateKey, todayKeyInTimezone } from './date-window';

describe('date-window', () => {
  it('resolves a UTC instant to the correct calendar date in a negative-offset timezone', () => {
    const date = new Date('2026-01-01T02:00:00Z');
    expect(dateKeyInTimezone(date, 'America/Los_Angeles')).toBe('2025-12-31');
  });

  it('resolves a UTC instant to the correct calendar date in a positive-offset timezone', () => {
    const date = new Date('2026-01-01T23:00:00Z');
    expect(dateKeyInTimezone(date, 'Asia/Kolkata')).toBe('2026-01-02');
  });

  it('todayKeyInTimezone matches dateKeyInTimezone for the same instant', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    expect(todayKeyInTimezone('Asia/Kolkata', now)).toBe(dateKeyInTimezone(now, 'Asia/Kolkata'));
  });

  it('addDaysToKey adds a day across a month boundary', () => {
    expect(addDaysToKey('2026-01-31', 1)).toBe('2026-02-01');
  });

  it('addDaysToKey subtracts a day across a month boundary', () => {
    expect(addDaysToKey('2026-02-01', -1)).toBe('2026-01-31');
  });

  it('eachDateKey returns an inclusive ascending range', () => {
    expect(eachDateKey('2026-01-30', '2026-02-02')).toEqual([
      '2026-01-30',
      '2026-01-31',
      '2026-02-01',
      '2026-02-02',
    ]);
  });

  it('eachDateKey returns an empty array when from is after to', () => {
    expect(eachDateKey('2026-02-01', '2026-01-01')).toEqual([]);
  });

  it('eachDateKey caps at 370 days as a safety valve against unbounded ranges', () => {
    expect(eachDateKey('2020-01-01', '2030-01-01')).toHaveLength(370);
  });
});
