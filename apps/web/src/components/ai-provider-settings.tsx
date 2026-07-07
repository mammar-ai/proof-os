"use client";

import { useState } from "react";
import { saveProviderConfig, removeProviderConfig, type ProviderConfigSummary } from "@/lib/actions/ai-provider";
import { PROVIDERS, defaultModelFor, type ProviderId } from "@/lib/ai-models";
import { Select } from "@/components/ui/select";
import { ModelPicker } from "@/components/ui/model-picker";

export function AiProviderSettings({ initial }: { initial: ProviderConfigSummary | null }) {
  const [config, setConfig] = useState(initial);
  const [provider, setProvider] = useState<ProviderId>(initial?.provider ?? "google");
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(initial?.model ?? defaultModelFor("google"));
  const [backgroundModel, setBackgroundModel] = useState(initial?.backgroundModel ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function onProviderChange(next: string) {
    const p = next as ProviderId;
    setProvider(p);
    setModel(defaultModelFor(p));
    setBackgroundModel("");
    if (p !== "custom") setBaseUrl("");
  }

  const canConnect = apiKey.trim().length > 0 && model.trim().length > 0 && (provider !== "custom" || baseUrl.trim().length > 0);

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
      <div className="text-sm font-medium text-ink">AI Provider</div>
      <p className="text-xs text-ink-muted">Proof OS runs on your own AI — your key, your provider, your data.</p>

      {config && (
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-ink">
          <span>
            {config.provider} · {config.model} · ····{config.keyLast4}
          </span>
          <button type="button" onClick={handleRemove} className="text-rating-down underline">
            Remove
          </button>
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-ink-muted">Provider</span>
        <Select
          ariaLabel="AI provider"
          value={provider}
          options={PROVIDERS.map((p) => ({ value: p.id, label: p.label }))}
          onChange={onProviderChange}
        />
      </label>

      {provider === "custom" && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ink-muted">Base URL</span>
          <input
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="e.g. http://localhost:11434/v1"
            className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:ring-2 focus:ring-accent-teal/50"
          />
        </label>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-ink-muted">API key</span>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="Paste your provider API key"
          autoComplete="off"
          className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:ring-2 focus:ring-accent-teal/50"
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-ink-muted">Model</span>
        <ModelPicker key={provider} provider={provider} value={model} onChange={setModel} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-ink-muted">Background model (optional, cheaper)</span>
        <ModelPicker
          key={`bg-${provider}`}
          provider={provider}
          value={backgroundModel}
          onChange={setBackgroundModel}
          allowNone
          placeholder="None"
        />
      </label>

      {error && <p className="text-sm text-rating-down">{error}</p>}

      <button
        type="button"
        onClick={handleSave}
        disabled={status === "saving" || !canConnect}
        className="gradient-accent glow-teal rounded-xl py-2.5 text-sm font-medium text-bg transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
      >
        {status === "saving" ? "Verifying…" : config ? "Update key" : "Connect"}
      </button>
      {!canConnect && status !== "saving" && (
        <p className="text-center text-xs text-ink-muted">
          {provider === "custom" && !baseUrl.trim()
            ? "Enter a base URL and API key to connect."
            : "Enter your API key to connect."}
        </p>
      )}
    </div>
  );
}
