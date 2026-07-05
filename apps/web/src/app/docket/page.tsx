import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getDocket } from "@/lib/actions/decisions";
import { DocketList } from "@/components/docket-list";

export default async function DocketPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const cards = await getDocket();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">The Docket</h1>
      <DocketList cards={cards} />
    </main>
  );
}
