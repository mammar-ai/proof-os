"use client";

import { useState } from "react";
import { requestChecklistDraft } from "@/lib/actions/checklist-draft";
import { createCustomChecklist } from "@/lib/actions/checklists";

interface DraftItem {
  content: string;
  isKiller: boolean;
}

export function StepChecklist({
  hasProviderConfig,
  onDone,
}: {
  hasProviderConfig: boolean;
  onDone: (checklistId: string) => void;
}) {
  const [confession, setConfession] = useState("");
  const [name, setName] = useState("My checklist");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [original, setOriginal] = useState<DraftItem[]>([]);
  const [status, setStatus] = useState<"idle" | "drafting" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  const hasEdited = JSON.stringify(items) !== JSON.stringify(original);

  async function handleDraft() {
    setStatus("drafting");
    setError(null);
    const result = await requestChecklistDraft(confession);
    setStatus("idle");
    if (!result.ok) {
      setError(
        result.kind === "refusal"
          ? "The AI declined this one — write your own items below."
          : result.message,
      );
      const manual: DraftItem[] = [{ content: "", isKiller: false }];
      setItems(manual);
      setOriginal(manual);
      return;
    }
    setName(result.draft.name);
    const drafted = result.draft.items.map((i) => ({ content: i.content, isKiller: i.is_killer_item }));
    setItems(drafted);
    setOriginal(drafted);
  }

  function startManual() {
    const manual: DraftItem[] = [{ content: "", isKiller: false }];
    setItems(manual);
    setOriginal(manual);
  }

  function updateItem(index: number, content: string) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, content } : it)));
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSave() {
    setStatus("saving");
    const result = await createCustomChecklist({
      name,
      checklistType: "do_confirm",
      items: items.map((i) => ({ content: i.content, isKiller: i.isKiller })),
    });
    setStatus("idle");
    if (!result.ok || !result.id) {
      setError(result.error ?? "Could not save.");
      return;
    }
    onDone(result.id);
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-ink">Finish this sentence</h1>
        <p className="text-sm text-ink-muted">The way I usually blow it is ___.</p>
        <div className="glass flex flex-col gap-2 rounded-2xl p-4">
          <textarea
            value={confession}
            onChange={(e) => setConfession(e.target.value)}
            rows={3}
            className="bg-transparent text-sm text-ink outline-none"
          />
        </div>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        {hasProviderConfig ? (
          <button
            onClick={handleDraft}
            disabled={status === "drafting" || !confession.trim()}
            className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
          >
            {status === "drafting" ? "Drafting…" : "Draft with AI"}
          </button>
        ) : (
          <button onClick={startManual} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
            Build it myself
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">{name}</h1>
      <div className="flex flex-col gap-2">
        {items.map((item, i) => (
          <div key={i} className="glass flex items-center gap-2 rounded-2xl px-4 py-2">
            <input
              value={item.content}
              onChange={(e) => updateItem(i, e.target.value)}
              className="flex-1 bg-transparent text-sm text-ink outline-none"
            />
            {item.isKiller && <span className="gradient-text text-[9px] font-semibold uppercase">Killer</span>}
            <button onClick={() => removeItem(i)} className="text-xs text-ink-muted underline">
              Cut
            </button>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-muted">
        {hasEdited ? "Edited — ready to save." : "Edit or cut at least one item. Cut what isn't yours."}
      </p>
      {error && <p className="text-sm text-rating-down">{error}</p>}
      <button
        onClick={handleSave}
        disabled={!hasEdited || status === "saving"}
        className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg disabled:opacity-40"
      >
        {status === "saving" ? "Saving…" : "Save this checklist"}
      </button>
    </div>
  );
}
