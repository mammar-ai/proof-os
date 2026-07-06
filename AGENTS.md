# Proof OS — Agent Orientation

Proof OS is a self-improvement product for professionals/founders (25–45) built on one thesis: **evidence over affirmations**. Users log decisions before outcomes are known, get pulled back to grade themselves later (blind, against their own stated confidence), and build a calibration record no other product can give them. The reward layer is deliberately minimal and honest: **every reward is a receipt**.

This file and `CLAUDE.md` are kept in sync — both are the full project orientation, for whichever tool is reading. If you edit one, edit the other the same way.

## Progress

**Documentation phase: complete.** PRD, experience design, AI architecture, schema, and the implementation plan are all written and approved.

**Milestone 0 — Foundation: complete.** pnpm workspace; `packages/shared` (Judgment Rating engine + streak engine, 27 tests, TDD); `apps/api` (NestJS scaffold, health endpoint); `apps/web` (Next.js 16 App Router, animated Today screen — Ring, week-strip calendar, task list, Judgment Rating badge); local Supabase running the full schema with RLS; CI.

**Milestone 1 — Auth & Accounts: complete.** Supabase magic-link auth wired into `apps/web`; `users`/`user_settings` rows auto-created on signup via a Postgres trigger (not app code); a settings screen for the Operating Schedule; `SupabaseAuthGuard` + protected `GET /users/me` in `apps/api`; RLS proof tests across all 4 policy shapes in the schema; an automated magic-link round-trip test against the real local Supabase + Mailpit. 39 tests passing workspace-wide; `pnpm -r build` clean.

**Milestone 2 — Evidence Logging & the Ring: complete.** Checklists (+items, killer item, template library), habits+logs, metrics+entries — all owner-CRUD, written directly from `apps/web` via Server Actions. `GET /ring/today` in `apps/api` computes streak qualification from the day's artifacts and persists it via `computeStreak` from `@proof-os/shared`, using a new `SupabaseService` (service-role client). The Today screen (`apps/web/src/app/page.tsx` + `today-view.tsx`) is now fully real-data-backed.

**Milestone 3 — Decision Journal & Judgment Rating: complete.** Manual decision capture + seal (owner-CRUD, direct from `apps/web`); the Docket, calibration curve, and current rating all read straight from three views the schema already defined (`docket`, `decision_calibration`, `rating_current`) — no `apps/api` round trip needed just to display them. Blind grading (entry → blind form → reveal, with a Blind Spot card on drops) posts to `apps/api`'s `POST /decisions/:id/grade(/revise)`, which computes the rating via `updateRating` from `@proof-os/shared` and persists it atomically (decision review + rating state + rating history + decision status) through two new Postgres functions that contain zero rating math themselves. `mock-data.ts` is gone entirely — every number on the Today screen is real.

**Milestone 4 — BYOK AI: partial by design.** Done: `ai_provider_configs` full lifecycle from a real Settings screen (connect, live verify-on-save, masked display, hard delete), AES-256-GCM encryption (`EncryptionService`, key from `PROVIDER_KEY_ENCRYPTION_KEY`), all 5 `LlmAdapter`s + factory, and checklist drafting end-to-end (single `extract()` call, one automatic repair re-prompt, zod post-validation, `ai_review_sessions` persistence, one-line connect prompt when no key is set). **Only the Google/Gemini adapter is live-verified** (a real key was available this session) — the other four are contract-tested against mocked `fetch` only. Not done, and not silently dropped: the AI-conducted interviews for weekly review and decision capture, Week Card composition, and scheduled insight mining — see the master plan's M4 brief for the full list. 96 tests passing workspace-wide (76 unit + 20 API e2e, 4 of which hit the real Gemini API); `pnpm -r build` clean.

