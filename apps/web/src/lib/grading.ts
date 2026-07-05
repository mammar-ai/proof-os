"use server";

import { createClient } from "@/lib/supabase/server";

export interface GradeResult {
  reviewId: string;
  ratingBefore: number;
  ratingAfter: number;
  delta: number;
  isProvisional: boolean;
  gradedCount: number;
}

export interface GradeInput {
  actualOutcome: string;
  outcomeScore: 0 | 0.5 | 1;
  wasGoodDecision: boolean | null;
  lesson: string | null;
}

async function callGradingEndpoint(path: string, input: GradeInput): Promise<GradeResult | { error: string }> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { error: "Not signed in." };

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { error: body.message ?? `Request failed (${res.status})` };
  }
  return res.json();
}

export async function submitGrade(decisionId: string, input: GradeInput) {
  return callGradingEndpoint(`/decisions/${decisionId}/grade`, input);
}

export async function submitGradeRevision(decisionId: string, input: GradeInput) {
  return callGradingEndpoint(`/decisions/${decisionId}/grade/revise`, input);
}
