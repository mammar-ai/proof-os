"use client";

import { useState } from "react";
import { createHabit, archiveHabit, type HabitRecord } from "@/lib/actions/habits";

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
      <div className="glass flex gap-2 rounded-2xl p-3">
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
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No habits yet — add your first one above.
          </div>
        )}
      </div>
    </div>
  );
}
