import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listMetrics } from "@/lib/actions/metrics";
import { MetricsManager } from "@/components/metrics-manager";

export default async function MetricsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const metrics = await listMetrics();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Metrics</h1>
      <MetricsManager initial={metrics.filter((m) => !m.is_archived)} />
    </main>
  );
}
