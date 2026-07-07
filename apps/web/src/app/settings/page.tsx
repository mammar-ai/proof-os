import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SettingsForm } from "@/components/settings-form";
import { SyncTimezone } from "@/components/sync-timezone";
import { AiProviderSettings } from "@/components/ai-provider-settings";
import { getProviderConfig } from "@/lib/actions/ai-provider";
import { UnlocksSettings } from "@/components/unlocks-settings";
import { getUnlockedEverything } from "@/lib/actions/unlocks";
import { AccountDataSettings } from "@/components/account-data-settings";
import { PushOptIn } from "@/components/push-opt-in";
import { getVapidPublicKey } from "@/lib/actions/push-subscription";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: settings } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", user.id)
    .single();
  const providerConfig = await getProviderConfig();
  const unlockedEverything = await getUnlockedEverything();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Settings</h1>
      <SyncTimezone />
      <SettingsForm initial={settings} />
      <AiProviderSettings initial={providerConfig} />
      <UnlocksSettings initiallyUnlocked={unlockedEverything} />
      <PushOptIn vapidPublicKey={await getVapidPublicKey()} />
      <AccountDataSettings />
      <Link href="/settings/constitution" className="text-sm text-ink-muted underline">
        The Integrity Constitution
      </Link>
    </main>
  );
}
