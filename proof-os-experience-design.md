# Proof OS — Product Experience & Design System

**Date:** 2026-07-05
**Status:** Approved for build — **visual system superseded 2026-07-05, see amendment below**. Milestones 0-3, 5 (fully closed out via its Continuation), 6, and 7 implemented against this doc; Milestone 4 remains partial (the Sealed Verdict moment from M3 stands, but Week Card composition — one of the five moments — isn't built yet, and is the only piece of this doc still open). §5.3 Verdict Zero is fully built as the onboarding flow. §5.4 Receipts now ships all three rule types (trend-crossing added by the M5 Continuation). §5.5 Unlocks & ghost states are built for every currently-shippable screen — only the Card Wall/weekly-review ghost states remain deferred, tied to the same M4 gap as Week Card itself. §6 (Integrity Constitution) and §7 (Notification System) are both fully implemented by M6, including a permanent Settings-accessible §6 screen alongside the onboarding one. Current progress in `CLAUDE.md` / `AGENTS.md`.
**Companion documents:** `proof-os-prd.md` (scope, metrics, phasing) · `proof-os-ai-architecture.md` (BYOK provider setup, two-pass pattern, insight quality bar) · `proof-os-schema.sql` (tables, RLS, `evidence_refs`)

> **Amendment (2026-07-05):** Sections 2 (Brand System) and 2.6 (motion reserved for exactly five moments) describe a calm, ledger-style, minimal-motion visual system. Following explicit product-owner direction ("focus on the WOW factor"), the actual `apps/web` build uses a richer, more expressive visual system instead: dark theme, a vivid teal-to-blue gradient accent, glass/blur cards, and spring-based motion on most state changes, not only the five moments. The living reference is `apps/web/src/app/globals.css` and its components (`Ring`, `WeekStrip`, `TaskList`, `RatingBadge`). **Everything else in this document still governs**: the three numbers' mechanics, the five moments' logic and copy, the Integrity Constitution, and the notification system are content/behavior rules, not visual style rules, and remain unchanged. Sections 2 and 2.6 specifically should be read as superseded, not deleted — they document the prior direction for reference.

This document specifies every screen, moment, token, and string a designer or coding agent needs to build the Proof OS front-end without further questions. Where a mechanic depends on AI behavior, the contract is stated here and the implementation lives in `proof-os-ai-architecture.md`. Where a mechanic depends on stored data, the column is named and lives in `proof-os-schema.sql`.

---

## 1. Design Philosophy: Calm Technology

Proof OS is quiet by default and expressive only at five moments of proof. The product thesis — *every reward is a receipt* — is enforced visually: nothing on screen may celebrate, animate, or notify unless it points at a real logged artifact.

Three commitments govern every design decision:

1. **Quiet by default, expressive only at the five moments.** The five moments are: Sealed Verdict, Week Card, Verdict Zero, Receipts, and Unlocks & ghost states. Outside these, the interface is a ledger: static, immediate, unanimated.
2. **Every screen answers exactly one question.** If a screen answers two questions, it is two screens. The full screen-by-question inventory is section 8; any new screen added during build must state its one question first.
3. **Every reward carries a receipt.** Any celebratory surface renders a tappable citation to the artifact that earned it, backed by the non-nullable `evidence_refs` column (`proof-os-schema.sql`, `receipts` table). A reward that cannot cite evidence cannot render.

What this forbids, permanently: decorative animation, mascots, confetti, red alert styling, red badge counts, streak-death imagery, guilt screens, welcome bonuses, and any celebration without a citation.

---

## 2. Brand System ("Proof")

The aesthetic is a ledger: ink on paper, tabular numerals, generous whitespace, hairline rules. It should feel closer to a well-set financial statement than to a fitness app.

### 2.1 Palette — neutrals

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` | `#FAF7F2` | `#131110` | App background (warm off-white / warm near-black) |
| `--surface` | `#FFFDF9` | `#1C1917` | Cards, sheets |
| `--ink` | `#1C1917` | `#F0EDE6` | Primary text, all data |
| `--ink-muted` | `#6F6A60` | `#A39D92` | Secondary text, captions, citations |
| `--hairline` | `#E8E2D9` | `#2B2721` | 1px rules, dividers, ring track |

Dark mode is a true inversion of the same warm axis — never a cool gray theme. Both modes ship at MVP.

### 2.2 Accent — one color only

**Verdict Green** — `#0E5F46` (light mode) / `#4FAE8C` (dark mode). A deep evidential green: the color of sealed verdicts, closed rings, and confirmed gains. It is the only accent in the product. It appears on: the closed Ring stroke, the wax seal, primary buttons, rating-up deltas, and receipt stamps. Nothing else is colored.

### 2.3 Semantic tokens

| Token | Light | Dark | Rule |
| --- | --- | --- | --- |
| `--rating-up` | `#0E5F46` | `#4FAE8C` | Positive rating deltas; same as accent |
| `--rating-down` | `#55504A` | `#9E978B` | Negative rating deltas — graphite, not red; a drop is information, not an alarm |
| `--seal` | `#0E5F46` | `#4FAE8C` | Wax seal fill |
| `--ghost` | 40% opacity `--ink-muted` | same | Watermarked EXAMPLE previews (section 5.5) |

There is no destructive red anywhere except the account-deletion confirmation in Settings, and even there it is `#8C4A3F` (muted brick), used once.

### 2.4 Typography

| Role | Face | Notes |
| --- | --- | --- |
| UI text | **Inter** | Weights 400/500/600 only |
| All numerals and data | **JetBrains Mono** | `font-variant-numeric: tabular-nums` mandatory; every number in the product — ring count, rating, percentages, deltas, dates in data contexts — is set in mono so columns of evidence align like a ledger |

Type scale (px / line-height): display 34/40 · title 24/30 · body 16/24 · caption 13/18 · data-lg 40/44 mono · data-md 20/26 mono · data-sm 14/20 mono.

### 2.5 Spacing, radius, rules

- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 (4pt base; no off-scale values).
- Corner radius: 6px inputs, 10px cards, 999px pills. Nothing else.
- Borders: 1px `--hairline` everywhere; no drop shadows except the Week Card and Receipt full-screen moments (single soft shadow, 0 8px 24px at 8% ink).

### 2.6 Motion — reserved exclusively for the five moments

Motion exists in exactly five places. Everything else in the product changes state instantly: no hover transitions, no page slides, no skeleton shimmer, no animated tab bars.

| Moment | Animation | Duration | Easing |
| --- | --- | --- | --- |
| Seal break (Sealed Verdict reveal) | Seal cracks, halves part, blurred fields resolve | 600 ms | `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| Rating delta (Sealed Verdict) | Mono count-up, uncertainty band shifts | 900 ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Ring close (daily, on qualifying act) | Stroke sweep to full | 800 ms | `cubic-bezier(0.33, 0, 0.2, 1)` |
| Card compose (Week Card) | Three panels settle in, 120 ms stagger | 700 ms total | `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| Receipt stamp (Receipts) | Stamp scales 1.06 → 1.00 and settles | 450 ms | `cubic-bezier(0.34, 1.2, 0.64, 1)` |

The onboarding wax-seal animation (section 5.3, One Live Wire) is an instance of the seal motion and uses the seal-break timing in reverse. When the OS reduce-motion setting is on, all five become a 200 ms crossfade.

### 2.7 Haptics over confetti

Single light impact on ring close; single medium impact on seal break and receipt stamp. No other haptics. No confetti, particles, or fireworks anywhere, at any milestone, ever.

### 2.8 Core component anatomy

- **The Ring:** 216px diameter, 10px stroke. Track in `--hairline`; closed arc in Verdict Green. Streak count centered, data-lg mono; caption below ("Day 41"). States: open (track only), closed (full accent sweep), rest (dashed track, label "Rest"), repair window (track plus a caption line naming the required act and deadline).
- **Docket card:** `--surface`, 10px radius, hairline border. Row 1: decision title (body, 600). Row 2: "Sealed March 12" (caption, muted) and the confidence numeral under a 12px blur. Primary action "Record what happened"; secondary text action "Still unresolved — extend 30 days."
- **Rating display:** data-lg mono; provisional state prefixes a tilde and appends the band in data-sm muted ("~1188 ±150"); tier name in caption below. Deltas render as signed mono values in `--rating-up` / `--rating-down`.
- **Buttons:** one primary per screen (Verdict Green fill, paper text), text-only secondaries. No floating action buttons, no icon-only primaries.
- **Citations:** every receipt, footnote, and evidence reference renders as caption text with a leading "·" and deep-links to its artifact. Citations are the product's signature component; they appear on every celebratory surface (Law 5).

---

## 3. Copy Tone: Clinical Warmth

Plain sentences. Data-derived claims. No exclamation marks anywhere in the product, including notifications and email subjects. Bad news is stated plainly with the frame "this is information." The product never cheers, never pleads, and never says anything it cannot cite.

Rules: 1) every claim about the user must be checkable against their own data; 2) numbers are stated, not characterized ("22% above your 90-day average," not "amazing progress"); 3) second person, present tense; 4) no idioms of urgency or loss ("don't lose your streak" is banned).

