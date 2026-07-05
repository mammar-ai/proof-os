"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { ChecklistRunView } from "@/lib/actions/checklists";

interface ChecklistRunCardProps {
  checklist: ChecklistRunView;
  onToggleItem: (checklistId: string, itemId: string, checked: boolean) => void;
}

export function ChecklistRunCard({ checklist, onToggleItem }: ChecklistRunCardProps) {
  const [expanded, setExpanded] = useState(false);
  const checkedCount = checklist.items.filter((i) => i.checked).length;

  return (
    <motion.div
      layout
      className={`glass rounded-2xl px-4 py-3.5 ${checklist.completed ? "glow-teal border-accent-teal/40" : ""}`}
    >
      <button onClick={() => setExpanded((e) => !e)} className="flex w-full items-center gap-3 text-left">
        <span
          className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
            checklist.completed ? "gradient-accent border-transparent" : "border-ink-muted/50"
          }`}
        >
          {checklist.completed && (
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
        <span className="flex-1">
          <span className={`block text-sm ${checklist.completed ? "text-ink-muted line-through" : "text-ink"}`}>
            {checklist.name}
          </span>
          <span className="tabular text-xs text-ink-muted">
            {checkedCount}/{checklist.items.length}
          </span>
        </span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-3 flex flex-col gap-2 overflow-hidden pl-9"
          >
            {checklist.items.map((item) => (
              <button
                key={item.id}
                onClick={() => onToggleItem(checklist.checklistId, item.id, !item.checked)}
                className="flex items-center gap-2 text-left"
              >
                <span
                  className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border ${
                    item.checked ? "gradient-accent border-transparent" : "border-ink-muted/50"
                  }`}
                />
                <span className={`text-xs ${item.checked ? "text-ink-muted line-through" : "text-ink"}`}>
                  {item.content}
                </span>
                {item.isKiller && (
                  <span className="gradient-text text-[9px] font-semibold uppercase tracking-wide">Killer</span>
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
