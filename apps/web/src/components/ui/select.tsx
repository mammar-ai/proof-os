"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

export interface SelectOption {
  value: string;
  label: string;
}

// A styled, theme-aware dropdown to replace the native <select>, whose option
// list can't be styled to match the dark WOW-factor house style (it rendered as
// a grey OS-default popup). Button + animated listbox; closes on outside-click
// or Escape. Kept intentionally lightweight — no external combobox dependency,
// same minimal-new-dependency bias as the rest of the app.
export function Select({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Select…",
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="glass flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3 text-left text-sm text-ink transition hover:border-accent-teal/40 focus:outline-none focus:ring-2 focus:ring-accent-teal/50"
      >
        <span className={selected ? "text-ink" : "text-ink-muted"}>{selected?.label ?? placeholder}</span>
        <motion.svg
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="shrink-0 text-ink-muted"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </motion.svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.34, 1.2, 0.64, 1] }}
            className="absolute z-30 mt-1.5 max-h-64 w-full overflow-auto rounded-xl border border-white/10 bg-bg-elevated p-1 shadow-2xl shadow-black/40"
          >
            {options.map((o) => {
              const active = o.value === value;
              return (
                <li key={o.value} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                      active
                        ? "bg-accent-teal/15 text-ink"
                        : "text-ink-muted hover:bg-white/5 hover:text-ink"
                    }`}
                  >
                    <span className="truncate">{o.label}</span>
                    {active && (
                      <span className="shrink-0 text-accent-teal" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
