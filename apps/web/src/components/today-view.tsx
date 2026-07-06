"use client";

import { useState, useTransition } from "react";
import { motion } from "motion/react";
import { Ring } from "@/components/ring";
import { WeekStrip } from "@/components/week-strip";
import { TodayFeed } from "@/components/today-feed";
import { RatingBadge } from "@/components/rating-badge";
import { VoiceOrb } from "@/components/voice-orb";
import { dateKeyInTimezone } from "@/lib/day";
import { getChecklistRunsForDate, toggleRunItem, type ChecklistRunView } from "@/lib/actions/checklists";
import { getHabitsForDate, setHabitLog, type HabitTodayView } from "@/lib/actions/habits";
import { getMetricsForDate, setMetricEntry, type MetricTodayView } from "@/lib/actions/metrics";
import type { RingToday } from "@/lib/ring";
import type { RatingCurrent } from "@/lib/actions/decisions";

interface TodayViewProps {
  timezone: string;
  todayKey: string;
  initialRing: RingToday | null;
  initialChecklists: ChecklistRunView[];
  initialHabits: HabitTodayView[];
  initialMetrics: MetricTodayView[];
  rating: RatingCurrent | null;
  docketCount: number;
}

function formatHeading(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return "Today";
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function TodayView({
  timezone,
  todayKey,
  initialRing,
  initialChecklists,
  initialHabits,
  initialMetrics,
  rating,
  docketCount,
}: TodayViewProps) {
  const [today] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [checklists, setChecklists] = useState(initialChecklists);
  const [habits, setHabits] = useState(initialHabits);
  const [metrics, setMetrics] = useState(initialMetrics);
  const [isPending, startTransition] = useTransition();

  const selectedKey = dateKeyInTimezone(selectedDate, timezone);

  function selectDate(date: Date) {
    setSelectedDate(date);
    const key = dateKeyInTimezone(date, timezone);
    startTransition(async () => {
      const [c, h, m] = await Promise.all([
        getChecklistRunsForDate(key),
        getHabitsForDate(key),
        getMetricsForDate(key),
      ]);
      setChecklists(c);
      setHabits(h);
      setMetrics(m);
    });
  }

  async function handleToggleHabit(habitId: string, done: boolean) {
    setHabits((prev) => prev.map((h) => (h.habitId === habitId ? { ...h, done } : h)));
    await setHabitLog(habitId, selectedKey, done);
  }

  async function handleToggleRunItem(checklistId: string, itemId: string, checked: boolean) {
    setChecklists((prev) =>
      prev.map((c) =>
        c.checklistId === checklistId
          ? { ...c, items: c.items.map((it) => (it.id === itemId ? { ...it, checked } : it)) }
          : c,
      ),
    );
    const result = await toggleRunItem(checklistId, itemId, selectedKey, checked);
    if (result.ok) {
      setChecklists((prev) =>
        prev.map((c) => (c.checklistId === checklistId ? { ...c, completed: result.completed } : c)),
      );
    }
  }

  async function handleMetricSave(metricDefinitionId: string, value: number) {
    setMetrics((prev) =>
      prev.map((m) => (m.metricDefinitionId === metricDefinitionId ? { ...m, value } : m)),
    );
    await setMetricEntry(metricDefinitionId, selectedKey, value);
  }

  const ringProgress = initialRing?.todayQualified ? 1 : 0;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 pb-32 pt-10">
      <header className="flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide text-ink-muted">Proof OS</div>
          <h1 className="text-2xl font-semibold text-ink">{formatHeading(selectedKey, todayKey)}</h1>
        </div>
        <nav className="flex items-center gap-3 text-xs text-ink-muted">
          <a href="/docket" className="flex items-center gap-1 underline">
            Docket
            {docketCount > 0 && (
              <span className="tabular rounded-full bg-ink-muted/15 px-1.5 py-0.5 text-[10px] text-ink">
                {docketCount}
              </span>
            )}
          </a>
          <a href="/decisions/new" className="underline">
            Seal a decision
          </a>
          <a href="/checklists" className="underline">
            Checklists
          </a>
          <a href="/habits" className="underline">
            Habits
          </a>
          <a href="/metrics" className="underline">
            Metrics
          </a>
          <a href="/settings" className="underline">
            Settings
          </a>
          <a href="/judgment" className="underline">
            Judgment
          </a>
          <a href="/receipts" className="underline">
            Receipts
          </a>
        </nav>
      </header>

      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.33, 0, 0.2, 1] }}
        className="flex justify-center"
      >
        <Ring progress={ringProgress} streakDays={initialRing?.current ?? 0} />
      </motion.div>

      {rating && (
        <RatingBadge value={rating.rating} tier={rating.tier} provisional={rating.isProvisional} />
      )}

      <section>
        <WeekStrip today={today} selected={selectedDate} onSelect={selectDate} />
      </section>

      <section className={`flex flex-col gap-3 transition-opacity ${isPending ? "opacity-60" : ""}`}>
        <TodayFeed
          checklists={checklists}
          habits={habits}
          metrics={metrics}
          onToggleHabit={handleToggleHabit}
          onToggleRunItem={handleToggleRunItem}
          onMetricSave={handleMetricSave}
        />
      </section>

      <VoiceOrb />
    </main>
  );
}
