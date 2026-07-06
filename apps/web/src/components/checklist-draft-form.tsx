"use client";

import { useState } from "react";
import { requestChecklistDraft, type ChecklistDraft } from "@/lib/actions/checklist-draft";
import { createCustomChecklist } from "@/lib/actions/checklists";

interface ChecklistDraftFormProps {
  onSaved: (name: string) => void;
}

export function ChecklistDraftForm({ onSaved }: ChecklistDraftFormProps) {
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState<ChecklistDraft | null>(null);
  const [status, setStatus] = useState<"idle" | "drafting" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleDraft() {
    setStatus("drafting");
    setError(null);
    const result = await requestChecklistDraft(description);
    setStatus("idle");
    if (!result.ok) {
      setError(
        result.kind === "refusal"
          ? "The AI declined to draft this one — try rephrasing, or build it yourself below."
          : result.message,
      );
      return;
    }
    setDraft(result.draft);
  }

  async function handleSave() {
    if (!draft) return;
    setStatus("saving");
    const result = await createCustomChecklist({
      name: draft.name,
      checklistType: draft.checklist_type,
      items: draft.items.map((i) => ({ content: i.content, isKiller: i.is_killer_item })),
    });
    setStatus("idle");
    if (!result.ok) {
      setError(result.error ?? "Could not save.");
      return;
    }
    onSaved(draft.name);
  }

  if (draft) {
    return (
      <div className="glass flex flex-col gap-3 rounded-2xl p-4">
        <div className="text-sm font-medium text-ink">{draft.name}</div>
        <p className="text-xs text-ink-muted">{draft.trigger_description}</p>
        <div className="flex flex-col gap-1">
          {draft.items.map((item, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-ink">
              <span>{item.content}</span>
              {item.is_killer_item && (
                <span className="gradient-text text-[9px] font-semibold uppercase">Killer</span>
              )}
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-muted">Edit this in Checklists after saving if anything needs a tweak.</p>
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={handleSave}
          disabled={status === "saving"}
          className="gradient-accent rounded-xl py-2 text-sm font-medium text-bg"
        >
          {status === "saving" ? "Saving…" : "Save this checklist"}
        </button>
      </div>
    );
  }

  return (
    <div className="glass flex flex-col gap-2 rounded-2xl p-4">
      <label className="text-xs uppercase tracking-wide text-ink-muted">
        Describe the failure this checklist should prevent
      </label>
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={3}
        className="bg-transparent text-sm text-ink outline-none"
      />
      {error && <p className="text-sm text-rating-down">{error}</p>}
      <button
        onClick={handleDraft}
        disabled={status === "drafting" || !description.trim()}
        className="gradient-accent rounded-xl py-2 text-sm font-medium text-bg"
      >
        {status === "drafting" ? "Drafting…" : "Draft with AI"}
      </button>
    </div>
  );
}