**Seven real bugs have been found and fixed by testing against the live systems, not by trusting assumptions** — read the completion notes below before continuing, they're load-bearing:
- Missing entry in `supabase/config.toml`'s `additional_redirect_urls` (Supabase silently dropped the callback path and fell back to the site URL).
- **Missing `GRANT`s on every RLS-enabled table** (RLS policies alone don't grant table access; current Supabase default-ACL policy denies `authenticated`/`service_role` all CRUD by default on tables created by `postgres`). Fixed in `supabase/migrations/0003_grant_data_api_privileges.sql`, folded into the canonical `proof-os-schema.sql`. **Any new table needs a matching `GRANT` in the same migration that creates it, or every query against it silently fails with "permission denied" no matter how correct its RLS policy is.**
- A `tsc` build error (`isolatedModules` + a value import of a type used only in a decorated signature) that `pnpm test` didn't catch — `pnpm -r build` is a required check, not optional, because of this.
- **`SupabaseAuthGuard` never actually worked against a real Supabase-issued token** — it verified JWTs locally assuming a shared HS256 secret, but this Supabase instance issues per-project asymmetric ES256 JWTs, so every real token was silently rejected. Went unnoticed because the only test exercising it fabricated its own HS256 token. Fixed by delegating to `supabase.auth.getUser(token)` instead (matching `apps/web`'s `proxy.ts`). **Any code path depending on `SupabaseAuthGuard` before this fix was never proven against a real browser session.**
- **`@proof-os/shared` being pure ESM broke consumption from `apps/api` (CommonJS) two different ways**: a static import threw `ERR_REQUIRE_ESM` at runtime on Node <22 (CI runs Node 20); a dynamic-import workaround then threw `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG` under Jest's module sandboxing. Fixed structurally — `packages/shared` now builds as CommonJS. **Any future `packages/*` addition should default to CommonJS unless there's a specific reason for ESM.**
- **Two more missing-`GRANT` gaps**, same root cause as the first, on tables never anticipated to need `service_role` access: `users`/`user_settings` (the Ring reads them) and every other owner-CRUD table (e2e tests seed/backdate rows via the service-role admin client). Fixed in `supabase/migrations/0005_grant_service_role_owner_crud_tables.sql`. **Any new backend code path that reads or writes a client-owned table needs to check this grant exists.**
- **Gemini's `responseSchema` rejects standard JSON Schema keywords its restricted subset doesn't recognize** — `additionalProperties` specifically, which the canonical checklist-draft schema uses (and which OpenAI's strict mode actually requires, so the shared schema stayed as-is). A live 400 response is what surfaced this, not documentation. Fixed by having `GeminiAdapter` strip unsupported keywords recursively before sending, isolated to that one adapter. **Any future provider-specific structured-output quirk belongs in that provider's adapter, never in the shared JSON Schema.**

**A recurring class of bug worth naming explicitly: tables with no signup-time auto-create row.** `user_streaks` (M2) and `rating_state` (M3) both have no trigger populating them on signup — only `users`/`user_settings` get that treatment. Every owner-READ table a service reads/writes needs to either tolerate a missing row (`.maybeSingle()` + defaults, the Ring's approach) or lazily upsert one before use (`ON CONFLICT DO NOTHING`, `GradingService`'s approach) — M3 caught this **before** it shipped by recognizing the pattern from M2, not by a failing test. Check for this on any new owner-READ table before assuming a row exists.

Full detail: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` → "M0/M1/M2/M3/M4 Completion Notes". Detailed plans: `docs/superpowers/plans/2026-07-05-m1-auth-accounts.md`, `docs/superpowers/plans/2026-07-06-m2-evidence-ring.md`, `docs/superpowers/plans/2026-07-06-m3-decisions-rating.md`, `docs/superpowers/plans/2026-07-06-m4-byok-ai.md`.

## What's Remaining

- [ ] **M4 continuation — BYOK AI, the rest of it**: the AI-conducted interview UX for weekly review and decision capture (both need a real multi-turn `converse()` interview screen — the adapter/two-pass infrastructure is ready, the UI isn't built); Week Card composition, rendering, and image export (`week_cards`); scheduled insight mining (`ai_insights`, the ≥2-citation rules-layer gate, cron/queue infra — comparable in size to M6's notification outbox, worth pairing with that work); live-verifying the other four adapters (Anthropic/OpenAI/OpenRouter/custom) against real keys when available, since only Gemini has been proven live so far.
- [ ] **M5 — Onboarding & Moments**: the full Verdict Zero flow, ghost states for every empty screen, the Receipts rules engine. This is also where the `seed` stakes tier (retro-graded decisions, 25% rating weight) and the sprint-unlock-counting cap (max 2 sprints toward the 10-grade calibration unlock) actually need implementing — M3's manual capture flow never produces `seed` decisions and didn't hit real sprint-cap scenarios.
- [ ] **M6 — Notifications & Trust**: the notification outbox worker, Verdict Drops, the Comeback Protocol, one-click export/delete. Note: the Ring's qualification logic (`apps/api/src/modules/ring/ring.service.ts`) should also get extended at some point to include decisions captured / verdicts graded (M2 explicitly left this out; M3 added the tables it needs) — not tied to any single remaining milestone, worth doing whenever the Ring is next touched.

Each remaining milestone's detailed plan doesn't exist yet — author it from the brief in the master plan before executing, same as M1/M2/M3/M4 were done.

**Carried-forward open items (not blocking, but real):**
- The PKCE browser/server cookie hand-off in the login flow has not been verified in an actual browser — no browser or browser-automation tool was available when this was built. Do that one manual click-through before fully trusting login. (M2/M3/M4's Server Actions have the same limitation — verified instead via scripts that replicate their exact Postgres operations under a real signed-in session; see the M2/M3/M4 completion notes.)
- Local Supabase runs on ports shifted +10 (54331–54339) because another project's instance was already on the defaults on this machine — check `supabase/config.toml` if that's no longer true on whatever machine picks this up next.
- The visual-system fork is resolved: WOW-factor (rich motion/gradient/glass, see `apps/web`) is the house style, superseding `proof-os-experience-design.md` §2/§2.6 — see the amendment at the top of that file.
- `apps/api` runs on port **3001** (`PORT` in its `.env`); `apps/web` stays on 3000 and reads `API_URL=http://localhost:3001` (server-only). Both need to run simultaneously from M2 onward.
- A real (free-tier-friendly) Google Gemini API key lives in `apps/api/.env` as `TEST_GEMINI_API_KEY` (gitignored, never committed) — it's what makes the Gemini adapter's e2e tests live rather than mocked. If it ever needs rotating, update that one line; nothing else references it directly.

## Document Map (read in this order)

| File | What it is |
| --- | --- |
| `docs/superpowers/specs/2026-07-05-proof-os-redesign-design.md` | The approved design spec. **Law.** Wins every conflict. |
| `proof-os-prd.md` | Product requirements: problem, users, 7 features, metrics with targets, phasing, NFRs. |
| `proof-os-experience-design.md` | UX bible: brand tokens (see amendment for the actual visual system), the 3 numbers, the 5 moments (screen-level), Integrity Constitution, notification rules, copy tone. |
| `proof-os-ai-architecture.md` | BYOK multi-provider AI: key security, adapter layer, two-pass flows, extraction schemas, degradation matrix. Partially implemented (M4 — see Progress notes for exactly what). |
| `proof-os-schema.sql` | Canonical Postgres/Supabase schema (RLS, grants, triggers, seeds). Migrations copy from this — keep both in sync. |
| `docs/superpowers/plans/2026-07-05-proof-os-mlp.md` | The implementation plan: M0-M3 fully detailed and complete, M4 detailed and partially executed, M5–M6 briefs. **Progress tracker and completion notes live here.** |
| `docs/superpowers/plans/2026-07-05-m1-auth-accounts.md` | M1's detailed plan, fully executed — read its inline bug-fix notes before touching auth or RLS again. |
| `docs/superpowers/plans/2026-07-06-m2-evidence-ring.md` | M2's detailed plan, fully executed — read it before touching checklists/habits/metrics or the Ring/streak logic again. |
| `docs/superpowers/plans/2026-07-06-m3-decisions-rating.md` | M3's detailed plan, fully executed — read it before touching decisions, the Docket, or Judgment Rating again. |
| `docs/superpowers/plans/2026-07-06-m4-byok-ai.md` | M4's detailed plan — read its header for the exact, deliberate scope reduction before assuming any AI flow beyond checklist drafting exists. |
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

- **Stack:** pnpm monorepo — NestJS (`apps/api`, port 3001), Next.js 16 App Router (`apps/web`, port 3000), pure domain engines in `packages/shared` (rating + streak math lives ONLY there — never reimplement; builds as **CommonJS**, not ESM — see Progress notes above for why), Supabase Postgres with RLS.
- **Data access split:** owner-CRUD tables (users, user_settings, checklists/habits/metrics from M2, decisions from M3) are written directly from `apps/web` via Server Actions using a user-scoped Supabase client, relying on RLS — reads of system-computed *views* built on owner-CRUD data (`docket`, `decision_calibration`, `rating_current`) also go straight from `apps/web`, since the view's own RLS/grants already scope it correctly. Owner-READ system-computed *tables* (Ring, Judgment Rating, Receipts, notifications) are written only by `apps/api` using the service-role key via `SupabaseAuthGuard` + `SupabaseService`; where a write must touch multiple such tables atomically (grading touches three), the pattern is a small Postgres function that takes already-computed values as parameters and does only the multi-table write — never the math itself (see `apply_grade`/`apply_grade_revision`). Every new table needs both an RLS policy AND an explicit `GRANT` for **every role that touches it** (`authenticated` for client access, `service_role` for any backend access — even read-only — see Progress notes above; this has been missed twice now for tables added without an obvious-at-write-time service-role need).
- **AI:** BYOK-only. User's provider + key (AES-256-GCM at rest via `EncryptionService`, key from `PROVIDER_KEY_ENCRYPTION_KEY`, never logged/returned — the column-level `GRANT` on `ai_provider_configs` blocks the ciphertext from ever being client-readable, confirmed live). `LlmAdapter` + 5 provider adapters exist (`apps/api/src/modules/ai/adapters`); only checklist drafting is wired to a real UI flow so far (M4 — see Progress notes). Every AI flow has (or, for the two not yet built, will have) a manual form fallback; the app is fully usable with no key.
- **Dates:** `run_date`/`log_date` are computed in the **user's timezone** (`users.timezone`), never server time. Use `dateKeyInTimezone`/`todayKeyInTimezone` (duplicated as pure helpers in both `apps/web/src/lib/day.ts` and `apps/api/src/modules/ring/date-window.ts` — the two apps don't share a runtime, so this small helper is intentionally not factored into `packages/shared`).
- **Process:** TDD, frequent small commits, check plan checkboxes as you go and commit the plan update with the work. Milestones 5–6 (and the rest of M4) require authoring their detailed plan first from the brief in the master plan. Always run `pnpm -r build` in addition to tests before calling a task done — `tsc`'s `isolatedModules` check catches things Jest doesn't.
- **Verify against the live system, not just training data.** This stack (Next.js 16, current Supabase CLI/default-ACL policy, external LLM provider APIs) is new/varied enough that assumptions from training data have been wrong multiple times already (a Next.js middleware→proxy rename, Supabase's implicit-vs-PKCE auth flow default, the missing-GRANTs behavior, Supabase's asymmetric-JWT default breaking local HS256 verification, `packages/shared`'s ESM default breaking cross-package consumption, Gemini's restricted JSON Schema subset rejecting `additionalProperties`). When a mechanic depends on a real running system's behavior, test it against the actual live instance before trusting the design — for the AI adapters specifically, that means an actual provider key, not just reading their docs.
- **Design:** WOW-factor is the house visual style (dark theme, gradient accent, glass cards, spring motion) — see `apps/web/src/app/globals.css` and the amendment at the top of `proof-os-experience-design.md`. The Integrity Constitution and copy-tone rules in that doc still govern regardless of visual style. When writing UI copy, match its tone table (plain sentences, data-derived claims, no exclamation marks).

## For Claude Code Specifically

If you're running in Claude Code, this content is also mirrored in `CLAUDE.md` (auto-loaded into context each session) — you don't need to separately open this file, but keep both updated together if either changes. Superpowers skills referenced above (`superpowers:test-driven-development`, `superpowers:writing-plans`, etc.) are Claude Code conventions this project has adopted; if you're a different agent without access to those skills, follow the same spirit (write the failing test first, write a detailed task-by-task plan before implementing a milestone) using whatever your own equivalent workflow is.
