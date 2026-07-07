"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";

export interface SelectOption {
  value: string;
  label: string;
}

interface Position {
  left: number;
  width: number;
  openUp: boolean;
  /** distance from viewport top (open-down) */
  top: number;
  /** distance from viewport bottom (open-up) */
  bottom: number;
  maxHeight: number;
}

// A styled, theme-aware dropdown to replace the native <select>, whose option
// list can't be styled to match the dark WOW-factor house style.
//
// The list is rendered through a portal to <body> with position:fixed, NOT as an
// absolutely-positioned child. That's deliberate: the surrounding `.glass` cards
// use backdrop-filter, which creates a stacking context that traps a child's
// z-index — so an in-card dropdown gets painted *under* later sibling cards no
// matter how high its z-index (exactly the clipping seen on the Settings screen).
// A body-level portal escapes every ancestor stacking context and clip. We track
// the trigger's viewport rect, flip above when there's more room up top, cap the
// height to the available space (so it always scrolls rather than overflowing the
// viewport), and reposition on scroll/resize.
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
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<Position | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;

    function reposition() {
      const el = triggerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const gap = 6;
      const desired = 288; // ~ max menu height
      const spaceBelow = window.innerHeight - r.bottom - gap;
      const spaceAbove = r.top - gap;
      const openUp = spaceBelow < Math.min(desired, 200) && spaceAbove > spaceBelow;
      const maxHeight = Math.max(120, Math.min(desired, (openUp ? spaceAbove : spaceBelow)));
      setPos({
        left: r.left,
        width: r.width,
        openUp,
        top: r.bottom + gap,
        bottom: window.innerHeight - r.top + gap,
        maxHeight,
      });
    }

    reposition();

    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || listRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    // capture:true so scrolls inside any scrollable ancestor also reposition us.
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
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

      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.div
                ref={listRef}
                id={listId}
                role="listbox"
                aria-label={ariaLabel}
                initial={{ opacity: 0, y: pos.openUp ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.openUp ? 6 : -6, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.34, 1.2, 0.64, 1] }}
                style={{
                  position: "fixed",
                  left: pos.left,
                  width: pos.width,
                  maxHeight: pos.maxHeight,
                  ...(pos.openUp ? { bottom: pos.bottom } : { top: pos.top }),
                }}
                className="z-[200] flex flex-col overflow-auto overscroll-contain rounded-xl border border-white/10 bg-bg-elevated p-1 shadow-2xl shadow-black/50"
              >
                {options.map((o) => {
                  const active = o.value === value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(o.value);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                        active ? "bg-accent-teal/15 text-ink" : "text-ink-muted hover:bg-white/5 hover:text-ink"
                      }`}
                    >
                      <span className="truncate">{o.label}</span>
                      {active && (
                        <span className="shrink-0 text-accent-teal" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
