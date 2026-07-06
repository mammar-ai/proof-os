"use client";

import { useState } from "react";
import { saveProviderConfig } from "@/lib/actions/ai-provider";

const PROVIDER_DEFAULT_MODELS: Record<string, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5",
  google: "gemini-2.5-flash",
  openrouter: "anthropic/claude-sonnet-5",
  custom: "",
};

export function StepConnectAi({ onDone }: { onDone: (connected: boolean) => void }) {
  const [provider, setProvider] = useState<"anthropic" | "openai" | "google" | "openrouter" | "custom">(
    "google",
  );
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(PROVIDER_DEFAULT_MODELS.google);
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleConnect() {
    setStatus("saving");
    setError(null);
    const result = await saveProviderConfig({
      provider,
      baseUrl: provider === "custom" ? baseUrl.trim() : null,
      apiKey,
      model: model.trim(),
      backgroundModel: null,
    });
    if (!result.ok) {
      setStatus("error");
      setError(result.error ?? "Could not verify this key.");
      return;
    }
    onDone(true);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">Whose AI runs this?</h1>
      <p className="text-sm text-ink-muted">
        Proof OS runs on your own AI — your key, your provider, your data.
      </p>

      <div className="glass flex flex-col gap-3 rounded-2xl p-4">
        <select
          value={provider}
          onChange={(e) => {
            const p = e.target.value as typeof provider;
            setProvider(p);
            setModel(PROVIDER_DEFAULT_MODELS[p]);
          }}
          className="bg-transparent text-sm text-ink outline-none"
        >
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI</option>
          <option value="google">Google</option>
          <option value="openrouter">OpenRouter</option>
          <option value="custom">Custom (OpenAI-compatible)</option>
        </select>
        {provider === "custom" && (
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="Base URL"
            className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        )}
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="API key"
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Model"
          className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
        />
        {error && <p className="text-sm text-rating-down">{error}</p>}
        <button
          onClick={handleConnect}
          disabled={status === "saving" || !apiKey}
          className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
        >
          {status === "saving" ? "Verifying…" : "Verify and connect"}
        </button>
      </div>

      <button onClick={() => onDone(false)} className="text-sm text-ink-muted underline">
        Skip — I'll use the form version of every AI step
      </button>
    </div>
  );
}
