"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isRunComplete } from "@/lib/checklist-run-completion";

export type ChecklistType = "do_confirm" | "read_do";

export interface ChecklistTemplateRecord {
  id: string;
  slug: string;
  name: string;
  triggerDescription: string;
  checklistType: ChecklistType;
  knownFailurePrevented: string;
  items: { position: number; content: string; isKiller: boolean }[];
}

export interface ChecklistRecord {
  id: string;
  name: string;
  is_archived: boolean;
}

export interface ChecklistRunView {
  checklistId: string;
  name: string;
  runId: string | null;
  completed: boolean;
  items: { id: string; content: string; isKiller: boolean; checked: boolean }[];
}

export async function listChecklistTemplates(): Promise<ChecklistTemplateRecord[]> {
  const supabase = await createClient();
  const { data: templates } = await supabase
    .from("checklist_templates")
    .select(
      "id, slug, name, trigger_description, checklist_type, known_failure_prevented, checklist_template_items(position, content, is_killer_item)",
    )
    .order("sort_order", { ascending: true });

  return (templates ?? []).map((t) => ({
    id: t.id,
    slug: t.slug,
    name: t.name,
    triggerDescription: t.trigger_description,
    checklistType: t.checklist_type,
    knownFailurePrevented: t.known_failure_prevented,
    items: [...t.checklist_template_items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ position: i.position, content: i.content, isKiller: i.is_killer_item })),
  }));
}

export async function listChecklists(): Promise<ChecklistRecord[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("checklists")
    .select("id, name, is_archived")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function createChecklistFromTemplate(
  templateId: string,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: template, error: templateError } = await supabase
    .from("checklist_templates")
    .select(
      "name, trigger_description, checklist_type, known_failure_prevented, checklist_template_items(position, content, is_killer_item)",
    )
    .eq("id", templateId)
    .single();
  if (templateError || !template) return { ok: false, error: "Template not found." };

  const { data: checklist, error: checklistError } = await supabase
    .from("checklists")
    .insert({
      user_id: user.id,
      name: template.name,
      trigger_description: template.trigger_description,
      checklist_type: template.checklist_type,
      known_failure_prevented: template.known_failure_prevented,
    })
    .select("id")
    .single();
  if (checklistError || !checklist) return { ok: false, error: checklistError?.message ?? "Failed." };

  const itemRows = template.checklist_template_items.map((i) => ({
    checklist_id: checklist.id,
    position: i.position,
    content: i.content,
    is_killer_item: i.is_killer_item,
  }));
  const { error: itemsError } = await supabase.from("checklist_items").insert(itemRows);
  if (itemsError) return { ok: false, error: itemsError.message };

  revalidatePath("/checklists");
  revalidatePath("/");
  return { ok: true };
}

export async function createCustomChecklist(input: {
  name: string;
  checklistType: ChecklistType;
  items: { content: string; isKiller: boolean }[];
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "Name is required." };
  const nonEmptyItems = input.items.filter((i) => i.content.trim());
  if (nonEmptyItems.length === 0) return { ok: false, error: "At least one item is required." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: checklist, error: checklistError } = await supabase
    .from("checklists")
    .insert({ user_id: user.id, name, checklist_type: input.checklistType })
    .select("id")
    .single();
  if (checklistError || !checklist) return { ok: false, error: checklistError?.message ?? "Failed." };

  const itemRows = nonEmptyItems.map((i, index) => ({
    checklist_id: checklist.id,
    position: index + 1,
    content: i.content.trim(),
    is_killer_item: i.isKiller,
  }));
  const { error: itemsError } = await supabase.from("checklist_items").insert(itemRows);
  if (itemsError) return { ok: false, error: itemsError.message };

  revalidatePath("/checklists");
  revalidatePath("/");
  return { ok: true, id: checklist.id };
}

export async function archiveChecklist(id: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("checklists").update({ is_archived: true }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/checklists");
  revalidatePath("/");
  return { ok: true };
}

export async function getChecklistRunsForDate(dateKey: string): Promise<ChecklistRunView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: checklists } = await supabase
    .from("checklists")
    .select("id, name, checklist_items(id, content, is_killer_item, position)")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true });
  if (!checklists || checklists.length === 0) return [];

  const checklistIds = checklists.map((c) => c.id);
  const { data: runs } = await supabase
    .from("checklist_runs")
    .select("id, checklist_id, completed_at")
    .eq("run_date", dateKey)
    .in("checklist_id", checklistIds);
  const runByChecklist = new Map((runs ?? []).map((r) => [r.checklist_id, r]));
  const runIds = (runs ?? []).map((r) => r.id);

  const { data: runItems } = runIds.length
    ? await supabase
        .from("checklist_run_items")
        .select("checklist_run_id, checklist_item_id, is_checked")
        .in("checklist_run_id", runIds)
    : { data: [] as { checklist_run_id: string; checklist_item_id: string; is_checked: boolean }[] };
  const checkedSet = new Set(
    (runItems ?? [])
      .filter((ri) => ri.is_checked)
      .map((ri) => `${ri.checklist_run_id}:${ri.checklist_item_id}`),
  );

  return checklists.map((c) => {
    const run = runByChecklist.get(c.id);
    const items = [...c.checklist_items]
      .sort((a, b) => a.position - b.position)
      .map((item) => ({
        id: item.id,
        content: item.content,
        isKiller: item.is_killer_item,
        checked: run ? checkedSet.has(`${run.id}:${item.id}`) : false,
      }));
    return {
      checklistId: c.id,
      name: c.name,
      runId: run?.id ?? null,
      items,
      completed: !!run?.completed_at,
    };
  });
}

export async function toggleRunItem(
  checklistId: string,
  itemId: string,
  dateKey: string,
  checked: boolean,
): Promise<{ ok: boolean; error?: string; completed: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in.", completed: false };

  const { data: existingRun } = await supabase
    .from("checklist_runs")
    .select("id")
    .eq("checklist_id", checklistId)
    .eq("run_date", dateKey)
    .maybeSingle();

  let runId: string;
  if (existingRun) {
    runId = existingRun.id;
  } else {
    const { data: created, error: createError } = await supabase
      .from("checklist_runs")
      .insert({
        checklist_id: checklistId,
        user_id: user.id,
        run_date: dateKey,
        started_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (createError || !created) return { ok: false, error: createError?.message ?? "Failed.", completed: false };
    runId = created.id;
  }

  const { error: itemError } = await supabase.from("checklist_run_items").upsert(
    {
      checklist_run_id: runId,
      checklist_item_id: itemId,
      is_checked: checked,
      checked_at: checked ? new Date().toISOString() : null,
    },
    { onConflict: "checklist_run_id,checklist_item_id" },
  );
  if (itemError) return { ok: false, error: itemError.message, completed: false };

  const { data: allItems } = await supabase.from("checklist_items").select("id").eq("checklist_id", checklistId);
  const { data: checkedRows } = await supabase
    .from("checklist_run_items")
    .select("checklist_item_id")
    .eq("checklist_run_id", runId)
    .eq("is_checked", true);

  const completed = isRunComplete(allItems?.length ?? 0, checkedRows?.length ?? 0);

  const { error: updateRunError } = await supabase
    .from("checklist_runs")
    .update({ completed_at: completed ? new Date().toISOString() : null })
    .eq("id", runId);
  if (updateRunError) return { ok: false, error: updateRunError.message, completed: false };

  revalidatePath("/");
  return { ok: true, completed };
}
