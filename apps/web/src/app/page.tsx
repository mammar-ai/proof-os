import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { fetchRingToday } from "@/lib/ring";
import { getChecklistRunsForDate } from "@/lib/actions/checklists";
import { getHabitsForDate } from "@/lib/actions/habits";
import { getMetricsForDate } from "@/lib/actions/metrics";
import { getRatingCurrent, getDocket } from "@/lib/actions/decisions";
import { evaluateReceipts } from "@/lib/actions/receipts";
import { TodayView } from "@/components/today-view";
import { ReceiptMoment } from "@/components/receipt-moment";
import { LandingPage } from "@/components/landing-page";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <LandingPage />;

  const { data: profile } = await supabase
    .from("users")
    .select("timezone, onboarding_completed_at")
    .eq("id", user.id)
    .single();
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const timezone = profile?.timezone ?? "UTC";
  const todayKey = todayKeyInTimezone(timezone);

  const [ring, checklists, habits, metrics, rating, docket, pendingReceipts] = await Promise.all([
    fetchRingToday(),
    getChecklistRunsForDate(todayKey),
    getHabitsForDate(todayKey),
    getMetricsForDate(todayKey),
    getRatingCurrent(),
    getDocket(),
    evaluateReceipts(),
  ]);

  return (
    <>
      <ReceiptMoment receipts={pendingReceipts} />
      <TodayView
        timezone={timezone}
        todayKey={todayKey}
        initialRing={ring}
        initialChecklists={checklists}
        initialHabits={habits}
        initialMetrics={metrics}
        rating={rating}
        docketCount={docket.length}
      />
    </>
  );
}
