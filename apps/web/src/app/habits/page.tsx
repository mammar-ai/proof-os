import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listHabits } from "@/lib/actions/habits";
import { HabitsManager } from "@/components/habits-manager";

export default async function HabitsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const habits = await listHabits();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Habits</h1>
      <HabitsManager initial={habits.filter((h) => !h.is_archived)} />
    </main>
  );
}