| # | Context | Example string |
| --- | --- | --- |
| 1 | Notification — verdict digest | "3 verdicts ready. On the agency hire you wrote: 'If we're still fixing their code in May, I was wrong' — it's May." |
| 2 | Rating drop — Blind Spot card | "You were 85% confident on vendor decisions; graded hit rate 55% across 6." |
| 3 | Streak break — freeze used | "A freeze covered yesterday. 1 remaining. Earned June 29 — weekly review." |
| 4 | Streak break — no freeze left | "The streak ended at 41. The 41 days of work are still on your ledger. One repair is open until Thursday 21:00 — it takes a real act." |
| 5 | Empty state — calibration curve | "Your calibration curve appears after 10 graded decisions — 3/10." |
| 6 | Comeback — day 7 | "2 verdicts came due. Your ledger holds 47 entries." |
| 7 | Receipt | "Deep work this month: 22% above your 90-day average." |
| 8 | Milestone card — day 30 | "Day 30. 26 acts, 2 rest days, 2 freezes. All on record." |
| 9 | Docket extension confirm | "Still unresolved — extended 30 days. Opens August 4. Open loops are honest." |
| 10 | Monthly Proof Report subject | "June: your overconfidence dropped 7 points." |

Calibration pairs — the wrong instinct next to the correct voice:

