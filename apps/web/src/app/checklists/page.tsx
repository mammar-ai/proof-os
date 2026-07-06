import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listChecklists, listChecklistTemplates } from "@/lib/actions/checklists";
import { getProviderConfig } from "@/lib/actions/ai-provider";
import { ChecklistsManager } from "@/components/checklists-manager";

export default async function ChecklistsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [checklists, templates, providerConfig] = await Promise.all([
    listChecklists(),
    listChecklistTemplates(),
    getProviderConfig(),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Checklists</h1>
      <ChecklistsManager
        initial={checklists.filter((c) => !c.is_archived)}
        templates={templates}
        hasProviderConfig={providerConfig !== null}
      />
    </main>
  );
}
