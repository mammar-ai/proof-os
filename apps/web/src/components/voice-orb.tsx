"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";

/**
 * UI shell for the voice agent. Visually complete (idle pulse, listening
 * waveform, panel) but NOT wired to the Gemini Live API yet — that requires
 * a real WebSocket audio-streaming integration (mic capture, API key from
 * Settings, server-side proxy) that belongs to its own implementation pass.
 * Clicking it simulates a listening state; it does not call any model.
 */
export function VoiceOrb() {
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="glass fixed bottom-40 right-6 z-40 w-72 rounded-2xl p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-medium text-ink">Voice agent</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                preview · simulated
              </span>
            </div>

            <div className="flex h-12 items-center justify-center gap-1">
              {Array.from({ length: 9 }).map((_, i) => (
                <motion.span
                  key={i}
                  className="w-1 rounded-full gradient-accent"
                  animate={
                    listening
                      ? { height: [6, 22, 6], transition: { duration: 0.8 + (i % 3) * 0.15, repeat: Infinity, delay: i * 0.05 } }
                      : { height: 6 }
                  }
                />
              ))}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              {listening
                ? "Listening — talk through a decision, a weekly review, or add a task."
                : "Real-time audio via the Gemini Live API isn't wired up yet — this is the interaction shell for that milestone."}
            </p>

            <button
              type="button"
              onClick={() => setListening((v) => !v)}
              className="gradient-accent mt-3 w-full rounded-xl py-2 text-sm font-medium text-bg"
            >
              {listening ? "Stop" : "Simulate listening"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        whileTap={{ scale: 0.92 }}
        animate={{ scale: [1, 1.06, 1] }}
        transition={{ scale: { duration: 2.4, repeat: Infinity, ease: "easeInOut" } }}
        className="gradient-accent glow-teal fixed bottom-24 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full"
        aria-label="Open voice agent"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6 fill-none stroke-bg" strokeWidth={2}>
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0M12 17v4M9 21h6" strokeLinecap="round" />
        </svg>
      </motion.button>
    </>
  );
}
