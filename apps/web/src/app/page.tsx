import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { fetchRingToday } from "@/lib/ring";
import { getChecklistRunsForDate } from "@/lib/actions/checklists";
import { getHabitsForDate } from "@/lib/actions/habits";
import { getMetricsForDate } from "@/lib/actions/metrics";
import { TodayView } from "@/components/today-view";
import { MOCK_RATING } from "@/lib/mock-data";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const todayKey = todayKeyInTimezone(timezone);

  const [ring, checklists, habits, metrics] = await Promise.all([
    fetchRingToday(),
    getChecklistRunsForDate(todayKey),
    getHabitsForDate(todayKey),
    getMetricsForDate(todayKey),
  ]);

  return (
    <TodayView
      timezone={timezone}
      todayKey={todayKey}
      initialRing={ring}
      initialChecklists={checklists}
      initialHabits={habits}
      initialMetrics={metrics}
      rating={MOCK_RATING}
    />
  );
}
