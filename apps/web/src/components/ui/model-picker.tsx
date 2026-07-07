"use client";

import { useState } from "react";
import { MODEL_OTHER, PROVIDER_MODELS, type ProviderId } from "@/lib/ai-models";
import { Select, type SelectOption } from "./select";

// Provider-aware model selector: a dropdown of that provider's known models
// instead of a raw text box. Includes an "Other…" option that reveals a text
// input, so any model the user's key can reach is still typeable — and `custom`
// endpoints (no curated list) fall straight through to free text.
//
// Mount with `key={provider}` in the parent so switching providers remounts
// this and re-derives its custom/list mode cleanly from the new default model.
export function ModelPicker({
  provider,
  value,
  onChange,
  allowNone = false,
  placeholder = "Model",
}: {
  provider: ProviderId;
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
  placeholder?: string;
}) {
  const models = PROVIDER_MODELS[provider].models;

  // No curated list (custom endpoint): arbitrary model, free text only.
  if (models.length === 0) {
    return <ModelTextInput value={value} onChange={onChange} placeholder={placeholder} />;
  }

  const inList = models.includes(value) || (allowNone && value === "");
  const [other, setOther] = useState(!inList);

  const options: SelectOption[] = [
    ...(allowNone ? [{ value: "", label: "None" }] : []),
    ...models.map((m) => ({ value: m, label: m })),
    { value: MODEL_OTHER, label: "Other…" },
  ];

  return (
    <div className="flex flex-col gap-2">
      <Select
        ariaLabel={placeholder}
        placeholder={placeholder}
        value={other ? MODEL_OTHER : value}
        options={options}
        onChange={(v) => {
          if (v === MODEL_OTHER) {
            setOther(true);
            onChange("");
          } else {
            setOther(false);
            onChange(v);
          }
        }}
      />
      {other && (
        <ModelTextInput value={value} onChange={onChange} placeholder="Model name" autoFocus />
      )}
    </div>
  );
}

function ModelTextInput({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  return (
    <input
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none transition placeholder:text-ink-muted focus:ring-2 focus:ring-accent-teal/50"
    />
  );
}
