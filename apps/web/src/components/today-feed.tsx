"use client";

import { motion } from "motion/react";
import { ChecklistRunCard } from "@/components/checklist-run-card";
import { MetricEntryRow } from "@/components/metric-entry-row";
import type { ChecklistRunView } from "@/lib/actions/checklists";
import type { HabitTodayView } from "@/lib/actions/habits";
import type { MetricTodayView } from "@/lib/actions/metrics";

interface TodayFeedProps {
  checklists: ChecklistRunView[];
  habits: HabitTodayView[];
  metrics: MetricTodayView[];
  onToggleHabit: (habitId: string, done: boolean) => void;
  onToggleRunItem: (checklistId: string, itemId: string, checked: boolean) => void;
  onMetricSave: (metricDefinitionId: string, value: number) => void;
}

const containerVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.33, 0, 0.2, 1] as const } },
};

export function TodayFeed({
  checklists,
  habits,
  metrics,
  onToggleHabit,
  onToggleRunItem,
  onMetricSave,
}: TodayFeedProps) {
  const isEmpty = checklists.length === 0 && habits.length === 0 && metrics.length === 0;

  if (isEmpty) {
    return (
      <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
        Nothing set up yet — add a checklist, habit, or metric to start closing the Ring.
      </div>
    );
  }

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="show" className="flex flex-col gap-2">
      {checklists.map((c) => (
        <motion.div key={c.checklistId} variants={itemVariants}>
          <ChecklistRunCard checklist={c} onToggleItem={onToggleRunItem} />
        </motion.div>
      ))}

      {habits.map((h) => (
        <motion.button
          key={h.habitId}
          variants={itemVariants}
          whileTap={{ scale: 0.98 }}
          onClick={() => onToggleHabit(h.habitId, !h.done)}
          className="glass flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
        >
          <span
            className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
              h.done ? "gradient-accent border-transparent" : "border-ink-muted/50"
            }`}
          >
            {h.done && (
              <svg
                viewBox="0 0 12 10"
                className="h-3 w-3 fill-none stroke-bg"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M1 5L4.5 8.5L11 1" />
              </svg>
            )}
          </span>
          <span className={`flex-1 text-sm ${h.done ? "text-ink-muted line-through" : "text-ink"}`}>{h.name}</span>
        </motion.button>
      ))}

      {metrics.map((m) => (
        <motion.div key={m.metricDefinitionId} variants={itemVariants}>
          <MetricEntryRow metric={m} onSave={onMetricSave} />
        </motion.div>
      ))}
    </motion.div>
  );
}
