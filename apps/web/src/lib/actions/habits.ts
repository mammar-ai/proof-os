"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface HabitRecord {
  id: string;
  name: string;
  is_archived: boolean;
}

export interface HabitTodayView {
  habitId: string;
  name: string;
  done: boolean;
}

export async function listHabits(): Promise<HabitRecord[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("habits")
    .select("id, name, is_archived")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function createHabit(name: string): Promise<{ ok: boolean; error?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Name is required." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase.from("habits").insert({ user_id: user.id, name: trimmed });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/habits");
  revalidatePath("/");
  return { ok: true };
}

export async function archiveHabit(id: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.from("habits").update({ is_archived: true }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/habits");
  revalidatePath("/");
  return { ok: true };
}

export async function getHabitsForDate(dateKey: string): Promise<HabitTodayView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: habits } = await supabase
    .from("habits")
    .select("id, name")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: true });
  if (!habits || habits.length === 0) return [];

  const { data: logs } = await supabase
    .from("habit_logs")
    .select("habit_id")
    .eq("user_id", user.id)
    .eq("log_date", dateKey)
    .eq("completed", true);
  const doneSet = new Set((logs ?? []).map((l) => l.habit_id));

  return habits.map((h) => ({ habitId: h.id, name: h.name, done: doneSet.has(h.id) }));
}

export async function setHabitLog(
  habitId: string,
  dateKey: string,
  done: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  if (done) {
    const { error } = await supabase
      .from("habit_logs")
      .upsert(
        { habit_id: habitId, user_id: user.id, log_date: dateKey, completed: true },
        { onConflict: "habit_id,log_date" },
      );
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase
      .from("habit_logs")
      .delete()
      .eq("habit_id", habitId)
      .eq("log_date", dateKey);
    if (error) return { ok: false, error: error.message };
  }

  revalidatePath("/");
  return { ok: true };
}
