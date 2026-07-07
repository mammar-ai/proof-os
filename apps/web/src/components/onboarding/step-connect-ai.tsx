"use client";

import { useState } from "react";
import { saveProviderConfig } from "@/lib/actions/ai-provider";
import { PROVIDERS, defaultModelFor, type ProviderId } from "@/lib/ai-models";
import { Select } from "@/components/ui/select";
import { ModelPicker } from "@/components/ui/model-picker";

export function StepConnectAi({ onDone }: { onDone: (connected: boolean) => void }) {
  const [provider, setProvider] = useState<ProviderId>("google");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(defaultModelFor("google"));
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function onProviderChange(next: string) {
    const p = next as ProviderId;
    setProvider(p);
    setModel(defaultModelFor(p));
    if (p !== "custom") setBaseUrl("");
  }

  const canConnect = apiKey.trim().length > 0 && model.trim().length > 0 && (provider !== "custom" || baseUrl.trim().length > 0);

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
      <p className="text-sm text-ink-muted">Proof OS runs on your own AI — your key, your provider, your data.</p>

      <div className="glass flex flex-col gap-3 rounded-2xl p-4">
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

        {error && <p className="text-sm text-rating-down">{error}</p>}

        <button
          type="button"
          onClick={handleConnect}
          disabled={status === "saving" || !canConnect}
          className="gradient-accent glow-teal rounded-xl py-2.5 text-sm font-medium text-bg transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
        >
          {status === "saving" ? "Verifying…" : "Verify and connect"}
        </button>
      </div>

      <button type="button" onClick={() => onDone(false)} className="text-sm text-ink-muted underline">
        Skip — I&apos;ll use the form version of every AI step
      </button>
    </div>
  );
}