| Never write | Write instead |
| --- | --- |
| "Amazing work this week — you crushed it" | "Kept 5 of 6 promises. Graded 3 decisions." |
| "Don't lose your 41-day streak" | "Your ring closes in 3 hours. One act counts." |
| "Ouch — your rating took a hit" | "−18 → 1274. You were 85% confident; the outcome missed." |
| "We miss you — come back" | "2 verdicts came due. Your ledger holds 47 entries." |
| "You're so close — keep going" | "7/10 graded. The curve appears at 10." |

---

## 4. The Three Numbers

Only three persistent stats exist in Proof OS. There is no currency and no economy.

### 4.1 N1 — The Ring

One daily ring on the Today screen. It closes when any **single real act** completes:

- a completed checklist run
- a habit log
- a metric entry
- a decision captured (sealed)
- a verdict graded

**Opening the app never counts.** Reading, browsing, and editing settings never count. The streak count renders inside the ring in JetBrains Mono (data-lg). The ring close is one of the five motion moments (800 ms sweep, light haptic). Day boundaries are user-timezone-resolved (`proof-os-schema.sql`).

**Freezes — earned only.**

- +1 per completed weekly review.
- +1 for grading a decision on its due date (max 1 per week from this source).
- Bank maximum: 2.
- Auto-applied silently on a missed day. The user sees a one-line "freeze used" note the next morning (string 3, section 3) — never a guilt screen. Each freeze shows its provenance (earned date and source; `streak_freezes` table in `proof-os-schema.sql`).

**Operating Schedule — rest days.** Up to 2 pre-declared rest days per week, set in Settings. A rest day renders the ring as a dashed hairline with the label "Rest" and does not break the streak. Rest days must be declared before they occur; they cannot be applied retroactively.

**Repair.** One per 30 days. When a streak breaks with no freeze available, a 48-hour repair window opens. The streak is restored only by completing a real act named by the app — for example, grading an overdue verdict — never by tapping a button and never by paying. Window copy: "One repair is open until Thursday 21:00 — it takes a real act."

**Milestones.** 7 / 30 / 100 / 365. Each is acknowledged with a single understated card in the Today feed — hairline border, mono numerals, one line of ledger fact (string 8) — no confetti, no animation, no share prompt.

### 4.2 N2 — The Docket

The count of sealed decisions whose review date has arrived. This is the app's only badge-like count, and it is rendered as an ink numeral in a hairline pill — never a red dot.

- Each card shows: decision title, date made, and the original confidence % **blurred** (12px blur on the numeral). Confidence stays blurred until the grading flow is entered.
- Maximum 3 cards surfaced at once, oldest first. Additional due items collapse to a muted line: "+2 more behind these."
- Every card carries a guilt-free secondary action: **"Still unresolved — extend 30 days."** Extension costs nothing, moves no rating, and is logged honestly on the decision's history. Confirm copy is string 9. Loops stay open without stacking shame.

