"use server";

import { createClient } from "@/lib/supabase/server";

export interface ReceiptView {
  id: string;
  kind: string;
  headline: string;
  mathDetail: string | null;
  firedAt: string;
  acknowledgedAt: string | null;
}

async function callReceiptsEndpoint(path: string, method: "GET" | "POST" = "GET") {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}

/** Evaluates for new milestones and returns any that just fired -- call once per Today-page load. */
export async function evaluateReceipts(): Promise<ReceiptView[]> {
  const result = await callReceiptsEndpoint("/receipts/evaluate");
  return result ?? [];
}

export async function listReceipts(): Promise<ReceiptView[]> {
  const result = await callReceiptsEndpoint("/receipts");
  return result ?? [];
}

export async function acknowledgeReceipt(id: string): Promise<boolean> {
  try {
    const result = await callReceiptsEndpoint(`/receipts/${id}/acknowledge`, "POST");
    return result !== null;
  } catch {
    return false;
  }
}
