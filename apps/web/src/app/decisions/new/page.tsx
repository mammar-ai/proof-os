import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRatingCurrent } from "@/lib/actions/decisions";
import { DecisionCaptureForm } from "@/components/decision-capture-form";

export default async function NewDecisionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const rating = await getRatingCurrent();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Seal a decision</h1>
      <DecisionCaptureForm rating={rating} />
    </main>
  );
}
