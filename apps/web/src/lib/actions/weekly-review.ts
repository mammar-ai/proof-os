"use server";

import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";

async function apiFetch(path: string, body?: unknown): Promise<Response | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  return fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/**
 * Adds (or subtracts) whole calendar days to a YYYY-MM-DD key via a
 * UTC-anchored Date, so it can never be thrown off by DST or by the server's
 * own local timezone. Deliberately duplicated here rather than shared with
 * apps/api's date-window.ts -- the two apps don't share a runtime (CLAUDE.md's
 * dates convention), and apps/web's day.ts intentionally stays minimal.
 */
function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Monday of the current week, computed in the user's timezone. */
function weekStartInTimezone(timezone: string): string {
  const today = todayKeyInTimezone(timezone);
  const isoWeekday = new Date(today).getUTCDay() || 7; // 1=Mon..7=Sun; a date-only key parses as UTC midnight
  return addDays(today, -(isoWeekday - 1));
}

/** The user's stored timezone (users.timezone) -- this project's canonical source of truth for day boundaries. */
async function userTimezone(): Promise<string> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "UTC";
  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  return profile?.timezone ?? "UTC";
}

export async function startWeeklyReviewInterview(): Promise<{ sessionId?: string; error?: string }> {
  const res = await apiFetch("/ai/weekly-review/start");
  if (!res || !res.ok) return { error: "Could not start" };
  return res.json();
}

export async function sendWeeklyReviewTurn(sessionId: string, message: string): Promise<{ reply?: string; done?: boolean; error?: string }> {
  const res = await apiFetch(`/ai/weekly-review/${sessionId}/turn`, { message });
  if (!res || !res.ok) return { error: "Request failed" };
  return res.json();
}

export interface WeeklyReviewDraft {
  wins: string[];
  promises_kept: string[];
  promises_broken: string[];
  top_3_next_week: string[];
  saying_no_to?: string;
  drained_by?: string;
  energized_by?: string;
  identity_sentence: string | null;
  identity_citations: unknown[];
}

export async function completeWeeklyReviewInterview(sessionId: string): Promise<{ ok: boolean; draft?: WeeklyReviewDraft; error?: string }> {
  // The API's manifest builder computes the reviewed week in the user's
  // timezone, so send the user's STORED timezone -- never the server's local
  // one (Intl.DateTimeFormat().resolvedOptions().timeZone on a server is the
  // server's zone, which has produced off-by-a-day bugs in this project twice).
  const timezone = await userTimezone();
  const res = await apiFetch(`/ai/weekly-review/${sessionId}/complete`, { timezone });
  if (!res || !res.ok) return { ok: false, error: "Request failed" };
  const body = await res.json();
  if (!body.ok) return { ok: false, error: body.message };
  return { ok: true, draft: body.draft };
}

export async function saveWeeklyReview(input: {
  sessionId: string | null;
  wins: string[];
  promisesKept: string[];
  promisesBroken: string[];
  top3NextWeek: string[];
  sayingNoTo: string;
  drainedBy: string;
  energizedBy: string;
  identitySentence: string | null;
  identityCitations: unknown[];
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  // week_start_date is DATE and, per schema, is Monday of the reviewed week in
  // the USER'S timezone -- computed from users.timezone, never server-local
  // Date arithmetic (this machine is UTC+5:30; new Date().toISOString() would
  // land on the wrong calendar date near midnight).
  const weekStartDate = weekStartInTimezone(timezone);

  const { error } = await supabase.from("weekly_reviews").upsert(
    {
      user_id: user.id,
      week_start_date: weekStartDate,
      wins: input.wins,
      promises_kept: input.promisesKept,
      promises_broken: input.promisesBroken,
      top_3_next_week: input.top3NextWeek,
      saying_no_to: input.sayingNoTo || null,
      drained_by: input.drainedBy || null,
      energized_by: input.energizedBy || null,
      identity_sentence: input.identitySentence,
      identity_citations: input.identityCitations,
      ai_session_id: input.sessionId,
    },
    { onConflict: "user_id,week_start_date" },
  );
  if (error) return { ok: false, error: error.message };

  return { ok: true };
}