### 4.3 N3 — Judgment Rating

The prestige metric. It answers one question: is my judgment improving? The full math, which the implementation must reproduce exactly:

**Grading inputs.** At grading, the user scores the **outcome** against their recorded expected outcome: missed / partial / hit → `o ∈ {0, 0.5, 1}`. Separately they grade the **process** ("good decision independent of luck?"). The process grade **never** moves the rating — honest self-criticism costs exactly nothing.

**The update.**

```text
b  = (c − o)²                          Brier score; c = confidence at capture (0–1),
                                       locked at seal time, immutable
S  = 1 − 2b                            perfectly calibrated ≈ +1; confident miss ≈ −1
E  = 2 / (1 + e^−(R−1200)/350) − 1     par, clamped to [−0.2, 0.85]
R′ = R + K·(S − E)                     K = 40 for first 10 grades, then 16
```

**Guardrails.**

- Start: 1200 **provisional** — rendered with a tilde and a Glicko-style uncertainty band that narrows per grade ("~1200 ±150"). The tilde and band drop when the provisional period ends at 10 grades — the same K-factor switch, and the same moment the calibration curve unlocks (`rating_current.is_provisional` in `proof-os-schema.sql`).
- Floor: 1000 during the first 20 grades (continues past the provisional label, silently).
- Single-grade loss cap: −30.

**Weights.**

- **Seed decisions** (retro-graded, from onboarding or backfill) move the rating at **25% weight** and are tagged "seed" wherever they appear.
- **Sprint decisions** (review gap < 7 days) move the rating at **50% weight**; a maximum of 2 sprints count toward the calibration-curve unlock (section 5.5).

**The honesty guarantee.** The proper scoring rule means sandbagging confidence mathematically loses. To make this legible, the capture slider shows a live stake preview computed from the user's current R, K, par E, and the decision's weight class:

> "At 85%: right +9 / wrong −24"

The preview updates as the slider moves. It is the product's entire anti-gaming education — no tutorial needed.

**S reference values** (for implementation tests; `ΔR = weight · K · (S − E)`, then the loss cap and floor apply). S rewards the confidence-outcome match, not the outcome itself:

| Confidence c | Hit (o = 1) | Partial (o = 0.5) | Missed (o = 0) |
| --- | --- | --- | --- |
| 55% | +0.60 | +0.99 | +0.40 |
| 70% | +0.82 | +0.92 | +0.02 |
| 85% | +0.96 | +0.76 | −0.44 |
| 95% | +0.99 | +0.60 | −0.81 |

**Tiers** — every 200 points:

| Rating | Tier |
| --- | --- |
| < 1200 | Calibrating |
| 1200–1399 | Sound |
| 1400–1599 | Sharp |
| 1600–1799 | Shrewd |
| 1800–1999 | Master Operator |
| ≥ 2000 | Oracle |

**Never social.** No leaderboard, no comparison surface, no sharing surface except a user-initiated export. The rating never appears on the shareable Week Card image.

---

## 5. The Five Moments

The only expressive UI in the product. Each is specified as a screen-level flow with example copy.

### 5.1 M1 — Sealed Verdict

Grading is blind and two-step. The blindness prevents the user from anchoring on their old prediction while recording reality.

1. **Entry.** From a Docket card or a Verdict Drop notification. Header: decision title, "Sealed March 12." Confidence still blurred. One button: "Record what happened."
2. **Blind grading screen.** Original confidence, rationale, and expected outcome are hidden; factual context stays visible (title, date, decision summary, chosen option, context). The user records:
   - "What actually happened?" — free text.
   - Outcome grade from memory of their expectation: **Missed / Partial / Hit**.
   - Process grade: "Was this a good decision, independent of luck?" — with the caption "This never moves your rating."
3. **The seal breaks** (600 ms, medium haptic). A prediction-vs-reality diff renders: left column "You expected," right column "What happened," with the original confidence unblurring above it.
4. **The rating delta animates** (900 ms mono count-up). Gains and losses receive **identical production value** — same layout, same motion, same weight. A gain renders in `--rating-up`, a loss in `--rating-down` graphite.
5. **Blind Spot card (drops only).** A rating drop renders first as a Blind Spot card before the delta detail. Language rules: clinical, data-derived, pattern-level, no spin, delta visible and never hidden. Canonical form: "You were 85% confident on vendor decisions; graded hit rate 55% across 6." The card frames the drop as information, then shows "−18 → 1274."
6. **Revision.** One post-reveal revision of the outcome grade is allowed — the reveal may legitimately correct a faulty memory of the expectation. A revised grade is permanently marked **"revised after reveal"** on the decision record and in `rating_history`.
7. **Close.** Return to the Docket. If this was the first act of the day, the ring closes on return to Today.

