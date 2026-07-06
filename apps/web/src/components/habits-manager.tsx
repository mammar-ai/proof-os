"use client";

import { useState } from "react";
import { createHabit, archiveHabit, type HabitRecord } from "@/lib/actions/habits";
import { GhostState } from "@/components/ghost-state";

export function HabitsManager({ initial }: { initial: HabitRecord[] }) {
  const [habits, setHabits] = useState(initial);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    const result = await createHabit(name);
    if (!result.ok) {
      setError(result.error ?? "Could not add habit.");
      return;
    }
    setError(null);
    setHabits((prev) => [...prev, { id: crypto.randomUUID(), name: name.trim(), is_archived: false }]);
    setName("");
  }

  async function handleArchive(id: string) {
    setHabits((prev) => prev.filter((h) => h.id !== id));
    await archiveHabit(id);
  }

  return (
    <div className="flex flex-col gap-4">
      <div id="add" className="glass flex gap-2 rounded-2xl p-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New habit, e.g. Read 10 pages"
          className="flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <button onClick={handleAdd} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
          Add
        </button>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}

      <div className="flex flex-col gap-2">
        {habits.map((h) => (
          <div key={h.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-sm text-ink">{h.name}</span>
            <button onClick={() => handleArchive(h.id)} className="text-xs text-ink-muted underline">
              Archive
            </button>
          </div>
        ))}
        {habits.length === 0 && (
          <GhostState copy="One habit is enough to close the ring." ctaLabel="Add a habit" ctaHref="#add">
            <div className="flex justify-center gap-1.5">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className={`h-4 w-4 rounded ${i < 5 ? "gradient-accent" : "bg-ink-muted/20"}`} />
              ))}
            </div>
          </GhostState>
        )}
      </div>
    </div>
  );
}
