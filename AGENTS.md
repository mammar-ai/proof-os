# Proof OS — Agent Orientation

Proof OS is a self-improvement product for professionals/founders (25–45) built on one thesis: **evidence over affirmations**. Users log decisions before outcomes are known, get pulled back to grade themselves later (blind, against their own stated confidence), and build a calibration record no other product can give them. The reward layer is deliberately minimal and honest: **every reward is a receipt**.

This file and `CLAUDE.md` are kept in sync — both are the full project orientation, for whichever tool is reading. If you edit one, edit the other the same way.

## Progress

**Documentation phase: complete.** PRD, experience design, AI architecture, schema, and the implementation plan are all written and approved.

**Milestone 0 — Foundation: complete.** pnpm workspace; `packages/shared` (Judgment Rating engine + streak engine, 27 tests, TDD); `apps/api` (NestJS scaffold, health endpoint); `apps/web` (Next.js 16 App Router, animated Today screen — Ring, week-strip calendar, task list, Judgment Rating badge); local Supabase running the full schema with RLS; CI.

**Milestone 1 — Auth & Accounts: complete.** Supabase magic-link auth wired into `apps/web`; `users`/`user_settings` rows auto-created on signup via a Postgres trigger (not app code); a settings screen for the Operating Schedule; `SupabaseAuthGuard` + protected `GET /users/me` in `apps/api`; RLS proof tests across all 4 policy shapes in the schema; an automated magic-link round-trip test against the real local Supabase + Mailpit. 39 tests passing workspace-wide; `pnpm -r build` clean.

