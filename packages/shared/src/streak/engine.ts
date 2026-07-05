import { getISODay, parseISO } from "date-fns";

export interface DayRecord {
  /** YYYY-MM-DD, resolved in the USER'S timezone by the caller — never server time. */
  date: string;
  /** true if any real act happened: checklist run, habit log, metric entry, decision, grade. */
  qualified: boolean;
}

export interface StreakSettings {
  /** Operating Schedule: ISO weekday numbers (1=Mon..7=Sun), max 2, that never break the streak. */
  restDays: number[];
}

export interface StreakResult {
  current: number;
  longest: number;
  /** Dates covered by consumed freezes, in order of consumption (oldest first). */
  freezesConsumed: string[];
  /** Most recent date the streak broke, or null. */
  brokenOn: string | null;
}

export function computeStreak(
  days: DayRecord[],
  settings: StreakSettings,
  freezesAvailable: number,
): StreakResult {
  let current = 0;
  let longest = 0;
  let freezes = freezesAvailable;
  const freezesConsumed: string[] = [];
  let brokenOn: string | null = null;

  for (const day of days) {
    if (day.qualified) {
      current += 1;
    } else if (settings.restDays.includes(getISODay(parseISO(day.date)))) {
      // rest day: streak preserved, not incremented
    } else if (freezes > 0) {
      freezes -= 1;
      freezesConsumed.push(day.date); // freeze: preserved, not incremented
    } else {
      brokenOn = day.date;
      current = 0;
    }
    longest = Math.max(longest, current);
  }
  return { current, longest, freezesConsumed, brokenOn };
}