### 5.2 M2 — Week Card

The AI weekly review (or its manual form fallback) always ends by composing a three-panel artifact — the card compose motion, 700 ms.

1. **Review completes** (conversation contract in `proof-os-ai-architecture.md`; manual form produces the same structured output).
2. **The card composes.** Three panels settle in:
   - **EVIDENCE** — counted facts: "Kept 5 of 6 promises. Graded 3 decisions. Deep work: 14.5 h."
   - **RECEIPT** — one verbatim quote from the user's own logs, cited: "'Shipped the migration before standup.' — Tuesday's checklist run."
   - **IDENTITY** — "I'm someone who ___." An identity line is **proposable only with ≥ 2 cited entries** rendered as footnotes on the card. The user accepts, edits, or declines; accepted lines update `users.identity_statement`.
3. **Hard-week variant.** Thin or bad weeks get an honest card titled "Evidence of a hard week": EVIDENCE states the real numbers ("Kept 2 of 6 promises. 1 decision graded."), RECEIPT still quotes something real, and IDENTITY offers a process-based line ("I'm someone who reviews bad weeks anyway") — still requiring 2 citations.
4. **Card wall.** Cards stack into a swipeable wall (screen: Card Wall), newest first.
5. **Share.** Each card exports as an image (1080×1350, ink-on-paper rendering). The Judgment Rating never appears on the exported image.
6. **The one insight.** The week's single pre-mined insight is delivered mid-conversation, only if it passes the quality bar of ≥ 2 concrete cited log entries verified by the rules layer (`proof-os-ai-architecture.md`). The Sunday notification teases the insight only if it exists; otherwise the standard review notification runs.

### 5.3 M3 — Verdict Zero (onboarding)

Session one, minutes 1–5. The user leaves with a real rating, two sealed decisions, one checklist, and a closed ring — all earned, none granted.

**Step 1 — Pick Your Proof (~15 s).** "Which of these is you?" Six first-person failure-mode cards plus a free-text option. Selection personalizes the checklist template pack, the suggested habit and metric, and the AI interview tone.

| Card copy (verbatim) | Template pack | Suggested habit / metric | AI tone |
| --- | --- | --- | --- |
| "I start strong and fade by week 3." | Morning startup, weekly restart | Daily anchor habit / consistency % | Brisk, momentum-focused |
| "I trust my gut, but I've never checked its batting average." | Decision pre-mortem | Decisions sealed / hit rate | Socratic, probing |
| "I build the perfect system, then don't run it." | Minimum viable day | Checklist run / runs per week | Blunt, action-first |
| "I say yes to everything and lose the week." | Weekly shutdown, saying-no | Commitments declined / deep work h | Structured, prioritizing |
| "I'm confident in the room and wrong in the postmortem." | Post-decision review | Verdicts graded / calibration gap | Precise, evidence-citing |
| "I'm busy every day and can't prove any of it mattered." | Evidence capture | Metric entry / one tracked number | Quiet, record-keeping |

**Step 1b — Connect your AI (~45 s).** Provider picker (Anthropic / OpenAI / Google / OpenRouter / custom OpenAI-compatible endpoint), key paste, model select, "Verify" test call. Framing copy: "Proof OS runs on your own AI — your key, your provider, your data." This step is **skippable**; skipping switches every AI step below to its structured-form variant — the flow still completes fully — and AI surfaces afterward show a one-line connect prompt, never a wall. Setup details in `proof-os-ai-architecture.md`.

**Step 2 — Verdict Zero.** The AI (or form) asks for a decision made 6+ months ago with a known outcome. Critically, it captures the confidence the user **had at the time, before asking what happened**: "Before we get to how it turned out — at the moment you decided, how sure were you?" Then the outcome, then the grade. The Judgment Rating is **born on screen**, tagged "seed," with the UI stating its weight plainly: "Seed decision — graded in hindsight, so it moves your rating at 25% weight." Display: "~1196 ±150 · Calibrating." (Reachable example: an 85%-confident decision graded as missed moves 1200 by 40 × 0.25 × −0.445 ≈ −4.5.)

**Step 2b — Integrity Constitution screen.** Immediately after the rating is born, one screen titled **"How the game can't lie to you"** presents the six laws (section 6). One button: "Understood."

