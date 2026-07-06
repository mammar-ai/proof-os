"use client";

import { useState } from "react";
import { updateUserSettings } from "@/lib/actions/settings";

interface SettingsFormProps {
  initial: {
    rest_days: number[];
    verdict_drop_dow: number;
    verdict_drop_time: string;
    quiet_hours_start: string;
    quiet_hours_end: string;
    notifications_enabled: boolean;
    muted_templates: string[];
  };
}

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

const MUTABLE_TEMPLATES = [
  { key: "verdict_drop_single", label: "Verdict Drops (single)" },
  { key: "verdict_drop_digest", label: "Verdict Drops (digest)" },
  { key: "checklist_run_in_progress", label: "Checklist run reminders" },
  { key: "ring_expiring", label: "Ring-expiring nudge" },
  { key: "comeback_day_7", label: "Comeback message (day 7)" },
  { key: "monthly_proof_report", label: "Monthly Proof Report email" },
] as const;

export function SettingsForm({ initial }: SettingsFormProps) {
  const [restDays, setRestDays] = useState<number[]>(initial.rest_days);
  const [mutedTemplates, setMutedTemplates] = useState<string[]>(initial.muted_templates);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function toggleDay(day: number) {
    setRestDays((prev) => {
      if (prev.includes(day)) return prev.filter((d) => d !== day);
      if (prev.length >= 2) return prev; // client-side cap; server re-validates
      return [...prev, day];
    });
  }

  function toggleMutedTemplate(key: string) {
    setMutedTemplates((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  async function handleSave() {
    setStatus("saving");
    const result = await updateUserSettings({
      restDays,
      verdictDropDow: initial.verdict_drop_dow,
      verdictDropTime: initial.verdict_drop_time,
      quietHoursStart: initial.quiet_hours_start,
      quietHoursEnd: initial.quiet_hours_end,
      notificationsEnabled: initial.notifications_enabled,
      mutedTemplates,
    });
    if (result.ok) {
      setStatus("saved");
    } else {
      setStatus("error");
      setError(result.error ?? "Could not save settings.");
    }
  }

  return (
    <div className="glass flex flex-col gap-4 rounded-2xl p-5">
      <div>
        <div className="mb-2 text-sm text-ink-muted">
          Operating Schedule — up to 2 rest days that never break the Ring
        </div>
        <div className="flex gap-2">
          {WEEKDAYS.map((d) => {
            const active = restDays.includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                onClick={() => toggleDay(d.value)}
                className={`rounded-full px-3 py-1.5 text-xs ${
                  active ? "gradient-accent text-bg" : "glass text-ink-muted"
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2 text-sm text-ink-muted">Muted notifications — per-trigger, off never affects the Ring</div>
        <div className="flex flex-col gap-2">
          {MUTABLE_TEMPLATES.map((t) => {
            const muted = mutedTemplates.includes(t.key);
            return (
              <label key={t.key} className="flex items-center justify-between gap-3 text-sm text-ink">
                {t.label}
                <input
                  type="checkbox"
                  checked={muted}
                  onChange={() => toggleMutedTemplate(t.key)}
                  className="h-4 w-4 accent-[var(--accent-teal)]"
                />
              </label>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={status === "saving"}
        className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
      >
        {status === "saving" ? "Saving…" : "Save settings"}
      </button>
      {status === "saved" && <p className="text-sm text-rating-up">Saved.</p>}
      {status === "error" && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
