"use client";

import { AnimatePresence, motion } from "motion/react";
import type { Task } from "@/lib/mock-data";

interface TaskListProps {
  tasks: Task[];
  onToggle: (id: string) => void;
  emptyLabel: string;
}

export function TaskList({ tasks, onToggle, emptyLabel }: TaskListProps) {
  if (tasks.length === 0) {
    return (
      <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
        {emptyLabel}
      </div>
    );
  }

  // Killer items surface first, matching the product rule that the killer
  // item is never confused with an ordinary task.
  const sorted = [...tasks].sort((a, b) => Number(!!b.isKiller) - Number(!!a.isKiller));

  return (
    <div className="flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {sorted.map((task) => (
          <motion.button
            key={task.id}
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
            onClick={() => onToggle(task.id)}
            className={`glass flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition-colors ${
              task.isKiller ? "glow-teal border-accent-teal/40" : ""
            }`}
          >
            <span
              className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                task.done
                  ? "gradient-accent border-transparent"
                  : "border-ink-muted/50"
              }`}
            >
              <AnimatePresence>
                {task.done && (
                  <motion.svg
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 500, damping: 25 }}
                    viewBox="0 0 12 10"
                    className="h-3 w-3 fill-none stroke-bg"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M1 5L4.5 8.5L11 1" />
                  </motion.svg>
                )}
              </AnimatePresence>
            </span>

            <span className="flex-1">
              <span
                className={`block text-sm transition-colors ${
                  task.done ? "text-ink-muted line-through" : "text-ink"
                }`}
              >
                {task.text}
              </span>
              {task.time && !task.done && (
                <span className="tabular text-xs text-ink-muted">{task.time}</span>
              )}
            </span>

            {task.isKiller && (
              <span className="gradient-text flex-shrink-0 text-[10px] font-semibold uppercase tracking-wide">
                Killer
              </span>
            )}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}
