import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listReceipts } from "@/lib/actions/receipts";
import { ReceiptsLedger } from "@/components/receipts-ledger";

export default async function ReceiptsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const receipts = await listReceipts();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Receipts</h1>
      <ReceiptsLedger receipts={receipts} />
    </main>
  );
}
