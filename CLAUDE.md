# Proof OS — Agent Orientation

Proof OS is a self-improvement product for professionals/founders (25–45) built on one thesis: **evidence over affirmations**. Users log decisions before outcomes are known, get pulled back to grade themselves later (blind, against their own stated confidence), and build a calibration record no other product can give them. The reward layer is deliberately minimal and honest: **every reward is a receipt**.

## Current Status

**Milestone 0 (Foundation) is complete.** pnpm workspace with `packages/shared` (Judgment Rating + streak engines, 27 tests), `apps/api` (NestJS, health endpoint, 2 tests), `apps/web` (Next.js 16 App Router, animated Today screen — Ring, week-strip calendar, task list, Judgment Rating badge), local Supabase running the full schema with RLS verified, and CI. `pnpm -r build` and `pnpm -r test` both pass clean.

Read `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`'s "M0 Completion Notes" section before starting Milestone 1 — it documents real deviations from the original plan (port shifts, a more expressive frontend visual direction than `proof-os-experience-design.md`'s calm/ledger system, a voice-agent UI shell not yet wired to any model, and unverified-in-a-real-browser status).

Next action: author the Milestone 1 detailed plan (per the M1 brief in the plan file) using superpowers:writing-plans, then execute it.

## Document Map (read in this order)

| File | What it is |
| --- | --- |
| `docs/superpowers/specs/2026-07-05-proof-os-redesign-design.md` | The approved design spec. **Law.** Wins every conflict. |
| `proof-os-prd.md` | Product requirements: problem, users, 7 features, metrics with targets, phasing, NFRs. |
| `proof-os-experience-design.md` | UX bible: brand tokens, the 3 numbers, the 5 moments (screen-level), Integrity Constitution, notification rules, copy tone. |
| `proof-os-ai-architecture.md` | BYOK multi-provider AI: key security, adapter layer, two-pass flows, extraction schemas, degradation matrix. |
| `proof-os-schema.sql` | Canonical Postgres/Supabase schema (RLS, triggers, seeds). Migrations copy from this. |
| `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` | The implementation plan: M0 fully detailed, M1–M6 briefs. **Progress tracker lives here.** |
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

- **Stack:** pnpm monorepo — NestJS (`apps/api`), Next.js App Router (`apps/web`), pure domain engines in `packages/shared` (rating + streak math lives ONLY there — never reimplement), Supabase Postgres with RLS.
- **AI:** BYOK-only. User's provider + key (AES-256-GCM at rest, never logged/returned). Every AI flow has a manual form fallback; the app is fully usable with no key.
- **Dates:** `run_date`/`log_date` are computed in the **user's timezone** (`users.timezone`), never server time.
- **Process:** TDD (superpowers:test-driven-development), frequent small commits, check plan checkboxes as you go and commit the plan update with the work. Milestones 1–6 require authoring their detailed plan first (superpowers:writing-plans) from the brief in the master plan.
- **Design:** calm by default — motion, celebration, and color emphasis are reserved for the five moments. When writing UI copy, match the tone table in `proof-os-experience-design.md` (plain sentences, data-derived claims, no exclamation marks).