**Three real bugs were found and fixed by testing against the live systems, not by trusting assumptions** — read the completion notes below before continuing, they're load-bearing:
- Missing entry in `supabase/config.toml`'s `additional_redirect_urls` (Supabase silently dropped the callback path and fell back to the site URL).
- **Missing `GRANT`s on every RLS-enabled table** (RLS policies alone don't grant table access; current Supabase default-ACL policy denies `authenticated`/`service_role` all CRUD by default on tables created by `postgres`). Fixed in `supabase/migrations/0003_grant_data_api_privileges.sql`, folded into the canonical `proof-os-schema.sql`. **Any new table added from Milestone 2 onward needs a matching `GRANT` in the same migration that creates it, or every query against it silently fails with "permission denied" no matter how correct its RLS policy is.**
- A `tsc` build error (`isolatedModules` + a value import of a type used only in a decorated signature) that `pnpm test` didn't catch — `pnpm -r build` is a required check, not optional, because of this.

Full detail: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` → "M0 Completion Notes" and "M1 Completion Notes". Detailed M1 plan: `docs/superpowers/plans/2026-07-05-m1-auth-accounts.md`.

## What's Remaining

- [ ] **M2 — Evidence Logging**: checklists/habits/metrics CRUD (owner-CRUD tables — write directly from `apps/web` via Server Actions, same pattern `user_settings` already uses; do **not** proxy through `apps/api`), the Ring computed server-side + streak persistence using `computeStreak` from `@proof-os/shared`, the checklist template library. This also replaces `apps/web/src/lib/mock-data.ts` (the Today screen currently renders fake seeded data) with real API-backed data — don't build more UI on top of the mock data without a plan for that swap.
- [ ] **M3 — Decision Journal & Judgment Rating**: capture → seal → Docket → blind grading → rating integration, wiring the already-built `updateRating` engine to real persistence (`rating_state`, `rating_history`). This is an owner-READ system-computed table — writes go through `apps/api` with the service-role key, following the `SupabaseAuthGuard` pattern built in M1.
- [ ] **M4 — BYOK AI**: provider configs + AES-256-GCM key encryption, the multi-provider adapter layer, the three AI flows (weekly review, decision capture, checklist drafting), the Week Card. Note: the `VoiceOrb` UI shell already in `apps/web` (pulsing button, listening animation) is **not** wired to the Gemini Live API — that's a distinct integration (real-time WebSocket audio, not one of the three BYOK text flows) that isn't scoped into any milestone yet; decide where it lives before building it further.
- [ ] **M5 — Onboarding & Moments**: the full Verdict Zero flow, ghost states for every empty screen, the Receipts rules engine.
- [ ] **M6 — Notifications & Trust**: the notification outbox worker, Verdict Drops, the Comeback Protocol, one-click export/delete.

Each milestone's detailed plan doesn't exist yet — author it from the brief in the master plan before executing, same as M1 was done.

**Carried-forward open items (not blocking, but real):**
- The PKCE browser/server cookie hand-off in the login flow has not been verified in an actual browser — no browser or browser-automation tool was available when this was built. Do that one manual click-through before fully trusting login.
- Local Supabase runs on ports shifted +10 (54331–54339) because another project's instance was already on the defaults on this machine — check `supabase/config.toml` if that's no longer true on whatever machine picks this up next.
- The visual-system fork is resolved: WOW-factor (rich motion/gradient/glass, see `apps/web`) is the house style, superseding `proof-os-experience-design.md` §2/§2.6 — see the amendment at the top of that file.

## Document Map (read in this order)

| File | What it is |
| --- | --- |
| `docs/superpowers/specs/2026-07-05-proof-os-redesign-design.md` | The approved design spec. **Law.** Wins every conflict. |
| `proof-os-prd.md` | Product requirements: problem, users, 7 features, metrics with targets, phasing, NFRs. |
| `proof-os-experience-design.md` | UX bible: brand tokens (see amendment for the actual visual system), the 3 numbers, the 5 moments (screen-level), Integrity Constitution, notification rules, copy tone. |
| `proof-os-ai-architecture.md` | BYOK multi-provider AI: key security, adapter layer, two-pass flows, extraction schemas, degradation matrix. Not yet implemented (M4). |
| `proof-os-schema.sql` | Canonical Postgres/Supabase schema (RLS, grants, triggers, seeds). Migrations copy from this — keep both in sync. |
| `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` | The implementation plan: M0 and M1 fully detailed and complete, M2–M6 briefs. **Progress tracker and completion notes live here.** |
| `docs/superpowers/plans/2026-07-05-m1-auth-accounts.md` | M1's detailed plan, fully executed — read its inline bug-fix notes before touching auth or RLS again. |
| `archive/` | Superseded originals. Do not build from these. |

## Core Concepts (canonical vocabulary — never rename)

- **The Ring** — one daily ring closed by any real act; streak with earned freezes, rest days, one repair/30 days.
- **The Docket** — sealed decisions due for grading, confidence blurred until the grading flow starts.
- **Judgment Rating** — Brier-anchored Elo (starts 1200 provisional, K 40→16, floor 1000 for first 20 grades, loss cap −30, seed 25% / sprint 50% weights). Tiers: Calibrating / Sound / Sharp / Shrewd / Master Operator / Oracle. Never social.
- **The five moments** (only expressive UI): Sealed Verdict, Week Card, Verdict Zero, Receipts, Unlocks/ghost states.

## Product Laws (Integrity Constitution — code may never violate these)

1. Nothing counts from opening/reading the app; only completed acts.
2. Money can never buy a ring day, freeze, or rating.
3. Self-report values never gate rewards (grading yourself "bad" costs nothing).
4. Confidence % and expected outcome are immutable once sealed (API + DB trigger).
5. Every celebratory moment carries non-nullable `evidence_refs`.
6. Notifications only reference user-created artifacts; max 1 push/day.

Explicitly deleted, never re-add: XP, levels, leagues, quests, seasons, badges, purchasable anything.

## Conventions

- **Stack:** pnpm monorepo — NestJS (`apps/api`), Next.js 16 App Router (`apps/web`), pure domain engines in `packages/shared` (rating + streak math lives ONLY there — never reimplement), Supabase Postgres with RLS.
- **Data access split:** owner-CRUD tables (users, user_settings, and M2+'s checklists/habits/metrics/decisions) are written directly from `apps/web` via Server Actions using a user-scoped Supabase client, relying on RLS. Owner-READ system-computed tables (Ring, Judgment Rating, Receipts, notifications) are written only by `apps/api` using the service-role key. Every new table needs both an RLS policy AND an explicit `GRANT` — see Progress notes above.
- **AI:** BYOK-only. User's provider + key (AES-256-GCM at rest, never logged/returned). Every AI flow has a manual form fallback; the app is fully usable with no key. Not yet implemented.
- **Dates:** `run_date`/`log_date` are computed in the **user's timezone** (`users.timezone`), never server time.
- **Process:** TDD, frequent small commits, check plan checkboxes as you go and commit the plan update with the work. Milestones 2–6 require authoring their detailed plan first from the brief in the master plan. Always run `pnpm -r build` in addition to tests before calling a task done — `tsc`'s `isolatedModules` check catches things Jest doesn't.
- **Verify against the live system, not just training data.** This stack (Next.js 16, current Supabase CLI/default-ACL policy) is new enough that assumptions from training data have been wrong multiple times already (a Next.js middleware→proxy rename, Supabase's implicit-vs-PKCE auth flow default, the missing-GRANTs behavior). When a mechanic depends on a real running system's behavior, test it against the actual local instance before trusting the design.
- **Design:** WOW-factor is the house visual style (dark theme, gradient accent, glass cards, spring motion) — see `apps/web/src/app/globals.css` and the amendment at the top of `proof-os-experience-design.md`. The Integrity Constitution and copy-tone rules in that doc still govern regardless of visual style. When writing UI copy, match its tone table (plain sentences, data-derived claims, no exclamation marks).

## For Claude Code Specifically

If you're running in Claude Code, this content is also mirrored in `CLAUDE.md` (auto-loaded into context each session) — you don't need to separately open this file, but keep both updated together if either changes. Superpowers skills referenced above (`superpowers:test-driven-development`, `superpowers:writing-plans`, etc.) are Claude Code conventions this project has adopted; if you're a different agent without access to those skills, follow the same spirit (write the failing test first, write a detailed task-by-task plan before implementing a milestone) using whatever your own equivalent workflow is.
