/** Resolves a Date's calendar date (YYYY-MM-DD) in a given IANA timezone. */
export function dateKeyInTimezone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Resolves "now" (or an explicit instant, for testing) in a given IANA timezone. */
export function todayKeyInTimezone(timezone: string, now: Date = new Date()): string {
  return dateKeyInTimezone(now, timezone);
}

/**
 * Adds (or subtracts) whole calendar days to a YYYY-MM-DD key. Pure calendar
 * arithmetic on the key itself (via a UTC-anchored Date) -- this never
 * re-interprets the key against a timezone, so it can't be thrown off by DST.
 */
export function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const MAX_WINDOW_DAYS = 370;

/**
 * Inclusive list of YYYY-MM-DD date keys from `from` to `to`. Empty if
 * from > to. Capped at MAX_WINDOW_DAYS as a safety valve -- see
 * ring.service.ts's handling of very long gaps between logins.
 */
export function eachDateKey(from: string, to: string): string[] {
  const keys: string[] = [];
  let cursor = from;
  while (cursor <= to && keys.length < MAX_WINDOW_DAYS) {
    keys.push(cursor);
    cursor = addDaysToKey(cursor, 1);
  }
  return keys;
}
