"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-5">
      <h1 className="text-2xl font-semibold text-ink">Sign in to Proof OS</h1>
      {sent ? (
        <p className="text-sm text-ink-muted">
          Check {email} for a sign-in link.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none"
          />
          <button
            type="submit"
            className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
          >
            Send magic link
          </button>
          {error && <p className="text-sm text-rating-down">{error}</p>}
        </form>
      )}
    </main>
  );
}
