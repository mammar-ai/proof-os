"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Ring } from "@/components/ring";
import { WeekStrip } from "@/components/week-strip";
import { TaskList } from "@/components/task-list";
import { RatingBadge } from "@/components/rating-badge";
import { VoiceOrb } from "@/components/voice-orb";
import { MOCK_RATING, MOCK_STREAK, seedTasks, type Task } from "@/lib/mock-data";

function toKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatHeading(date: Date, today: Date): string {
  if (toKey(date) === toKey(today)) return "Today";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export default function Home() {
  const today = useMemo(() => new Date(), []);
  const [selected, setSelected] = useState(today);
  const [tasksByDate, setTasksByDate] = useState<Record<string, Task[]>>(() => seedTasks(today));

  const selectedKey = toKey(selected);
  const todayKey = toKey(today);
  const selectedTasks = tasksByDate[selectedKey] ?? [];
  const todayTasks = tasksByDate[todayKey] ?? [];

  const todayProgress =
    todayTasks.length === 0 ? 0 : todayTasks.filter((t) => t.done).length / todayTasks.length;

  function toggleTask(id: string) {
    setTasksByDate((prev) => ({
      ...prev,
      [selectedKey]: (prev[selectedKey] ?? []).map((t) =>
        t.id === id ? { ...t, done: !t.done } : t,
      ),
    }));
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 pb-32 pt-10">
      <header className="flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wide text-ink-muted">Proof OS</div>
          <h1 className="text-2xl font-semibold text-ink">{formatHeading(selected, today)}</h1>
        </div>
      </header>

      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.33, 0, 0.2, 1] }}
        className="flex justify-center"
      >
        <Ring progress={todayProgress} streakDays={MOCK_STREAK.current} />
      </motion.div>

      <RatingBadge
        value={MOCK_RATING.value}
        tier={MOCK_RATING.tier}
        delta={MOCK_RATING.delta}
        provisional={MOCK_RATING.provisional}
      />

      <section>
        <WeekStrip today={today} selected={selected} onSelect={setSelected} />
      </section>

      <section className="flex flex-col gap-3">
        <TaskList
          tasks={selectedTasks}
          onToggle={toggleTask}
          emptyLabel="Nothing logged for this day yet."
        />
      </section>

      <VoiceOrb />
    </main>
  );
}
