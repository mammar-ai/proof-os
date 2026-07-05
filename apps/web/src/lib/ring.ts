import { createClient } from "@/lib/supabase/server";

export interface RingToday {
  current: number;
  longest: number;
  todayQualified: boolean;
  freezesAvailable: number;
}

/** Server-only: calls apps/api, forwarding the signed-in user's access token. */
export async function fetchRingToday(): Promise<RingToday | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}/ring/today`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}
