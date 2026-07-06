"use server";

import { createClient } from "@/lib/supabase/server";

async function apiFetch(path: string, method: "GET" | "DELETE"): Promise<Response | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  return fetch(`${apiUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
}

export async function exportAccountData(): Promise<Record<string, unknown[]> | null> {
  const res = await apiFetch("/account/export", "GET");
  if (!res || !res.ok) return null;
  return res.json();
}

export async function deleteDecisionEntry(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`/account/decisions/${id}`, "DELETE");
  return { ok: !!res && res.ok };
}

export async function deleteAccount(): Promise<{ ok: boolean }> {
  const res = await apiFetch("/account/me", "DELETE");
  return { ok: !!res && res.ok };
}
