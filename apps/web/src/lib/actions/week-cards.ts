"use server";

import { createClient } from "@/lib/supabase/server";

export interface WeekCardView {
  id: string;
  weekStartDate: string;
  evidence: { promises_kept: number; promises_total: number; decisions_graded: number; checklist_runs_completed: number };
  receiptQuote: string | null;
  identitySentence: string | null;
  variant: "standard" | "hard_week";
}

export async function listWeekCards(): Promise<WeekCardView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("week_cards")
    .select("id, week_start_date, evidence, receipt_quote, identity_sentence, variant")
    .eq("user_id", user.id)
    .order("week_start_date", { ascending: false });

  return (data ?? []).map((c) => ({
    id: c.id,
    weekStartDate: c.week_start_date,
    evidence: c.evidence,
    receiptQuote: c.receipt_quote,
    identitySentence: c.identity_sentence,
    variant: c.variant,
  }));
}
