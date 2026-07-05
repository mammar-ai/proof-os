/** Resolves a Date's calendar date (YYYY-MM-DD) in a given IANA timezone. */
export function dateKeyInTimezone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Resolves "now" (or an explicit instant, for testing) in a given IANA timezone. */
export function todayKeyInTimezone(timezone: string, now: Date = new Date()): string {
  return dateKeyInTimezone(now, timezone);
}
