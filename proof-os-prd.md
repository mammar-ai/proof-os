# Proof OS — Product Requirements Document

**Status:** Approved for build — Milestones 0 (Foundation), 1 (Auth & Accounts), 2 (Evidence Logging & the Ring), 3 (Decision Journal & Judgment Rating), 5 (Onboarding & Moments — fully closed out via its Continuation), 6 (Notifications & Trust), and 7 (Launch Readiness) complete; Milestone 4 (BYOK AI) partially complete (infrastructure + checklist drafting only) and is now the **only remaining milestone** — the AI-conducted interviews for weekly review/decision capture, Week Card composition, scheduled insight mining, live-verifying the remaining 4 LLM adapters, and connecting a real push/email provider (for M6's notification dispatcher, currently a logging stub) are what's left. Current progress and what's remaining: `CLAUDE.md` / `AGENTS.md`. Full tracker: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`.
**Version:** 1.0 (2026-07-05)
**Companion documents:** `proof-os-experience-design.md` (reward core, screen flows, brand system, notifications, onboarding script) · `proof-os-ai-architecture.md` (BYOK setup, adapter layer, two-pass pattern, insight quality bar) · `proof-os-schema.sql` (runnable PostgreSQL/Supabase schema)

This document is the authoritative statement of what Proof OS is, who it is for, what ships in each phase, and how success is measured. Where a mechanic needs screen-level or implementation-level detail, this document names it and defers to the companion document that owns it.

---

## 1. Product Overview & Thesis

Proof OS is a self-improvement product built on one rule: **every reward is a receipt.** Nothing in the product can celebrate without a real logged artifact behind it — a completed checklist run, a graded decision, a metric entry. This is enforced at the schema level: every reward moment carries a non-nullable `evidence_refs` field pointing at the artifacts that earned it.

Most self-improvement software treats motivation and evidence as separate concerns — points on one side, journals on the other. Proof OS makes them identical. The daily ring closes only on a completed act. The prestige number (Judgment Rating) moves only when a sealed prediction meets a real outcome. The weekly artifact (Week Card) may only claim an identity statement if it can footnote at least two of the user's own log entries.

**Positioning line:** *"The self-improvement app where the points are proof."*

The product ships seven features in its first release: a checklist builder with daily runs, a habit tracker, metric tracking, a decision journal with sealed entries and blind grading, an AI-conducted weekly review, AI-assisted decision capture, and AI checklist drafting. All AI features are bring-your-own-key (BYOK) and fully optional — the entire product works manually without an API key.

**The core loop.** Daily: one real act closes the Ring — run a checklist, log a habit, enter a metric, capture a decision, or grade a verdict. Weekly: a Sunday review (AI-conducted or manual form) composes a Week Card from the week's actual evidence. On sealed decisions' due dates: the Docket surfaces them, the user grades blind, and the Judgment Rating moves. Each loop feeds the next — daily acts become the weekly review's raw material, and graded verdicts become the calibration record the user came for.

## 2. Problem Statement

- **Blank-page abandonment.** People already know the techniques — checklists, decision journals, weekly reviews — but start from a blank page every time and abandon the practice within weeks. The knowledge is not the bottleneck; the friction of structuring each entry is.
- **Fragmented tooling.** The practice today is split across three or more disconnected apps (habit tracker, notes app, journal app), so nothing compounds into one visible record. Evidence that lives in five places is evidence nobody reviews.
- **Mood-optimizing apps build fragile confidence.** Most self-improvement products optimize for how the user feels in the moment — affirmations, unconditional streaks, celebratory animations detached from substance. This produces confidence that collapses under the first real setback because it was never anchored to anything the user actually did.
- **Journals never close the loop.** Journaling apps let users write predictions but never make them come back and grade those predictions against reality. Without the return trip, no calibration accumulates, and the user's judgment of their own judgment never improves.

Proof OS addresses all four with one design: a single ledger where entry friction is removed by AI, every practice feeds one record, rewards are receipts, and the product's central mechanic is the enforced return trip — sealed decisions that come due and demand a grade.

## 3. Target User

- **Primary:** ambitious individual professionals, founders, and operators aged 25–45 who already attempt some form of self-improvement tooling and are dissatisfied with it. They make consequential decisions regularly, are comfortable with numbers, and respond to evidence over encouragement.
- **Secondary (later expansion, Phase 3):** coaches who want a structured reflection tool to give clients between sessions.

### Core user stories

- "When I make a decision that matters, I want to log my reasoning and confidence before I know the outcome, so I can honestly judge my own judgment later instead of rewriting history."
- "When a decision I sealed comes due, I want the product to bring it back to me and make me grade it, because I will not do that on my own."
- "When my week ends, I want one guided session that pulls everything together into a record I can point at, instead of reconstructing it from memory."
- "When I start a new routine, I want a lightweight checklist so I don't drop a critical step under stress — and I don't want to write it from a blank page."
- "When I'm tired and don't feel like filling out a form, I want to talk through my week and have it structured for me."
- "When the product congratulates me, I want to be able to tap the congratulation and see exactly what I did to earn it."

## 4. Goals & Non-Goals

### Goals

- **G1 — Survive the 90-day cliff.** Make the three core practices (checklists, decision journaling, weekly review) low-friction enough that usage persists past the point where journaling apps typically lose users.
- **G2 — Produce a genuine calibration signal.** The Judgment Rating must be a mathematically honest measure of whether the user's confidence matches reality — a proper scoring rule under which sandbagging loses — not a vanity number.
- **G3 — AI as friction removal, not a chatbot.** AI exists to eliminate the cost of structuring entries (interviews, extraction, drafting). It is never a bolted-on assistant surface.
- **G4 — Rewarding without lying.** A minimal reward core — three persistent numbers, five expressive moments — that produces real anticipation and satisfaction while remaining structurally unable to celebrate anything that did not happen.

### Non-Goals

- Not a general task manager or to-do app.
- Not a therapy product.
- Not a team or enterprise product in the MVP; the coach/client model is Phase 3.
- No social comparison surface of any kind — no leaderboards, no public profiles. The only sharing is user-initiated export of a Week Card or rating.
- No local-only mode in the MVP (revisit if trust measurably blocks adoption).
- No monetized economy items, ever. Future monetization is a hosted AI tier or premium capability, never anything that buys progress.

## 5. Feature Scope: The Seven Features

Each feature below has a short functional spec and its lovability hooks — the specific mechanics that make it rewarding rather than merely functional. Full screen-level flows and copy are in `proof-os-experience-design.md`; data shapes are in `proof-os-schema.sql`.

| # | Feature | Signature mechanic | Reward surface it feeds |
| --- | --- | --- | --- |
| 5.1 | Checklist builder + daily runs | Killer item | The Ring |
| 5.2 | Habit tracker | Operating Schedule-aware logging | The Ring, Receipts, Week Card |
| 5.3 | Metric tracking | Variance-derived milestones | Receipts |
| 5.4 | Decision journal | Sealed entries + blind grading | The Docket, Judgment Rating, Sealed Verdict |
| 5.5 | AI weekly review | Three-panel Week Card | Week Card wall, Ring freeze |
| 5.6 | AI decision capture | Stake slider + tripwire | Sealed Verdict, Verdict Drops |
| 5.7 | AI checklist drafting | Confession → draft → must-edit-one | The Ring (via 5.1), Verdict Zero step 4 |

### 5.1 Checklist Builder + Daily Runs

**Spec.** Users create named checklists of ordered items, each checklist typed as do-confirm or read-do, with a stated trigger ("when do I run this") and the failure it prevents. Exactly one item per checklist may be nominated the **killer item** — the step whose omission causes the failure the checklist exists to prevent. A run is one day's execution of a checklist (one run per checklist per day), with per-item check-off and timestamps. Runs work offline (see §10.4). A starter template library ships at launch so day one is never a blank page.

**Lovability.** Completing a run is a real act: it closes the day's Ring. The killer item gets distinct visual weight during a run, so the moment of checking it feels like the point of the exercise. Unfinished runs are the only checklist state that may trigger a notification, per the artifact-only constitution. Empty checklist screens render ghost states — a watermarked example of the screen's week-6 self with a progress meter and one CTA.

### 5.2 Habit Tracker

**Spec.** Simple named habits with daily boolean logging. One log per habit per day, timezone-aware day boundaries. Archivable, never deletable-by-accident.

**Lovability.** A habit log closes the Ring — the cheapest honest act in the product, which makes it the reliable floor of a daily practice. Habit history feeds two reward surfaces: the Receipts rules engine (genuine streaks and records, computed against the user's own variance) and the Week Card's EVIDENCE panel ("kept 5/6 promises"). Habit expectations respect the user's Operating Schedule — a declared rest day is never rendered as a miss.

### 5.3 Metric Tracking

**Spec.** User-defined numeric time series: a metric definition (name, unit) plus dated entries, one per metric per day. Covers net worth, deep-work hours, weight, revenue — anything the user wants as a number over time. Charted with tabular monospace numerals per the brand system.

**Lovability.** Metrics are the primary fuel for **Receipts** (moment M4): a background rules engine watches for genuine milestones — a new 90-day maximum, a trend crossing, a personal record — with thresholds derived from the user's own variance, and fires a full-screen receipt with the math on its face ("Deep work this month: 22% above your 90-day average"). Hard limit of roughly two receipts per metric per month; silence when nothing real happened. The silence is the feature — when a receipt fires, it means something.

### 5.4 Decision Journal with Sealed Entries + Blind Grading

**Spec.** The product's core loop. A decision entry captures: summary, context, options considered, chosen option and rationale, expected outcome, a confidence percentage, key assumptions, a stakes tier, an optional tripwire condition, and a review due date. On save, the entry is **sealed**: confidence and expected outcome become immutable (`confidence_locked_at`). When the review date arrives, the decision joins **the Docket**. Grading is blind and two-step (the **Sealed Verdict**, moment M1): first the user records what actually happened — outcome scored missed / partial / hit — and grades their process, with their original confidence, rationale, and expected outcome hidden; then the seal breaks, showing the prediction-versus-reality diff and the Judgment Rating delta. One post-reveal revision of the grade is allowed, permanently marked "revised after reveal." The process grade never moves the rating, so honest self-criticism costs nothing. **Seed decisions** (retro-graded during onboarding) carry 25% weight; **sprint decisions** (review gap under 7 days) carry 50% weight, with at most 2 counting toward the calibration-curve unlock. A guilt-free "still unresolved — extend 30 days" action keeps loops open without stacking shame.

**Lovability.** This feature owns the product's deepest hook: a sealed envelope with the user's own past confidence inside, opening on a known date. The Docket shows due decisions with the original confidence blurred until grading begins — curiosity does the reminding. Rating gains and losses get identical production value; drops arrive first as a clinical Blind Spot card ("You were 85% confident on vendor decisions; graded hit rate 55% across 6") — delta visible, never spun. Due decisions batch into **Verdict Drops** at a user-chosen ritual slot (default Thursday 6pm, max 2 drops per week), turning grading into an appointment rather than a chore.

### 5.5 AI Weekly Review (Week Card)

**Spec.** A conversational AI interview replaces the static weekly-review form: the model walks the user through wins, promises kept and broken, priorities, and an identity reflection, then a second schema-constrained pass extracts the transcript into structured data (two-pass pattern, `proof-os-ai-architecture.md`). Without an API key, a structured manual form produces the same record. The review always ends by composing the **Week Card** (moment M2): a three-panel artifact — EVIDENCE (verifiable counts: "kept 5/6 promises, graded 3 decisions"), RECEIPT (one verbatim quote from the user's own logs), IDENTITY ("I'm someone who ___", proposable only with at least 2 cited entries as footnotes). Unlocks on the first Sunday, with the honest reason stated ("it needs a week of you to work with").

**Lovability.** Week Cards stack into a swipeable wall — the user's accumulating shelf of proven weeks — and are shareable as an image, the product's only outward-facing artifact. Thin or bad weeks get an honest "evidence of a hard week" variant with a process-based identity line, so the ritual never requires a good week to be worth doing. The week's one pre-mined insight is delivered mid-conversation, and only if it survives the quality bar (at least 2 concrete cited log entries, verified by rules, not the model); the Sunday notification teases the insight only when it exists. Completing a weekly review earns a Ring freeze — the review is the product's most valuable act and is paid accordingly.

### 5.6 AI Decision Capture (Stake Slider, Tripwire)

**Spec.** Conversational capture for decision entries: the AI probes thin answers ("what would make you wrong here?"), pushes for a falsifiable expected outcome, and proposes a **tripwire** — a concrete, dated condition under which the user agrees they were wrong ("If we're still fixing their code in May, I was wrong"). A second pass extracts the conversation into the sealed-entry schema. The **stake slider** sets confidence with a live stake preview computed from the rating math ("At 85%: right +9 / wrong −24"), making overconfidence expensive before the seal, not after. Without a key, the same fields are captured through a structured form with static guidance.

**Lovability.** The stake preview turns confidence entry from a throwaway guess into a considered bet — the proper scoring rule made tactile. The tripwire becomes ammunition for the product's best notifications: a verdict-due push can quote the user's own tripwire back to them verbatim, which no generic reminder can match. Sealing plays the wax-seal moment with the exact return date ("Opens July 19. We'll come get you.") — capture ends with anticipation, not a save button.

### 5.7 AI Checklist Drafting (Confession → Draft → Must-Edit-One)

**Spec.** The user writes one sentence describing a failure mode ("I start strong and fade by week 3"); the AI drafts a 5–7 item checklist with a nominated killer item. Before saving, the user **must edit or delete at least one item** — the save control stays disabled until they do, with the copy "Cut what isn't yours." Without a key, the user picks from the template library and edits instead.

**Lovability.** This directly kills blank-page abandonment: the first checklist exists 60 seconds after a confession. The must-edit-one rule converts an AI artifact into the user's own — ownership is designed in, not hoped for — and materially raises the odds the checklist is actually run. This flow is also step 4 of onboarding, so every user experiences drafting a real tool from their own stated weakness in session one.

## 6. The Reward Core: 3 Numbers, 5 Moments

Full mechanics, math, screen flows, and copy live in `proof-os-experience-design.md`. Summary of the contract:

**The three numbers** — the only persistent stats in the product:

- **N1 — The Ring.** One daily ring, closed by any single real act (completed checklist run, habit log, metric entry, decision captured, or verdict graded). Opening the app never counts. Streak count renders inside the ring. Freezes are earned only (+1 per completed weekly review; +1 for grading a decision on its due date, max 1/week from that source; bank max 2) and auto-apply silently. Up to 2 pre-declared rest days per week (the Operating Schedule) do not break the streak. One repair per 30 days, 48-hour window, restored only by completing a real act. Milestones at 7 / 30 / 100 / 365, acknowledged with a single understated card.
- **N2 — The Docket.** The count of sealed decisions whose review date has arrived — the product's only badge-like count. Maximum 3 cards surfaced at once, oldest first, original confidence blurred until grading begins.
- **N3 — Judgment Rating.** The prestige metric. Brier-scored against locked confidence (S = 1 − 2(c − o)²), Elo-style update against expectation, starting at a provisional 1200 with an uncertainty band that narrows per grade. Tiers every 200 points: Calibrating, Sound, Sharp, Shrewd, Master Operator, Oracle. Never social — no leaderboard, export only.

**The five moments** — the only expressive UI; everything else is calm and instant:

- **M1 — Sealed Verdict.** Blind two-step grading, seal break, rating delta. Losses get Blind Spot cards in clinical language.
- **M2 — Week Card.** The three-panel weekly artifact; cards stack into a swipeable, shareable wall.
- **M3 — Verdict Zero.** Onboarding, minutes 1–5, five steps plus one optional:
  1. **Pick Your Proof** (~15 s): six first-person failure-mode cards plus free text; personalizes templates, suggested habit and metric, and AI tone.
  2. **Connect your AI** (~45 s, skippable): provider picker + key paste + verify, framed as "Proof OS runs on your own AI — your key, your provider, your data." Skipping switches every AI step below to its structured-form variant.
  3. **Verdict Zero:** a decision made 6+ months ago with a known outcome, confidence captured before the outcome is discussed, graded on the spot — the Judgment Rating is born on screen, tagged as a seed decision (25% weight, stated in the UI).
  4. **One Live Wire:** seal one real open decision (wax-seal animation with the actual review date) plus one 48-hour micro-decision, so the first real verdict lands on day 2.
  5. **Checklist from a confession:** one sentence → AI-drafted 5–7 item checklist with a nominated killer item; must edit or delete at least one item before saving.
  6. **The Receipt:** a closing inventory of everything just built — rating, sealed decisions, checklist, day-1 Ring — every line deep-linked to its artifact. No welcome bonus, ever.

  Progressive disclosure applies after session one: only the decision journal, checklist drafting, and one habit toggle are exposed; the weekly review unlocks Sunday, the calibration curve at 10 grades. Every lock states an honest data reason, and settings offers a one-tap "unlock everything."
- **M4 — Receipts.** Rules-engine milestones on the user's metrics and habits, math on the face, roughly 2 per metric per month maximum.
- **M5 — Unlocks & ghost states.** Every empty screen shows a desaturated example of its future self with a real progress meter. Calibration curve at 10 grades, Brier trendline at 25, per-domain breakdown at 50. Insights fire only on buckets with n ≥ 5 and are hedged below n = 10.

The **Integrity Constitution** is shown at onboarding ("How the game can't lie to you") and binds all of the above: nothing counts from opening the app; money can never buy a ring day, freeze, or rating; self-reports pay nothing and can never gate a reward; sealed confidence and expected outcome are immutable; every celebratory moment carries a tappable receipt; notifications only ever reference an artifact the user created.

Notifications operate under an artifact-only constitution (budget: 1 push/day, digest collapsing, quiet hours default-on, "why this?" and per-trigger mute on every push), with **Verdict Drops** as the scheduled ritual and the **Comeback Protocol** governing lapses — freezes cover days 1–2 silently, one assets-not-absence message at day 7, one more at the next month boundary, then silence. Full rules in `proof-os-experience-design.md`.

**Design language.** The reward core lives inside the "Proof" brand system, specified in full in `proof-os-experience-design.md`: calm technology — quiet by default, expressive only at the five moments; a ledger/receipt evidence aesthetic with tabular monospace numerals for all data and one accent color; motion reserved exclusively for the five moments (everything else is instant); copy in clinical warmth — plain sentences, data-derived claims, bad news stated plainly with the frame "this is information." Every screen answers exactly one question.

## 7. AI: BYOK Multi-Provider

Full architecture in `proof-os-ai-architecture.md`. Summary of the product contract:

- **BYOK-only in the MVP.** Settings → AI Provider offers Anthropic, OpenAI, Google, OpenRouter, or a custom OpenAI-compatible base URL. The user supplies their own API key and picks a model from a curated per-provider list (free-text model ID override available), with an optional cheaper background model for scheduled insights. One default provider config per user. AI cost is the user's, on their key.
- **Fully usable without a key.** Every AI surface has a first-class manual equivalent: structured forms for the weekly review and decision capture, the template library for checklists. AI surfaces show a one-line setup prompt, never a wall. The onboarding connect step is skippable, and skipping switches each subsequent AI step to its form variant.
- **Two-pass pattern.** Pass 1 is a free conversational interview; Pass 2 is a schema-constrained extraction of the transcript, normalized across providers by a NestJS adapter layer. Defensive validation applies regardless of provider.
- **Insight quality bar.** A pre-mined weekly insight may only be teased or delivered if it cites at least 2 concrete log entries, verified by a rules layer rather than the model. Insights are tiered by data volume — descriptive → correlational → calibration-by-context → longitudinal — with the ladder shown to the user.
- **Key security.** See §10.5.

Degradation matrix — every surface, with and without a connected key:

| Surface | With key | Without key |
| --- | --- | --- |
| Weekly review | Conversational interview → extraction → Week Card | Structured form → same Week Card |
| Decision capture | Probing interview, proposed tripwire, extraction | Structured form with static guidance, same fields |
| Checklist creation | Confession → AI draft → must-edit-one | Template library → edit |
| Scheduled insights | Pre-mined weekly pattern (quality bar applies) | Honest fallback copy; descriptive stats still render |
| Onboarding | Full Verdict Zero flow, AI-conducted steps | Same flow, form variants; one-line connect prompt afterward |

The rule in every row: the record produced is identical in shape. AI changes how data gets in, never what the product can do with it.

## 8. Success Metrics

| Metric | Target |
| --- | --- |
| D1 return (driven by 48-h first verdict) | ≥ 55% |
| Activation: first weekly review within 7 days | ≥ 40% |
| Week-4 weekly-review retention | ≥ 30% |
| Week-12 weekly-review retention | ≥ 20% |
| Verdicts graded within 7 days of due | ≥ 60% |
| Median graded decisions / user / month | ≥ 4 |
| AI-conducted vs manual weekly reviews | ≥ 70% |
| BYOK key connected within first session | ≥ 50% |

Supporting health signals (no hard targets): median checklist completion rate per run, freeze bank utilization, Verdict Drop attendance rate, and Week Card share rate.

Measurement notes: all metrics are instrumented from day one of Phase 0. "D1 return" counts a return session on the calendar day after signup in the user's timezone — the 48-hour micro-decision from One Live Wire is the mechanism expected to drive it. "Verdicts graded within 7 days of due" excludes decisions the user explicitly extended via "still unresolved — extend 30 days," which is a legitimate outcome, not a miss. The AI-vs-manual review ratio is measured only among users with a connected key.

## 9. Phasing

- **Phase 0 — Minimum Lovable Product (weeks 1–8).** All 7 features · the rings reward core (3 numbers, 5 moments) · the full Verdict Zero onboarding flow · BYOK multi-provider AI · notification constitution + Verdict Drops · checklist template library · one-click export and granular delete.
- **Phase 1 (weeks 9–16).** Calibration dossier deep unlocks (Brier trendline at 25 grades, per-domain breakdown at 50) · Monthly Proof Report email (subject line is a specific number; sparse-month variant pivots to one re-entry action) · Comeback Protocol automation · reminder infrastructure hardening.
- **Phase 2 (months 5–8).** Voice-conducted review (in-app WebRTC, browser/mobile microphone — not telephony) · mobile app · proactive check-ins · optional hosted AI tier.
- **Phase 3 (months 9+).** Coach/client B2B2C · team checklist libraries · public API for logging from other tools · template marketplace.

**Explicitly not building (deleted, not deferred):** XP, levels, leagues, quests, seasons, badges, shareholder letter, purchasable anything, mood tracking.

## 10. Non-Functional Requirements

### 10.1 Privacy

This product stores private reasoning, financial figures, and moments of self-doubt; privacy is load-bearing, not an afterthought. Requirements: no training on individual user content without explicit, separate opt-in; encryption at rest and in transit; strict per-user data isolation (Supabase RLS on every table, per `proof-os-schema.sql`); one-click full export and granular delete (an individual decision entry or review, not just the whole account); the privacy posture stated in plain language inside the product, not only in a ToS. BYOK strengthens the posture — AI calls run on the user's own key against their chosen provider.

### 10.2 Reminder Reliability

A missed verdict-due notification silently breaks the calibration mechanism, so reminder delivery is held to a billing-system bar, not best-effort: transactional outbox pattern (`notification_outbox`), retries with backoff, and a delivery audit trail. A verdict-due reminder that fails to send is an incident, not a statistic.

### 10.3 Conversational Latency

AI-conducted flows must feel like conversation, not a form with extra steps: sub-2-second response turnaround for chat in Phase 0. Voice in Phase 2 targets sub-1-second. Latency depends partly on the user's chosen provider/model; the UI must degrade gracefully (streaming responses, visible progress) rather than blocking.

### 10.4 Offline Resilience

The daily checklist run specifically must work on a weak or absent connection: runs and per-item checks queue locally and sync when connectivity returns, with last-write-wins on the run's own items. A morning checklist that fails to load is a broken Ring day the product caused.

### 10.5 BYOK Key Security

API keys are encrypted at rest with AES-256-GCM under an app-level KMS-managed key; masked after save (last 4 characters only); never logged; never returned to the client after save; verified with a test call on save; deletion is a hard delete. Provider calls are made server-side only.

### 10.6 Reward Integrity Enforcement

The Integrity Constitution is enforced in the schema and service layer, not by convention: `confidence_pct` and `expected_outcome` are immutable after seal (`confidence_locked_at`); `evidence_refs` is non-nullable on every reward moment; reward configuration is structurally unable to reference self-report values (emotional state, review answers). Any code path that would celebrate without an artifact must fail at write time. See `proof-os-schema.sql` for the enforcing constraints.

## 11. Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| **Trust** — users hesitate to give private decision reasoning to an AI product | Plain-language privacy posture stated in-product; BYOK means AI runs on the user's own key and chosen provider; granular delete; the Integrity Constitution shown at onboarding; local-only mode held as a revisit option if trust measurably blocks adoption. |
| **Cold start** — zero value until weeks of data exist | Verdict Zero creates a live Judgment Rating from a retro-graded seed decision in the first five minutes; the One Live Wire 48-hour micro-decision lands the first real verdict on day 2; the checklist template library and confession-drafting flow eliminate the blank page; ghost states show every empty screen's future self with an honest progress meter. |
| **Retention** — this category has notoriously poor long-term retention | The five moments create scheduled anticipation (sealed decisions with known open dates, Verdict Drops, Sunday Week Cards) rather than relying on willpower; the notification constitution keeps pushes rare, artifact-anchored, and un-mutable-worthy; earned freezes, the Operating Schedule, and the Comeback Protocol make lapses recoverable instead of terminal. If AI-conducted reviews do not outperform the manual form in Phase 0 data, revisit the differentiation thesis before further investment. |
| **BYOK friction** — requiring an API key in onboarding could stall activation | The connect step is skippable and framed as ownership ("your key, your provider, your data"); every AI flow has a structured-form fallback so skipping never blocks completion; AI surfaces carry a one-line connect prompt afterward. Target: ≥ 50% connect in the first session, measured from day one. |
| **Reward integrity drift** — future features quietly add un-evidenced celebration | `evidence_refs` is non-nullable on every reward moment; reward configuration is structurally unable to reference self-report values; the Integrity Constitution is a public product contract, so violations are visible. |

## 12. Tech Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Backend | NestJS | Hosts the AI adapter layer, rules engines (Receipts, insight quality bar), and notification outbox workers. |
| Database | PostgreSQL via Supabase | Schema in `proof-os-schema.sql`; RLS policies on all user data; timezone-aware day boundaries. |
| Frontend | Next.js (React) | Web-first MVP; offline queue for checklist runs; mobile app in Phase 2. |
| AI | BYOK multi-provider | Anthropic / OpenAI / Google / OpenRouter / custom OpenAI-compatible endpoint, normalized behind one adapter interface (`proof-os-ai-architecture.md`). |
| Key storage | AES-256-GCM, KMS-managed app key | See §10.5. |
| Jobs & reminders | Transactional outbox in Postgres + queue-backed workers | Billing-grade delivery per §10.2. |
| Voice (Phase 2) | In-app WebRTC, browser/mobile microphone | Not telephony. |

---

**Document map.** This PRD owns scope, metrics, phasing, and requirements. For the reward mechanics in full (all math, flows, copy, notification rules, onboarding script), read `proof-os-experience-design.md`. For AI provider integration (adapter design, structured-output matrix, prompt patterns, degradation), read `proof-os-ai-architecture.md`. For the data model (tables, RLS policies, constraints, seed data), read `proof-os-schema.sql`.
