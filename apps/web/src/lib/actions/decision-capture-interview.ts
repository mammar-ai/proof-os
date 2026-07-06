"use server";

import { createClient } from "@/lib/supabase/server";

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

export async function startDecisionCaptureInterview(): Promise<{ sessionId?: string; error?: string }> {
  const res = await apiFetch("/ai/decision-capture/start");
  if (!res || !res.ok) return { error: "Could not start" };
  return res.json();
}

export async function sendDecisionCaptureTurn(sessionId: string, message: string): Promise<{ reply?: string; done?: boolean; error?: string }> {
  const res = await apiFetch(`/ai/decision-capture/${sessionId}/turn`, { message });
  if (!res || !res.ok) return { error: "Request failed" };
  return res.json();
}

export interface DecisionCaptureDraft {
  decision_summary: string;
  context?: string;
  chosen_option: string;
  chosen_rationale?: string;
  expected_outcome: string;
  confidence_pct: number;
  key_assumptions?: string;
  tripwire?: string;
  review_due_date: string;
}

export async function completeDecisionCaptureInterview(sessionId: string): Promise<{ ok: boolean; draft?: DecisionCaptureDraft; error?: string }> {
  const res = await apiFetch(`/ai/decision-capture/${sessionId}/complete`);
  if (!res || !res.ok) return { ok: false, error: "Request failed" };
  const body = await res.json();
  if (!body.ok) return { ok: false, error: body.message };
  return { ok: true, draft: body.draft };
}
