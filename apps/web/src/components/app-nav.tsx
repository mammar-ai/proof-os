"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";

// Global bottom navigation for the authenticated app. Mounted once in the root
// layout (only when signed in), so every page is one tap from the others — the
// app previously had no cross-page navigation at all, each screen was an island.
//
// Five primary destinations map to the daily loop (Today → log evidence → grade
// the Docket → check the Rating); everything secondary lives in a "More" sheet so
// the bar stays uncluttered on mobile. Hidden on the pre-auth / full-screen flows
// (login, onboarding, the auth callback) where a nav bar would be noise.

const HIDDEN_PREFIXES = ["/login", "/onboarding", "/auth"];

const PRIMARY = [
  { href: "/", label: "Today", match: (p: string) => p === "/", Icon: IconRing },
  { href: "/docket", label: "Docket", match: (p: string) => p.startsWith("/docket"), Icon: IconGavel },
  { href: "/checklists", label: "Log", match: (p: string) => p.startsWith("/checklists"), Icon: IconList },
  { href: "/judgment", label: "Rating", match: (p: string) => p.startsWith("/judgment"), Icon: IconChart },
];

const MORE = [
  { href: "/habits", label: "Habits" },
  { href: "/metrics", label: "Metrics" },
  { href: "/receipts", label: "Receipts" },
  { href: "/cards", label: "Week Cards" },
  { href: "/weekly-review", label: "Weekly Review" },
  { href: "/decisions/new", label: "New Decision" },
  { href: "/settings", label: "Settings" },
  { href: "/settings/constitution", label: "Integrity Constitution" },
];

export function AppNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  if (HIDDEN_PREFIXES.some((h) => pathname === h || pathname.startsWith(`${h}/`))) return null;

  const moreActive = MORE.some((m) => pathname === m.href || pathname.startsWith(`${m.href}/`));

  return (
    <>
      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoreOpen(false)}
              className="fixed inset-0 z-40 bg-black/50"
            />
            <motion.div
              key="sheet"
              initial={{ y: "110%" }}
              animate={{ y: 0 }}
              exit={{ y: "110%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="glass fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md rounded-t-3xl border-t border-white/10 p-4 pb-8"
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
              <div className="grid grid-cols-2 gap-2">
                {MORE.map((m) => {
                  const active = pathname === m.href || pathname.startsWith(`${m.href}/`);
                  return (
                    <Link
                      key={m.href}
                      href={m.href}
                      onClick={() => setMoreOpen(false)}
                      className={`rounded-xl px-4 py-3 text-sm transition ${
                        active ? "bg-accent-teal/15 text-ink" : "bg-white/5 text-ink-muted hover:text-ink"
                      }`}
                    >
                      {m.label}
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <nav className="fixed inset-x-0 bottom-0 z-40" aria-label="Primary">
        <div className="mx-auto flex max-w-md items-stretch justify-around border-t border-white/10 bg-bg/80 px-2 py-2 backdrop-blur-xl">
          {PRIMARY.map((t) => {
            const active = t.match(pathname);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-1 flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-medium transition ${
                  active ? "text-accent-teal" : "text-ink-muted hover:text-ink"
                }`}
              >
                <t.Icon />
                {t.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            className={`flex flex-1 flex-col items-center gap-1 rounded-lg py-1.5 text-[10px] font-medium transition ${
              moreActive || moreOpen ? "text-accent-teal" : "text-ink-muted hover:text-ink"
            }`}
          >
            <IconMore />
            More
          </button>
        </div>
      </nav>
    </>
  );
}

const iconProps = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function IconRing() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.2" />
    </svg>
  );
}

function IconGavel() {
  return (
    <svg {...iconProps}>
      <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
      <path d="M9 3.5h6v2.5H9zM8.5 12l2.2 2.2 4.3-4.3" />
    </svg>
  );
}

function IconList() {
  return (
    <svg {...iconProps}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4 6h.01M4 12h.01M4 18h.01" />
    </svg>
  );
}

function IconChart() {
  return (
    <svg {...iconProps}>
      <path d="M4 19V4M4 19h16" />
      <path d="M8 15l3-4 3 2 4-6" />
    </svg>
  );
}

function IconMore() {
  return (
    <svg {...iconProps} fill="currentColor" stroke="none">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}
