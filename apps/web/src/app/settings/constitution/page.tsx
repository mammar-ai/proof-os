import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const LAWS = [
  "Nothing counts from opening or reading the app — only completed acts.",
  "Money can never buy a ring day, a freeze, or rating — ever.",
  'Self-reports pay nothing: grading yourself "bad" costs exactly nothing vs "good".',
  "Confidence % and expected outcome are immutable once sealed.",
  "Every celebratory moment carries a tappable receipt.",
  "Notifications only ever reference an artifact the user created.",
];

export default async function ConstitutionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">How the game can&apos;t lie to you</h1>
      <p className="text-sm text-ink-muted">Six laws. They bind the product, not you.</p>
      <div className="glass flex flex-col divide-y divide-ink-muted/15 rounded-2xl px-4">
        {LAWS.map((law, i) => (
          <div key={law} className="flex gap-3 py-3">
            <span className="tabular text-sm text-ink-muted">{i + 1}</span>
            <span className="text-sm text-ink">{law}</span>
          </div>
        ))}
      </div>
      <Link href="/settings" className="text-sm text-ink-muted underline">
        Back to Settings
      </Link>
    </main>
  );
}
