import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getRatingCurrent } from "@/lib/actions/decisions";
import { getProviderConfig } from "@/lib/actions/ai-provider";
import { DecisionCaptureInterview } from "@/components/decision-capture-interview";

export default async function NewDecisionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [rating, providerConfig] = await Promise.all([getRatingCurrent(), getProviderConfig()]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Seal a decision</h1>
      <DecisionCaptureInterview rating={rating} hasProviderConfig={providerConfig !== null} />
    </main>
  );
}
