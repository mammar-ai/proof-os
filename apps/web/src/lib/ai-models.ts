// Single source of truth for the BYOK provider + model catalog, shared by the
// Settings screen and onboarding's Connect-your-AI step (previously each file
// carried its own copy of PROVIDER_DEFAULT_MODELS, which drifted out of date —
// the Google list here was verified live against the Generative Language API's
// ListModels endpoint, since hardcoded model names are exactly what went stale).
//
// The curated lists are a convenience, not a cage: the model picker always
// offers an "Other…" escape hatch so a user can type any model their key can
// reach (and `custom` endpoints are free-text only, since they serve arbitrary
// models). Keep the newest model first in each list — that ordering is what the
// UI shows and what `defaultModel` should generally track.

export type ProviderId = "anthropic" | "openai" | "google" | "openrouter" | "custom";

export interface ProviderMeta {
  label: string;
  /** Curated dropdown options, newest first. Empty = free-text only (custom endpoints). */
  models: string[];
  defaultModel: string;
}

/** Sentinel value used by the model picker's "type it manually" option. */
export const MODEL_OTHER = "__other__";

export const PROVIDERS: { id: ProviderId; label: string }[] = [
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
  { id: "google", label: "Google" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "custom", label: "Custom (OpenAI-compatible)" },
];

export const PROVIDER_MODELS: Record<ProviderId, ProviderMeta> = {
  anthropic: {
    label: "Anthropic",
    models: ["claude-opus-4-8", "claude-sonnet-5", "claude-haiku-4-5", "claude-fable-5"],
    defaultModel: "claude-sonnet-5",
  },
  openai: {
    label: "OpenAI",
    models: ["gpt-5", "gpt-5-mini", "gpt-4.1", "gpt-4o"],
    defaultModel: "gpt-5",
  },
  google: {
    // Verified live 2026-07-07 via ListModels — the Gemini 3.x family is current;
    // gemini-2.5-flash (the previous hardcoded default) is now a generation behind.
    label: "Google",
    models: [
      "gemini-3.5-flash",
      "gemini-3.1-pro-preview",
      "gemini-3.1-flash-lite",
      "gemini-3-pro-preview",
      "gemini-2.5-pro",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
      "gemini-flash-latest",
      "gemini-pro-latest",
    ],
    defaultModel: "gemini-3.5-flash",
  },
  openrouter: {
    label: "OpenRouter",
    models: [
      "anthropic/claude-sonnet-5",
      "anthropic/claude-opus-4-8",
      "openai/gpt-5",
      "google/gemini-3.5-flash",
    ],
    defaultModel: "anthropic/claude-sonnet-5",
  },
  custom: {
    label: "Custom (OpenAI-compatible)",
    models: [],
    defaultModel: "",
  },
};

export function defaultModelFor(provider: ProviderId): string {
  return PROVIDER_MODELS[provider].defaultModel;
}
