/** HH:MM string comparison is safe -- both operands are always zero-padded 24h times. */
export function isWithinQuietHours(timeOfDay: string, quietStart: string, quietEnd: string): boolean {
  if (quietStart <= quietEnd) {
    return timeOfDay >= quietStart && timeOfDay < quietEnd;
  }
  // Wraps past midnight (e.g. 22:00 -> 08:00 next day).
  return timeOfDay >= quietStart || timeOfDay < quietEnd;
}

const DROP_WINDOW_MINUTES = 60;

function minutesSinceMidnight(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * True once per week, for a ~1-hour window starting at the user's chosen
 * Verdict Drop slot -- a periodic reconciliation tick (Task 2's dispatcher,
 * ~every 15 min) will catch this window at least once as long as it runs
 * more often than DROP_WINDOW_MINUTES.
 */
export function isVerdictDropWindow(
  nowIsoWeekday: number,
  nowTimeOfDay: string,
  dropIsoWeekday: number,
  dropTime: string,
): boolean {
  if (nowIsoWeekday !== dropIsoWeekday) return false;
  const nowMin = minutesSinceMidnight(nowTimeOfDay);
  const dropMin = minutesSinceMidnight(dropTime);
  return nowMin >= dropMin && nowMin < dropMin + DROP_WINDOW_MINUTES;
}
