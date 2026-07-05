"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface MetricDefinitionRecord {
  id: string;
  name: string;
  unit: string | null;
  is_archived: boolean;
}

export interface MetricTodayView {
  metricDefinitionId: string;
  name: string;
  unit: string | null;
  value: number | null;
}

export async function listMetrics(): Promise<MetricDefinitionRecord[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("metric_definitions")
    .select("id, name, unit, is_archived")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function createMetric(
  name: string,
  unit: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Name is required." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("metric_definitions")
    .insert({ user_id: user.id, name: trimmed, unit: unit?.trim() || null });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/metrics");
  revalidatePath("/");
  return { ok: true };
}

export async function archiveMetric(id: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("metric_definitions").update({ is_archived: true }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/metrics");
  revalidatePath("/");
  return { ok: true };
}

export async function getMetricsForDate(dateKey: string): Promise<MetricTodayView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: defs } = await supabase
    .from("metric_definitions")
    .select("id, name, unit")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true });
  if (!defs || defs.length === 0) return [];

  const defIds = defs.map((d) => d.id);
  const { data: entries } = await supabase
    .from("metric_entries")
    .select("metric_definition_id, value")
    .eq("entry_date", dateKey)
    .in("metric_definition_id", defIds);
  const valueByDef = new Map((entries ?? []).map((e) => [e.metric_definition_id, Number(e.value)]));

  return defs.map((d) => ({
    metricDefinitionId: d.id,
    name: d.name,
    unit: d.unit,
    value: valueByDef.get(d.id) ?? null,
  }));
}

export async function setMetricEntry(
  metricDefinitionId: string,
  dateKey: string,
  value: number,
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isFinite(value)) return { ok: false, error: "Enter a number." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("metric_entries")
    .upsert(
      { metric_definition_id: metricDefinitionId, entry_date: dateKey, value },
      { onConflict: "metric_definition_id,entry_date" },
    );
  if (error) return { ok: false, error: error.message };

  revalidatePath("/");
  return { ok: true };
}
