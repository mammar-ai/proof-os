"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";

interface WeekStripProps {
  today: Date;
  selected: Date;
  onSelect: (date: Date) => void;
  /** How many days before `today` the window starts. */
  daysBefore?: number;
  /** How many days after `today` the window ends (this is the "next week" scroll). */
  daysAfter?: number;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

export function WeekStrip({
  today,
  selected,
  onSelect,
  daysBefore = 3,
  daysAfter = 17,
}: WeekStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const todayCellRef = useRef<HTMLButtonElement>(null);

  const days: Date[] = [];
  for (let i = -daysBefore; i <= daysAfter; i++) {
    days.push(addDays(today, i));
  }

  useEffect(() => {
    todayCellRef.current?.scrollIntoView({
      behavior: "instant" as ScrollBehavior,
      inline: "start",
      block: "nearest",
    });
  }, []);

  return (
    <div
      ref={scrollerRef}
      className="no-scrollbar flex gap-2 overflow-x-auto px-1 py-1"
      style={{ scrollSnapType: "x proximity" }}
    >
      {days.map((day) => {
        const active = isSameDay(day, selected);
        const isToday = isSameDay(day, today);
        return (
          <button
            key={day.toISOString()}
            ref={isToday ? todayCellRef : undefined}
            onClick={() => onSelect(day)}
            style={{ scrollSnapAlign: "start" }}
            className="relative flex h-16 w-12 flex-shrink-0 flex-col items-center justify-center rounded-2xl"
          >
            {active && (
              <motion.div
                layoutId="week-strip-active"
                className="gradient-accent absolute inset-0 rounded-2xl"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <span
              className={`relative z-10 text-xs ${active ? "text-bg font-medium" : "text-ink-muted"}`}
            >
              {WEEKDAY[day.getDay()]}
            </span>
            <span
              className={`tabular relative z-10 text-lg ${active ? "font-semibold text-bg" : "text-ink"}`}
            >
              {day.getDate()}
            </span>
            {isToday && !active && (
              <span className="absolute bottom-1.5 z-10 h-1 w-1 rounded-full bg-accent-teal" />
            )}
          </button>
        );
      })}
    </div>
  );
}
