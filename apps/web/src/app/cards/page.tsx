import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listWeekCards } from "@/lib/actions/week-cards";
import { WeekCardWall } from "@/components/week-card-wall";

export default async function CardsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const cards = await listWeekCards();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Card Wall</h1>
      <WeekCardWall cards={cards} />
    </main>
  );
}
