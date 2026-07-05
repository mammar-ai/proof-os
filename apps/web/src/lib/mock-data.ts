export interface Task {
  id: string;
  text: string;
  done: boolean;
  isKiller?: boolean;
  time?: string;
}

function toKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Seeds a plausible week of tasks around `today` so the demo feels alive. */
export function seedTasks(today: Date): Record<string, Task[]> {
  const key = (offset: number) => toKey(addDays(today, offset));

  return {
    [key(-2)]: [
      { id: "t1", text: "Morning launch checklist", done: true, isKiller: true },
      { id: "t2", text: "Log deep-work hours", done: true },
      { id: "t3", text: "Reply to vendor email", done: true },
    ],
    [key(-1)]: [
      { id: "t4", text: "Pre-ship checklist: rollback path verified", done: true, isKiller: true },
      { id: "t5", text: "Grade the Q2 hiring decision", done: true },
      { id: "t6", text: "Log net worth entry", done: false },
    ],
    [key(0)]: [
      { id: "t7", text: "Write down today's must-win outcome", done: true, isKiller: true },
      { id: "t8", text: "Sweep yesterday's unfinished items", done: true },
      { id: "t9", text: "Seal the pricing-change decision", done: false, time: "3:00 PM" },
      { id: "t10", text: "Log 30 minutes of deep work", done: false },
    ],
    [key(1)]: [
      { id: "t11", text: "Weekly shutdown checklist", done: false, isKiller: true },
      { id: "t12", text: "Grade the vendor-contract verdict", done: false, time: "10:00 AM" },
    ],
    [key(2)]: [
      { id: "t13", text: "Call the contractor about the timeline", done: false, time: "2:00 PM" },
    ],
    [key(4)]: [
      { id: "t14", text: "Client renewal decision opens", done: false, isKiller: true },
    ],
  };
}

export const MOCK_RATING = {
  value: 1274,
  tier: "Sharp" as const,
  delta: 14,
  provisional: false,
  gradedCount: 33,
};

export const MOCK_STREAK = {
  current: 23,
  longest: 41,
};
