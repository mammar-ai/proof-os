"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { exportAccountData, deleteAccount } from "@/lib/actions/account";
import { createClient } from "@/lib/supabase/client";

export function AccountDataSettings() {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  async function handleExport() {
    setExporting(true);
    const data = await exportAccountData();
    setExporting(false);
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `proof-os-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete() {
    if (confirmText !== "DELETE") return;
    setDeleting(true);
    const result = await deleteAccount();
    if (result.ok) {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.push("/login");
    }
    setDeleting(false);
  }

  return (
    <div className="glass flex flex-col gap-4 rounded-2xl p-4">
      <div className="text-xs uppercase tracking-wide text-ink-muted">Your data</div>
      <button onClick={handleExport} disabled={exporting} className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg">
        {exporting ? "Exporting…" : "Export everything (JSON)"}
      </button>
      <div className="flex flex-col gap-2">
        <label className="text-xs text-ink-muted">Type DELETE to permanently delete your account and all data</label>
        <input
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          className="glass rounded-xl px-4 py-2 text-sm text-ink outline-none"
        />
        <button
          onClick={handleDelete}
          disabled={confirmText !== "DELETE" || deleting}
          className="rounded-xl bg-rating-down py-2.5 text-sm font-medium text-bg disabled:opacity-40"
        >
          {deleting ? "Deleting…" : "Delete my account"}
        </button>
      </div>
    </div>
  );
}
