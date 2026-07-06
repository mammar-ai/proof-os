"use client";

import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setSubmitting(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="relative mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 bg-[radial-gradient(60%_60%_at_50%_0%,rgba(22,224,180,0.18),transparent)]"
      />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.34, 1.2, 0.64, 1] }}
        className="flex flex-col gap-2 text-center"
      >
        <div className="text-xs uppercase tracking-[0.3em] text-ink-muted">Proof OS</div>
        <h1 className="gradient-text text-3xl font-semibold">Sign in</h1>
        <p className="text-sm text-ink-muted">Evidence over affirmations.</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1, ease: [0.34, 1.2, 0.64, 1] }}
      >
        {sent ? (
          <div className="glass flex flex-col items-center gap-2 rounded-2xl p-6 text-center">
            <div className="text-2xl">✓</div>
            <p className="text-sm text-ink-muted">
              Check <span className="text-ink">{email}</span> for a sign-in link.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none focus:ring-2 focus:ring-accent-teal/60"
            />
            <motion.button
              type="submit"
              disabled={submitting}
              whileTap={{ scale: 0.97 }}
              className="gradient-accent glow-teal rounded-xl py-3 text-sm font-medium text-bg disabled:opacity-60"
            >
              {submitting ? "Sending…" : "Send magic link"}
            </motion.button>
            {error && <p className="text-sm text-rating-down">{error}</p>}
          </form>
        )}
      </motion.div>
    </main>
  );
}
