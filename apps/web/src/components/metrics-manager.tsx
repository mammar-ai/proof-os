"use client";

import { useState } from "react";
import { createMetric, archiveMetric, type MetricDefinitionRecord } from "@/lib/actions/metrics";
import { GhostState } from "@/components/ghost-state";

export function MetricsManager({ initial }: { initial: MetricDefinitionRecord[] }) {
  const [metrics, setMetrics] = useState(initial);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    const result = await createMetric(name, unit || null);
    if (!result.ok) {
      setError(result.error ?? "Could not add metric.");
      return;
    }
    setError(null);
    setMetrics((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: name.trim(), unit: unit.trim() || null, is_archived: false },
    ]);
    setName("");
    setUnit("");
  }

  async function handleArchive(id: string) {
    setMetrics((prev) => prev.filter((m) => m.id !== id));
    await archiveMetric(id);
  }

  return (
    <div className="flex flex-col gap-4">
      <div id="add" className="glass flex flex-col gap-2 rounded-2xl p-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New metric, e.g. Net Worth"
          className="bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <div className="flex gap-2">
          <input
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="Unit (optional), e.g. USD"
            className="flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
          />
          <button onClick={handleAdd} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
            Add
          </button>
        </div>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}

      <div className="flex flex-col gap-2">
        {metrics.map((m) => (
          <div key={m.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-sm text-ink">
              {m.name} {m.unit && <span className="text-ink-muted">({m.unit})</span>}
            </span>
            <button onClick={() => handleArchive(m.id)} className="text-xs text-ink-muted underline">
              Archive
            </button>
          </div>
        ))}
        {metrics.length === 0 && (
          <GhostState
            copy="Two entries make a line. Five make a trend."
            ctaLabel="Add a metric"
            ctaHref="#add"
          >
            <svg viewBox="0 0 100 30" className="h-8 w-full">
              <polyline
                points="0,25 20,20 40,22 60,10 80,14 100,5"
                fill="none"
                stroke="var(--accent-teal)"
                strokeWidth="2"
              />
            </svg>
          </GhostState>
        )}
      </div>
    </div>
  );
}
