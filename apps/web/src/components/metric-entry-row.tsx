"use client";

import { useState } from "react";
import type { MetricTodayView } from "@/lib/actions/metrics";

interface MetricEntryRowProps {
  metric: MetricTodayView;
  onSave: (metricDefinitionId: string, value: number) => void;
}

export function MetricEntryRow({ metric, onSave }: MetricEntryRowProps) {
  const [draft, setDraft] = useState(metric.value?.toString() ?? "");

  function handleSave() {
    const value = Number(draft);
    if (Number.isFinite(value) && draft.trim() !== "") onSave(metric.metricDefinitionId, value);
  }

  return (
    <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3.5">
      <span className="flex-1 text-sm text-ink">
        {metric.name} {metric.unit && <span className="text-ink-muted">({metric.unit})</span>}
      </span>
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleSave}
        inputMode="decimal"
        placeholder="—"
        className="tabular w-20 rounded-lg bg-transparent px-2 py-1 text-right text-sm text-ink outline-none placeholder:text-ink-muted"
      />
    </div>
  );
}
