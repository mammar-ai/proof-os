"use server";

import { createClient } from "@/lib/supabase/server";

export interface ChecklistDraftItem {
  content: string;
  is_killer_item: boolean;
}

export interface ChecklistDraft {
  name: string;
  trigger_description: string;
  checklist_type: "do_confirm" | "read_do";
  items: ChecklistDraftItem[];
  killer_rationale: string;
}

export type ChecklistDraftResult =
  | { ok: true; draft: ChecklistDraft }
  | { ok: false; kind: "no_key" | "refusal" | "schema" | "provider_error"; message: string };

export async function requestChecklistDraft(description: string): Promise<ChecklistDraftResult> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { ok: false, kind: "provider_error", message: "Not signed in." };

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}/ai/checklist-draft`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ description }),
  });
  if (!res.ok) {
    return { ok: false, kind: "provider_error", message: `Request failed (${res.status})` };
  }
  return res.json();
}
