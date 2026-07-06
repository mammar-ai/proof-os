"use client";

import { useState } from "react";
import {
  createChecklistFromTemplate,
  createCustomChecklist,
  archiveChecklist,
  type ChecklistRecord,
  type ChecklistTemplateRecord,
  type ChecklistType,
} from "@/lib/actions/checklists";
import { ChecklistDraftForm } from "@/components/checklist-draft-form";

interface ChecklistsManagerProps {
  initial: ChecklistRecord[];
  templates: ChecklistTemplateRecord[];
  hasProviderConfig: boolean;
}

export function ChecklistsManager({ initial, templates, hasProviderConfig }: ChecklistsManagerProps) {
  const [checklists, setChecklists] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customType, setCustomType] = useState<ChecklistType>("do_confirm");
  const [customItems, setCustomItems] = useState("");

  async function handleFromTemplate(templateId: string, name: string) {
    const result = await createChecklistFromTemplate(templateId);
    if (!result.ok) {
      setError(result.error ?? "Could not create checklist.");
      return;
    }
    setError(null);
    setChecklists((prev) => [...prev, { id: crypto.randomUUID(), name, is_archived: false }]);
  }

  async function handleCustom() {
    const items = customItems
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((content) => ({ content, isKiller: false }));
    const result = await createCustomChecklist({ name: customName, checklistType: customType, items });
    if (!result.ok) {
      setError(result.error ?? "Could not create checklist.");
      return;
    }
    setError(null);
    setChecklists((prev) => [...prev, { id: crypto.randomUUID(), name: customName.trim(), is_archived: false }]);
    setCustomName("");
    setCustomItems("");
  }

  async function handleArchive(id: string) {
    setChecklists((prev) => prev.filter((c) => c.id !== id));
    await archiveChecklist(id);
  }

  return (
    <div className="flex flex-col gap-6">
      {hasProviderConfig ? (
        <ChecklistDraftForm
          onSaved={(name) =>
            setChecklists((prev) => [...prev, { id: crypto.randomUUID(), name, is_archived: false }])
          }
        />
      ) : (
        <div className="glass rounded-2xl px-4 py-3 text-xs text-ink-muted">
          Connect an AI provider in Settings to draft checklists from a description.
        </div>
      )}

      <div>
        <div className="mb-2 text-sm text-ink-muted">Start from a template</div>
        <div className="flex flex-col gap-2">
          {templates.map((t) => (
            <button
              key={t.id}
              onClick={() => handleFromTemplate(t.id, t.name)}
              className="glass rounded-2xl px-4 py-3 text-left"
            >
              <div className="text-sm font-medium text-ink">{t.name}</div>
              <div className="text-xs text-ink-muted">{t.triggerDescription}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="glass flex flex-col gap-2 rounded-2xl p-3">
        <div className="text-sm text-ink-muted">Or build a custom checklist</div>
        <input
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder="Checklist name"
          className="bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <select
          value={customType}
          onChange={(e) => setCustomType(e.target.value as ChecklistType)}
          className="bg-transparent px-2 text-sm text-ink outline-none"
        >
          <option value="do_confirm">Do → confirm</option>
          <option value="read_do">Read → do</option>
        </select>
        <textarea
          value={customItems}
          onChange={(e) => setCustomItems(e.target.value)}
          placeholder={"One item per line"}
          rows={4}
          className="bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <button onClick={handleCustom} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
          Create
        </button>
      </div>
      {error && <p className="text-sm text-rating-down">{error}</p>}

      <div className="flex flex-col gap-2">
        {checklists.map((c) => (
          <div key={c.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3">
            <span className="text-sm text-ink">{c.name}</span>
            <button onClick={() => handleArchive(c.id)} className="text-xs text-ink-muted underline">
              Archive
            </button>
          </div>
        ))}
        {checklists.length === 0 && (
          <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
            No checklists yet — start from a template above.
          </div>
        )}
      </div>
    </div>
  );
}
