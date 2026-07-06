"use client";

import Link from "next/link";
import { motion } from "motion/react";

const EASE_SPRING = [0.34, 1.2, 0.64, 1] as const;
const EASE_STANDARD = [0.33, 0, 0.2, 1] as const;

const CONCEPTS = [
  {
    title: "The Ring",
    body: "One daily ring, closed by any real act — a checklist run, a habit logged, a metric entered. Never by opening the app.",
  },
  {
    title: "The Docket",
    body: "Decisions you sealed come back due for grading, confidence blurred until you commit to a verdict — blind, against your own stated odds.",
  },
  {
    title: "Judgment Rating",
    body: "A Brier-anchored rating that only moves when an outcome actually lands. Never social, never for sale.",
  },
];

const LAWS = [
  "Nothing counts from opening or reading the app — only completed acts.",
  "Money can never buy a ring day, a freeze, or your rating.",
  "Grading yourself honestly never costs you anything.",
];

export function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-16 px-5 pb-24 pt-20">
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE_SPRING }}
        className="flex flex-col gap-5 text-center"
      >
        <div className="text-xs uppercase tracking-[0.3em] text-ink-muted">Proof OS</div>
        <h1 className="gradient-text text-4xl font-semibold leading-tight">
          Evidence over affirmations.
        </h1>
        <p className="text-sm text-ink-muted">
          Log your decisions before you know how they turn out. Get pulled back to grade
          yourself later — blind, against your own stated confidence. Build a calibration
          record no journal or habit app can give you.
        </p>
        <Link
          href="/login"
          className="gradient-accent glow-teal mx-auto rounded-xl px-8 py-3 text-sm font-medium text-bg"
        >
          Sign in
        </Link>
      </motion.section>

      <section className="flex flex-col gap-4">
        {CONCEPTS.map((c, i) => (
          <motion.div
            key={c.title}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.5, ease: EASE_STANDARD, delay: i * 0.08 }}
            className="glass rounded-2xl p-5"
          >
            <h2 className="text-sm font-semibold text-ink">{c.title}</h2>
            <p className="mt-2 text-sm text-ink-muted">{c.body}</p>
          </motion.div>
        ))}
      </section>

      <motion.section
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.5, ease: EASE_STANDARD }}
        className="glass flex flex-col gap-3 rounded-2xl p-5"
      >
        <div className="text-xs uppercase tracking-wide text-ink-muted">
          The Integrity Constitution
        </div>
        <ul className="flex flex-col gap-2 text-sm text-ink-muted">
          {LAWS.map((law) => (
            <li key={law} className="flex gap-2">
              <span className="text-accent-teal">—</span>
              <span>{law}</span>
            </li>
          ))}
        </ul>
      </motion.section>

      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="flex justify-center"
      >
        <Link
          href="/login"
          className="gradient-accent rounded-xl px-8 py-3 text-sm font-medium text-bg"
        >
          Start your first Verdict Zero
        </Link>
      </motion.div>
    </main>
  );
}
