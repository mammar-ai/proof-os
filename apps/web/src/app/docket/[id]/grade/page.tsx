import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDecisionForGrading, getCalibration } from "@/lib/actions/decisions";
import { GradingFlow } from "@/components/grading-flow";

export default async function GradeDecisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [decision, calibration] = await Promise.all([getDecisionForGrading(id), getCalibration()]);
  if (!decision) notFound();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <GradingFlow decision={decision} calibration={calibration} />
    </main>
  );
}
