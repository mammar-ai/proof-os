import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProviderConfig } from "@/lib/actions/ai-provider";
import { WeeklyReviewInterview } from "@/components/weekly-review-interview";

export default async function WeeklyReviewPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const providerConfig = await getProviderConfig();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Weekly Review</h1>
      <WeeklyReviewInterview hasProviderConfig={providerConfig !== null} />
    </main>
  );
}
