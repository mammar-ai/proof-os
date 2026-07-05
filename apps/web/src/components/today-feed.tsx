"use client";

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
    <div className="flex flex-col gap-2">
      {checklists.map((c) => (
        <ChecklistRunCard key={c.checklistId} checklist={c} onToggleItem={onToggleRunItem} />
      ))}

      {habits.map((h) => (
        <button
          key={h.habitId}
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
        </button>
      ))}

      {metrics.map((m) => (
        <MetricEntryRow key={m.metricDefinitionId} metric={m} onSave={onMetricSave} />
      ))}
    </div>
  );
}
