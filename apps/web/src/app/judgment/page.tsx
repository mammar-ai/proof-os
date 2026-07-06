import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getRatingCurrent,
  getCalibration,
  getRatingHistory,
  getCalibrationUnlockProgress,
  getDomainBreakdown,
} from "@/lib/actions/decisions";
import { RatingBadge } from "@/components/rating-badge";
import { CalibrationCurve } from "@/components/calibration-curve";
import { BrierTrendline } from "@/components/brier-trendline";
import { DomainBreakdown } from "@/components/domain-breakdown";

export default async function JudgmentPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("unlocked_everything_at")
    .eq("id", user.id)
    .single();
  const unlockedEverything = !!profile?.unlocked_everything_at;

  const [rating, calibration, unlockProgress, history, domainBreakdown] = await Promise.all([
    getRatingCurrent(),
    getCalibration(),
    getCalibrationUnlockProgress(),
    getRatingHistory(),
    getDomainBreakdown(),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Judgment Rating</h1>
      {rating && <RatingBadge value={rating.rating} tier={rating.tier} provisional={rating.isProvisional} />}
      <CalibrationCurve
        buckets={calibration}
        gradedCount={unlockProgress.count}
        unlockedEverything={unlockedEverything}
      />
      <BrierTrendline history={history} unlockedEverything={unlockedEverything} />
      <DomainBreakdown
        gradedCount={rating?.gradedCount ?? 0}
        unlockedEverything={unlockedEverything}
        breakdown={domainBreakdown}
      />
    </main>
  );
}
