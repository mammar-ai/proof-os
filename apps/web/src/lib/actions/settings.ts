"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { validateRestDays } from "@/lib/settings-validation";

export interface UserSettingsUpdate {
  restDays: number[];
  verdictDropDow: number;
  verdictDropTime: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  notificationsEnabled: boolean;
  mutedTemplates: string[];
}

export async function updateUserSettings(
  update: UserSettingsUpdate,
): Promise<{ ok: boolean; error?: string }> {
  const restDaysCheck = validateRestDays(update.restDays);
  if (!restDaysCheck.ok) return { ok: false, error: restDaysCheck.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("user_settings")
    .update({
      rest_days: update.restDays,
      verdict_drop_dow: update.verdictDropDow,
      verdict_drop_time: update.verdictDropTime,
      quiet_hours_start: update.quietHoursStart,
      quiet_hours_end: update.quietHoursEnd,
      notifications_enabled: update.notificationsEnabled,
      muted_templates: update.mutedTemplates,
    })
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  return { ok: true };
}

export async function updateTimezone(timezone: string): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("users").update({ timezone }).eq("id", user.id);
}