**Step 3 — One Live Wire.** Seal one real open decision. The wax-seal animation runs (the flow's one flourish), and the confirmation states the actual review-due date: "Opens July 19. We'll come get you." Then the app asks for **one 48-hour micro-decision** — a small call with a checkable outcome inside two days ("Will the client sign by Friday?") — so the first real verdict lands on day 2. This is the mechanic behind the D1-return target in `proof-os-prd.md`.

**Step 4 — Checklist from a confession.** Prompt: "Finish this sentence: the way I usually blow it is ___." One sentence in; the AI drafts a 5–7 item checklist with one item nominated as the killer item. The save button stays disabled until the user **edits or deletes at least one item**. Disabled-state caption: "Edit or cut at least one item. Cut what isn't yours."

**Step 5 — The Receipt.** The closing screen inventories what was built, every line deep-linking to its artifact:

> Judgment Rating: ~1196, seed-tagged · 2 decisions sealed (opens July 7, July 19) · 1 checklist, 6 items, 1 killer item · Day 1 ring: closed.
> "Nothing here was given. Everything is checkable."

No welcome bonus, ever.

**Progressive disclosure.** Session one exposes only the decision journal, checklist drafting, and one habit toggle. The weekly review unlocks on the first Sunday — "It needs a week of you to work with." The calibration curve unlocks at 10 grades. Every lock states an honest data reason (unlock map in 5.5), and Settings offers one-tap **"Unlock everything."**

### 5.4 M4 — Receipts

A background rules engine watches metrics and habits for genuine milestones. It does not run on schedule-based praise; it runs on statistics.

**Rule types** (thresholds derived from the user's own variance, never global constants; σ computed over the user's trailing 90 days):

- **New 90-day maximum:** metric has ≥ 10 entries and the new value exceeds the prior 90-day max by ≥ 0.5σ.
- **Trend crossing:** trailing 7-day mean crosses above the trailing 90-day mean by ≥ 0.75σ, sustained 3 days.
- **Personal record:** best habit run length or best monthly checklist completion rate, requiring ≥ 30 days of history.

**Delivery.** A receipt fires as a full-screen takeover on the next app open — receipt stamp motion, 450 ms, medium haptic — with **the math on its face**: value, baseline, delta, window. Examples: "Deep work this month: 22% above your 90-day average." · "Net worth: highest entry in 90 days — 4.1% above the previous max, logged March 3." Dismissed receipts persist in the Receipts ledger with their `evidence_refs`.

**Restraint.** Hard limit ~2 receipts per metric per month. Receipts never push. When nothing real happened, the engine is silent — silence is the feature.

### 5.5 M5 — Unlocks & ghost states

No screen in Proof OS is ever blank. Every empty screen renders a **watermarked, desaturated EXAMPLE** of its week-6 self (token `--ghost`, diagonal "EXAMPLE" watermark), a **real progress meter**, and **exactly one CTA**.

**Unlock map** (each lock states its honest data reason; Settings → "Unlock everything" makes all surfaces live immediately, with the note "Sparse data renders sparse — that's the honest version"):

| Surface | Unlocks at | Honest reason shown |
| --- | --- | --- |
| Weekly review | First Sunday | "It needs a week of you to work with." |
| Calibration curve | 10 graded decisions (max 2 sprints count) | "Ten points make a curve. Fewer make noise." |
| Brier trendline | 25 graded decisions | "A trend needs 25 points before it stops lying." |
| Per-domain breakdown | 50 graded decisions | "Buckets under 5 grades produce fake patterns. 50 keeps them honest." |

**Insight statistics rules.** Insights fire only on buckets with n ≥ 5; below n = 10 they are hedged in copy ("early — n=7"); confidence intervals are always rendered on insight charts.

**Ghost-state inventory** — every empty state in the MVP:

| Surface | Ghost preview | Progress meter | The one CTA | Copy |
| --- | --- | --- | --- | --- |
| Calibration curve | Example curve, watermarked | "3/10 graded" | Grade what's due | "Your calibration curve appears after 10 graded decisions — 3/10." |
| Brier trendline | Example trendline | "12/25 graded" | Grade what's due | "Your Brier trendline appears after 25 graded decisions — 12/25." |
| Domain breakdown | Example domain table | "31/50 graded" | Seal a decision | "Per-domain calibration appears after 50 graded decisions — 31/50." |
| Docket (empty) | Example due card | Next-due date | Seal a decision | "Nothing is due. Your next verdict opens July 19." |
| Card Wall (empty) | Example Week Card | "Review unlocks Sunday" or "4/7 days logged" | Do today's one act | "Your first Week Card composes after Sunday's review." |
| Weekly review (locked) | Example review summary | "4/7 days of data" | Do today's one act | "It needs a week of you to work with. Unlocks Sunday." |
| Habits (empty) | Example 7-day grid | — | Add a habit | "One habit is enough to close the ring." |
| Metrics (empty) | Example sparkline | — | Add a metric | "Two entries make a line. Five make a trend." |
| Checklists (empty) | Example checklist | — | Draft from a confession | "Describe a failure in one sentence. Get a checklist." |
| Receipts ledger (empty) | Example receipt | — | Log today's metric | "Receipts print when a number beats your own baseline. Nothing yet — that's honest." |
| AI surfaces (no key) | Form variant shown live | — | Connect your AI | "Runs on your own key. Connect a provider in Settings." |

---

## 6. Integrity Constitution

The six laws, presented at onboarding on a single screen titled **"How the game can't lie to you"** (section 5.3, step 2b) and permanently available from Settings. The laws, verbatim:

1. Nothing counts from opening or reading the app — only completed acts.
2. Money can never buy a ring day, a freeze, or rating — ever.
3. Self-reports pay nothing: grading yourself "bad" costs exactly nothing vs "good"; emotional-state and review answers can never gate a reward (reward config is structurally unable to reference self-report values).
4. Confidence % and expected outcome are immutable once sealed.
5. Every celebratory moment carries a tappable receipt (`evidence_refs`, non-nullable).
6. Notifications only ever reference an artifact the user created (section 7).

**Onboarding presentation.** The screen renders the six laws as a numbered ledger list — hairline rules between laws, mono numerals, no illustration. Header: "How the game can't lie to you." Sub-header: "Six laws. They bind the product, not you." One button: "Understood." No checkbox, no scroll-to-accept theater. Laws 3 and 5 are enforced at the schema level (`proof-os-schema.sql`); law 6 is enforced by the template whitelist (section 7.2).

---

## 7. Notification System

### 7.1 The artifact-only constitution

A notification may fire only when it references a specific user-created artifact and deep-links to an action completable in ≤ 2 minutes. The four permitted triggers: a verdict due, a scheduled weekly review, an in-progress checklist run, and (opt-in only) a ring expiring within 3 hours. This constitution is structural: the notification service can only send from the whitelist below, and every template requires an artifact reference to render.

### 7.2 Template whitelist

| ID | Trigger | Example |
| --- | --- | --- |
| T1 | Single verdict due | "The agency hire opens today. You wrote: 'If we're still fixing their code in May, I was wrong.' Two minutes to grade it." |
| T2 | Verdict digest (2+ due) | "3 verdicts ready. On the agency hire you wrote: 'If we're still fixing their code in May, I was wrong' — it's May." |
| T3 | Weekly review ready | "Your review is ready. It has a week of you to work with." |
| T4 | Weekly review ready, insight exists | "Your review is ready. It found something in Tuesday's logs." |
| T5 | Checklist run in progress | "Pre-launch checklist: 2 items open from this morning's run." |
| T6 | Ring expiring within 3 h (opt-in) | "Your ring closes in 3 hours. One act counts." |
| T7 | Comeback, day 7 | "2 verdicts came due. Your ledger holds 47 entries." |
| T8 | Comeback, month boundary (email) | "Your ledger from June is intact: 47 entries, rating 1274. One verdict would reopen it." |

Structurally excluded, forever: guilt pushes, "we miss you," red-dot inflation, and any countdown not anchored to a user-set date.

### 7.3 Budget and digest

**1 push per day, hard.** Multiple due items collapse into a T2 digest. The digest always quotes one artifact verbatim.

### 7.4 Quiet hours, transparency, mute

Quiet hours default **on** (22:00–08:00 local, adjustable). Every push carries a **"why this?"** link explaining the exact trigger and artifact, plus a **per-trigger mute** — muting verdict-due pushes never touches review pushes.

### 7.5 Verdict Drops

Due decisions batch to a user-chosen ritual slot — default **Thursday 6pm** — as a Verdict Drop, maximum **2 drops per week**. Each drop quotes past-you verbatim from the sealed decision. The drop is the product's appointment mechanic: judgment becomes a ritual, not an interruption.

### 7.6 Comeback Protocol

- **Days 1–2 of absence:** freezes apply silently. No message.
- **Day 7:** one assets-not-absence message (T7): "2 verdicts came due. Your ledger holds 47 entries." It names what the user owns, never what they lost.
- **Next month boundary:** one email (T8).
- **Then silence.** No streak-death imagery at any point, in-app or in push.

### 7.7 Monthly Proof Report

Email on the 1st of each month. The subject line is a specific number: "June: your overconfidence dropped 7 points." Body: the month's ledger — verdicts graded, rating movement with its uncertainty band, ring record, one receipt if one fired — every line citing artifacts. **Sparse-month variant:** if the month has too little data for an honest number, the subject states one fact and the body pivots to exactly one re-entry action ("One verdict is waiting. It takes two minutes."). Delivery is billing-grade — outbox pattern, retries, delivery audit (`notification_outbox` in `proof-os-schema.sql`; NFR in `proof-os-prd.md`).

---

## 8. Screen Inventory

### 8.1 Information architecture

Five top-level destinations (bottom tab bar on mobile widths, left rail on desktop — Next.js responsive shell):

| Tab | Contains | Persistent indicator |
| --- | --- | --- |
| Today | The Ring, milestone cards, freeze-used notes, repair window | None |
| Docket | Due decisions (max 3 surfaced), extension action | Due count in a hairline ink pill — never red |
| Ledger | Checklists, habits, metrics, Receipts ledger | None |
| Review | Weekly review (AI or form), Week Card, Card Wall | None |
| Judgment | Judgment Rating dossier, calibration curve, Brier trendline, domain breakdown, rating export | None |

Settings opens from a gear on Today. Decision capture (the seal flow) is reachable from Today and Docket as the primary act; it is a full-screen sheet, not a tab. Deep links from notifications land directly on the target artifact (section 7.1), never on a tab root.

### 8.2 The inventory

Every MVP screen, with the one question it answers. A screen that cannot state its question does not ship.

| # | Screen | The one question it answers |
| --- | --- | --- |
| 1 | Onboarding — Pick Your Proof | Which failure mode is mine? |
| 2 | Onboarding — Connect your AI | Whose AI runs this? |
| 3 | Onboarding — Verdict Zero (capture) | What did I believe before I knew the outcome? |
| 4 | Onboarding — Verdict Zero (rating birth) | What is my judgment worth, on evidence? |
| 5 | Onboarding — Integrity Constitution | Why can I trust these numbers? |
| 6 | Onboarding — One Live Wire | What opens next, and when? |
| 7 | Onboarding — Checklist from a confession | What will I not drop tomorrow? |
| 8 | Onboarding — The Receipt | What did I just build? |
| 9 | Today (Ring home) | Did I do one real thing today? |
| 10 | The Docket | What is due for judgment? |
| 11 | Decision capture (seal flow) | What exactly do I believe right now, and how sure am I? |
| 12 | Decision detail (sealed) | What did I commit to, and when does it open? |
| 13 | Sealed Verdict — blind grading | What actually happened? |
| 14 | Sealed Verdict — reveal | How right was I? |
| 15 | Judgment Rating dossier | Is my judgment improving? |
| 16 | Calibration curve (unlock) | Where does my confidence exceed my accuracy? |
| 17 | Checklists list | Which systems do I run? |
| 18 | Checklist editor / AI draft | Which steps actually save me? |
| 19 | Checklist run | What is left before this counts? |
| 20 | Habits | Did I keep the promise today? |
| 21 | Metrics list | Which numbers am I tracking? |
| 22 | Metric detail | Which way is this number moving? |
| 23 | Weekly review (AI conversation / form fallback) | What actually happened this week? |
| 24 | Week Card | What does this week prove? |
| 25 | Card Wall | What am I accumulating? |
| 26 | Receipt (full-screen moment) | What did the data just confirm? |
| 27 | Receipts ledger | What has genuinely changed? |
| 28 | Settings — AI Provider | Which key and model do I run on? |
| 29 | Settings — Notifications | When may Proof OS speak? |
| 30 | Settings — Operating Schedule | Which days are rest days? |
| 31 | Settings — Unlocks | What is still locked, and why? |
| 32 | Settings — Data (export / delete) | How do I leave with everything? |

The Monthly Proof Report is an email, not a screen (section 7.7). The Blind Spot card, milestone cards, and ghost states are components of the screens above, specified in sections 4–5.

---

*End of document. Scope and metrics: `proof-os-prd.md`. AI contracts: `proof-os-ai-architecture.md`. Storage and integrity enforcement: `proof-os-schema.sql`.*
