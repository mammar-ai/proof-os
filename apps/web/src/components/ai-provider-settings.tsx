"use client";

import { useState } from "react";
import { saveProviderConfig, removeProviderConfig, type ProviderConfigSummary } from "@/lib/actions/ai-provider";

const PROVIDER_DEFAULT_MODELS: Record<string, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5",
  google: "gemini-2.5-flash",
  openrouter: "anthropic/claude-sonnet-5",
  custom: "",
};

export function AiProviderSettings({ initial }: { initial: ProviderConfigSummary | null }) {
  const [config, setConfig] = useState(initial);
  const [provider, setProvider] = useState<ProviderConfigSummary["provider"]>(initial?.provider ?? "google");
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(initial?.model ?? PROVIDER_DEFAULT_MODELS.google);
  const [backgroundModel, setBackgroundModel] = useState(initial?.backgroundModel ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setStatus("saving");
    setError(null);
    const result = await saveProviderConfig({
      provider,
      baseUrl: provider === "custom" ? baseUrl.trim() : null,
      apiKey,
      model: model.trim(),
      backgroundModel: backgroundModel.trim() || null,
    });
    if (!result.ok) {
      setStatus("error");
      setError(result.error ?? "Could not verify this key.");
      return;
    }
    setStatus("idle");
    setApiKey("");
    setConfig({
      id: "saved",
      provider,
      baseUrl: provider === "custom" ? baseUrl.trim() : null,
      keyLast4: apiKey.slice(-4),
      model: model.trim(),
      backgroundModel: backgroundModel.trim() || null,
      verifiedAt: new Date().toISOString(),
    });
  }

  async function handleRemove() {
    await removeProviderConfig();
    setConfig(null);
  }

  return (
    <div className="glass flex flex-col gap-3 rounded-2xl p-5">
      <div className="text-sm text-ink-muted">AI Provider</div>
      <p className="text-xs text-ink-muted">
        Proof OS runs on your own AI — your key, your provider, your data.
      </p>

      {config && (
        <div className="flex items-center justify-between rounded-xl bg-ink-muted/10 px-3 py-2 text-xs text-ink">
          <span>
            {config.provider} · {config.model} · ····{config.keyLast4}
          </span>
          <button onClick={handleRemove} className="text-rating-down underline">
            Remove
          </button>
        </div>
      )}

      <select
        value={provider}
        onChange={(e) => {
          const p = e.target.value as ProviderConfigSummary["provider"];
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
          placeholder="Base URL, e.g. http://localhost:11434/v1"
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

      <input
        value={backgroundModel}
        onChange={(e) => setBackgroundModel(e.target.value)}
        placeholder="Background model (optional, cheaper)"
        className="bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
      />

      {error && <p className="text-sm text-rating-down">{error}</p>}

      <button
        onClick={handleSave}
        disabled={status === "saving" || !apiKey}
        className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
      >
        {status === "saving" ? "Verifying…" : "Connect"}
      </button>
    </div>
  );
}
