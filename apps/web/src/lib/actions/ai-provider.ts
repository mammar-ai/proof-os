"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface ProviderConfigSummary {
  id: string;
  provider: "anthropic" | "openai" | "google" | "openrouter" | "custom";
  baseUrl: string | null;
  keyLast4: string | null;
  model: string;
  backgroundModel: string | null;
  verifiedAt: string | null;
}

export async function getProviderConfig(): Promise<ProviderConfigSummary | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("ai_provider_configs")
    .select("id, provider, base_url, key_last4, model, background_model, verified_at")
    .eq("user_id", user.id)
    .eq("is_default", true)
    .maybeSingle();
  if (!data) return null;

  return {
    id: data.id,
    provider: data.provider,
    baseUrl: data.base_url,
    keyLast4: data.key_last4,
    model: data.model,
    backgroundModel: data.background_model,
    verifiedAt: data.verified_at,
  };
}

export async function saveProviderConfig(input: {
  provider: "anthropic" | "openai" | "google" | "openrouter" | "custom";
  baseUrl: string | null;
  apiKey: string;
  model: string;
  backgroundModel: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { ok: false, error: "Not signed in." };

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}/ai/provider-config`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { ok: false, error: body.message ?? `Request failed (${res.status})` };
  }
  revalidatePath("/settings");
  revalidatePath("/checklists");
  return { ok: true };
}

export async function removeProviderConfig(): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { ok: false, error: "Not signed in." };

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  const res = await fetch(`${apiUrl}/ai/provider-config`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (!res.ok) return { ok: false, error: `Request failed (${res.status})` };

  revalidatePath("/settings");
  revalidatePath("/checklists");
  return { ok: true };
}
