# Proof OS — Full PRD, Data Model & AI Architecture
### From MVP to Full Product Vision

*Builds on the templates doc. This is the buildable spec: what to build, in what order, on what schema, with AI wired in from day one.*

---

## Part 1 — Product Requirements Document

### 1.1 Problem Statement

- People already know the techniques (checklists, journaling, weekly reviews) but start from a blank page every time and abandon them within weeks.
- Existing tools split the practice across 3+ disconnected apps (habit tracker, notes app, journal app), so nothing compounds into one visible record.
- Most "self-improvement" apps optimize for mood (affirmations, streaks) rather than evidence — which produces fragile confidence that collapses under the first real setback.
- Journaling apps almost never close the loop: you write a prediction and nobody makes you come back and grade it later, so no real calibration builds up.

### 1.2 Target User

- **Primary:** ambitious individual professionals, founders, and operators (25–45) already attempting some form of self-improvement tooling, unsatisfied with what exists.
- **Secondary (later expansion):** coaches and therapists who want a structured reflection tool to give clients between sessions.

### 1.3 Goals & Non-Goals

**Goals**
- G1 — Make the three practices low-friction enough to survive past the ~90-day point where journaling apps typically lose users.
- G2 — Produce a genuine calibration signal (were my decisions actually good, not just lucky) that the user can look back on.
- G3 — Differentiate through AI that removes friction from data entry, not AI as a bolted-on chatbot.

**Non-Goals (for now)**
- Not a general task manager or to-do app.
- Not a mood tracker or therapy replacement.
- Not a team/enterprise product — that's a Part 4 vision item, not MVP scope.
- Not streak-and-badge gamified — light visual encouragement is fine, but the core mechanic stays evidence, not dopamine.

### 1.4 Success Metrics

- **Activation:** % of signups completing a first weekly review within 7 days.
- **Retention:** % still doing a weekly review at week 4 and week 12.
- **Core loop health:** median checklist completion rate; median decisions logged per month.
- **AI differentiation:** % of weekly reviews done via the AI-conducted flow vs. the manual form, once both exist.

### 1.5 Core User Stories

- "When I make a decision that matters, I want to log my reasoning before I know the outcome, so I can honestly judge my own judgment later instead of rewriting history."
- "When my week ends, I want one guided session that pulls everything together, instead of manually reconstructing it from memory."
- "When I start a new routine, I want a lightweight checklist so I don't drop a critical step under stress."
- "When I'm tired and don't feel like filling out a form, I want to just talk through my week and have it structured for me."

### 1.6 Feature Scope by Phase

| Phase | Timeframe | Scope |
|---|---|---|
| **Phase 0 — MVP** | Weeks 1–8 | Checklist builder + daily run tracking · decision journal with review-date reminders · **AI-conducted weekly review (chat)** · **AI-assisted decision entry** (probing questions, auto-structuring) · **AI checklist drafting** from a plain-language description · habit tracker · metric/net-worth tracking |
| **Phase 1 — Insight Layer** | Weeks 9–16 | Scheduled AI pattern-insight generation (weekly + monthly) · decision calibration dashboard · reminder system (email/push) for decisions due for review |
| **Phase 2 — Voice + Mobile** | Months 5–8 | Voice-native AI review (in-app, browser/mobile mic — not telephony) · mobile app · proactive check-ins ("3 decisions are due for review this week") |
| **Phase 3 — Vision** | Months 9+ | B2B2C: coaches managing client cohorts · team/company checklist libraries · public API for logging wins/decisions from other tools · community checklist template marketplace |

Note the AI features are in **Phase 0**, not deferred — that reflects your instruction directly. The one deliberate exception is voice, addressed in 3.6 below with the reasoning made explicit rather than just assumed.

### 1.7 Non-Functional Requirements

- **Privacy is the load-bearing requirement, not an afterthought.** This product stores people's private reasoning about their own decisions, financial numbers, and moments of self-doubt. Encryption at rest and in transit, strict per-user data isolation, and a clear one-click export/delete flow are non-negotiable from Phase 0, not a "later" item.
- **No training on individual user content without explicit opt-in.** State this plainly in the product, not buried in a ToS.
- **Reminder reliability.** A missed "decision due for review" notification quietly breaks the entire calibration mechanism — this needs the same reliability bar as a billing system, not a "best effort" notification.
- **Conversational latency.** The chat-based AI review needs to feel like a conversation, not a form with extra steps — sub-2-second response turnaround is the bar for Phase 0; voice in Phase 2 needs sub-1-second, which is the same target you've already worked toward on the Gemini Live side.
- **Offline resilience** for the daily checklist-running flow specifically — a morning checklist should still work on a weak connection.

### 1.8 Risks & Open Questions

- **Trust risk:** will people trust an AI with their private decision reasoning? Mitigate with visible, plain-language privacy commitments and, later, an optional local-only mode.
- **Cold-start risk:** zero value until 1–2 weeks of use exist. Mitigate by shipping a small library of default checklists so day one isn't a blank page.
- **Retention risk:** this category has notoriously bad long-term retention industry-wide. The AI-conducted review is the main lever for reducing friction enough to beat the typical curve — if it doesn't measurably outperform the manual form in Phase 0 data, that's a signal to revisit the whole differentiation thesis before investing further.

---

## Part 2 — Data Model

### 2.1 Entity Overview

Fourteen tables, all scoped to `user_id` (no multi-tenancy complexity needed yet — this is B2C, one user's data belongs to that user, full stop):

- **`users`** — root entity, holds the identity statement.
- **`checklists` → `checklist_items` → `checklist_runs` → `checklist_run_items`** — a checklist is a template; a run is one day's execution of it; run_items track per-step completion.
- **`habits` → `habit_logs`** — simple daily boolean tracking.
- **`metric_definitions` → `metric_entries`** — generic time series, covers net worth, deep-work hours, or anything else the user wants to track as a number over time.
- **`decision_entries` → `decision_reviews`** — the decision journal; a decision is logged once, reviewed (potentially more than once, though MVP assumes one review) later.
- **`ai_review_sessions`** — raw transcript + extraction metadata for any AI-conducted interview (weekly review, decision capture, or checklist debrief).
- **`weekly_reviews`** — the structured output of a week, optionally linked back to the AI session that produced it.
- **`ai_insights`** — scheduled pattern-synthesis output, decoupled from any single session.

The full runnable schema is in the companion file `proof-os-schema.sql`. Key excerpt for reference:

```sql
CREATE TABLE decision_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision_date DATE NOT NULL,
  decision_summary TEXT NOT NULL,
  context TEXT,
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  chosen_option TEXT NOT NULL,
  chosen_rationale TEXT,
  expected_outcome TEXT NOT NULL,
  confidence_pct SMALLINT CHECK (confidence_pct BETWEEN 0 AND 100),
  key_assumptions TEXT,
  emotional_state TEXT CHECK (emotional_state IN ('calm','rushed','pressured','excited','tired','other')),
  review_due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','reviewed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE decision_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_entry_id UUID NOT NULL REFERENCES decision_entries(id) ON DELETE CASCADE,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actual_outcome TEXT NOT NULL,
  was_good_decision BOOLEAN,
  lesson TEXT
);
```

### 2.2 Key Design Decisions & Tradeoffs

- **`decision_reviews` is a separate table, not fields on `decision_entries`.** Costs a join. Buys the option of a 30-day check-in and a deeper 90-day one without a schema change — a real pattern, since first impressions of an outcome are often wrong. If you're certain you'll only ever want one review per decision, collapsing it into columns on `decision_entries` is simpler; I'd keep it separate given how central "come back and grade yourself" is to the whole product thesis.
- **JSONB arrays for `wins`, `promises_kept`, `options`, etc., instead of normalized child tables.** Simpler for MVP, and you're not going to run complex relational queries against individual wins. Revisit only if a feature later needs to query *inside* these arrays at scale (e.g., "show me all wins mentioning 'client'" — doable with JSONB but slower than a real table).
- **One `checklist_run` per `checklist` per day** (`UNIQUE (checklist_id, run_date)`). Simplifies the MVP mental model — "did I run my morning checklist today, yes/no." If someone genuinely needs to run the same checklist twice in a day, this constraint has to go; I'd leave it in until real usage tells you it's wrong.
- **UUID primary keys throughout.** Matches the pattern you already use elsewhere — future-proofs against needing to merge data across services or shard later, at the cost of slightly larger indexes than serial ints. Worth it here.
- **No multi-tenancy scaffolding.** Deliberately simpler than the CallLive.ai architecture — this is single-user-owns-their-data B2C, not client/customer-tier WABA-style ownership. Don't borrow that complexity here; it isn't needed yet, and Phase 3's coach/team model is a genuinely different shape (a coach *viewing* a client's data isn't the same problem as a client and customer *sharing* a WhatsApp number), best designed when you actually get there.

### 2.3 Useful Queries

```sql
-- Decisions due for review this week
SELECT * FROM decision_entries
WHERE user_id = $1
  AND status = 'pending_review'
  AND review_due_date BETWEEN CURRENT_DATE AND CURRENT_DATE + INTERVAL '7 days';

-- Calibration score (see decision_calibration view in the schema file)
SELECT * FROM decision_calibration WHERE user_id = $1;

-- Habit completion, trailing 7 days (see habit_completion_7d view)
SELECT * FROM habit_completion_7d WHERE user_id = $1;
```

---

## Part 3 — AI Integration Architecture (Day 1)

### 3.1 Where AI Shows Up, From Day One

1. **AI-conducted weekly review (chat)** — a guided conversational interview replaces the static form.
2. **AI-assisted decision capture** — probes with clarifying questions ("what would make you wrong here?") if your first answer is thin, then structures it into the schema.
3. **AI checklist drafting** — describe a failure mode in plain language, get a first-draft 5–9 item checklist with a killer item flagged, edit before saving. This directly solves the cold-start blank-page problem from 1.8.
4. **Scheduled pattern insights** — weekly/monthly synthesis across your logged data ("most of your broken promises this month were the Monday deep-work block specifically").

### 3.2 The Two-Pass Pattern

Don't try to force a single API call to be both conversational *and* strictly structured — those pull against each other. The clean pattern is two passes:

- **Pass 1 (conversational):** a normal multi-turn chat, no format constraints, natural language guiding the person through the review questions.
- **Pass 2 (extraction):** once the conversation is flagged complete, one more call sends the full transcript with an instruction to extract it into your schema — this time using Anthropic's **structured outputs** feature (`output_config.format`, now generally available, including on both Sonnet 5 and Haiku 4.5), which compiles your JSON schema into a grammar that constrains generation — the model cannot produce tokens that would violate the shape you define. This is meaningfully more reliable than prompting a model to "please return valid JSON" and hoping.

Example extraction call:

```javascript
const extraction = await client.messages.create({
  model: "claude-sonnet-5",
  max_tokens: 1000,
  messages: [
    { role: "user", content: `Extract the structured weekly review from this transcript:\n\n${transcript}` }
  ],
  output_config: {
    format: {
      type: "json_schema",
      schema: {
        type: "object",
        properties: {
          wins: { type: "array", items: { type: "string" } },
          promises_kept: { type: "array", items: { type: "string" } },
          promises_broken: { type: "array", items: { type: "string" } },
          top_3_next_week: { type: "array", items: { type: "string" } },
          saying_no_to: { type: "string" },
          drained_by: { type: "string" },
          energized_by: { type: "string" },
          identity_sentence: { type: "string" }
        },
        required: ["wins", "promises_kept", "promises_broken", "top_3_next_week", "identity_sentence"],
        additionalProperties: false
      }
    }
  }
});
```

Two honest caveats worth building around rather than discovering in production:
- Structured outputs don't enforce numeric or length constraints (a `top_3_next_week` array isn't guaranteed to stop at 3 items just because you'd like it to) — validate/truncate defensively in your application layer rather than trusting the schema alone.
- A safety refusal overrides schema compliance — you'll get a 200 response that doesn't match your schema in the rare case Claude declines something. Handle that as a distinct case, not a parse error.

The same two-pass shape applies to decision capture and checklist drafting — conversational pass, then a schema-constrained extraction pass matching the relevant table.

### 3.3 Model Selection & Routing

| Task | Model | Why |
|---|---|---|
| Conversational weekly review, decision-capture probing | `claude-sonnet-5` | Needs to hold context, ask good follow-up questions, feel like a person conducting an interview — not just classify or extract. |
| Extraction passes (JSON structuring) | `claude-sonnet-5` | Same call quality matters here too — extraction from open-ended conversation benefits from stronger reasoning, not just pattern matching. |
| Weekly/monthly pattern insight synthesis | `claude-haiku-4-5-20251001` | Straightforward synthesis over already-structured data (not raw conversation) — Haiku is well-suited and meaningfully cheaper here. |
| Deepest quarterly zoom-out synthesis (optional, Phase 1+) | `claude-opus-4-8` | Only if you want materially deeper synthesis for the once-a-quarter review — likely not necessary for weekly/monthly, worth testing before committing to the extra cost. |

Reuse the same system prompt across sessions where possible (the weekly-review interview prompt, the checklist-drafting prompt) — Anthropic's prompt caching gives roughly a 90% discount on cache-hit input tokens, which matters at any real scale.

### 3.4 Illustrative Cost Model

Rough token-math per active user per month, current published API pricing (Haiku 4.5 at $1/$5 per million input/output tokens; Sonnet 5 at introductory $2/$10 per million tokens through August 31, 2026, stepping to standard $3/$15 after):

| Feature | Monthly volume (assumed) | Est. cost @ intro pricing | Est. cost @ standard pricing |
|---|---|---|---|
| Weekly AI review (conversation + extraction) | 4 | ~$0.14 | ~$0.22 |
| Decision journal AI assist | 8 entries | ~$0.06 | ~$0.08 |
| Checklist drafting | 2 checklists | ~$0.01 | ~$0.01 |
| Pattern insights (Haiku) | 4 | ~$0.02 | ~$0.02 |
| **Total** | | **~$0.23/user/month** | **~$0.33/user/month** |

This is back-of-envelope, not a quote — it assumes ~8,500 input / ~1,900 output tokens per weekly review call pair, ~1,500/~400 per decision entry, and doesn't yet account for prompt-caching savings on the reusable system-prompt portion (which would push the real number toward the lower end). The practical takeaway: even a $5–10/month price point comfortably covers Phase 0's AI costs with room for infrastructure. Since your MVP timeline likely lands before August 31, 2026, you'll build initial unit economics against the cheaper introductory Sonnet 5 rate — worth explicitly re-checking margins once standard pricing takes effect. Verify current figures at the official pricing page before finalizing your model, since rates do change: platform.claude.com/docs/en/about-claude/pricing

### 3.5 Voice AI — Day One or Fast-Follow?

Chat-based AI ships in Phase 0, per your instruction — no debate there. Voice specifically I'd put in Phase 2, and here's the honest reasoning rather than just asserting it:

- Voice adds real latency, cost, and turn-taking complexity (barge-in handling, silence detection) on top of everything else Phase 0 already has to get right.
- It's also a **different problem than your day job**, worth naming explicitly: CallLive.ai's voice stack is telephony (Exotel AgentStream, PSTN audio) — this product's voice would be in-app, browser/mobile microphone over WebRTC, no carrier involved. The turn-taking and latency-budget instincts transfer directly from your Gemini Live work; the transport layer doesn't.
- Shipping chat first gives you real data on whether the *conversational interview* concept works at all before adding the more expensive voice layer on top of an unproven concept.

That said — given you already have production experience with exactly this kind of real-time pipeline, voice-from-day-one is genuinely more feasible for you than for a typical founder attempting this cold. If you'd rather take that bet deliberately (differentiation arrives faster, at the cost of a riskier MVP timeline), that's a reasonable call to make with eyes open — just make it a decision you log in your own Decision Journal, confidence percentage and all.

### 3.6 Privacy & Data-Use Posture for AI

- No individual user content used for model training without explicit, separate opt-in.
- Transcripts and structured extractions encrypted at rest.
- Clear, one-click data export and deletion — including the ability to delete an individual decision entry or review, not just the whole account.
- State the privacy posture in plain language in the product itself, not only in a ToS nobody reads.

---

## Part 4 — MVP → Vision Roadmap

**Phase 0 — MVP (Weeks 1–8)**
Checklist builder + runs · habit tracker · metric/net-worth tracking · decision journal with review reminders · AI-conducted weekly review (chat) · AI-assisted decision capture · AI checklist drafting. Ship with a small default checklist library so day one isn't blank.

**Phase 1 — Insight Layer (Weeks 9–16)**
Scheduled pattern insights (weekly + monthly, Haiku-powered) · decision calibration dashboard · reliable reminder delivery (email/push) for decisions due.

**Phase 2 — Voice + Mobile (Months 5–8)**
In-app voice-conducted review · mobile app · proactive check-ins.

**Phase 3 — Vision (Months 9+)**
Coaches/therapists managing client cohorts (B2B2C) · team/company checklist libraries · public API for other tools to log wins/decisions · community checklist template marketplace.

**Explicitly not building early (protect the MVP from scope creep):**
- No team/multi-tenant data model until Phase 3 actually demands it.
- No gamification layer (streaks, badges) as a core mechanic — visual encouragement only, never the point.
- No general-purpose task manager — resist the pull to become a to-do app.
- No local-only/offline-first architecture in Phase 0 — real if trust becomes a blocker, premature before you have users telling you it is.

---

## Part 5 — Tech Stack Summary

| Layer | Choice | Why |
|---|---|---|
| Backend | NestJS | Matches your existing production stack. |
| Database | PostgreSQL via Supabase | Matches your existing stack; schema above is Supabase-ready. |
| Frontend | React / Next.js | Matches your existing stack. |
| AI (conversational + extraction) | Claude Sonnet 5 (`claude-sonnet-5`) | Best balance of conversational quality and cost for this workload. |
| AI (cheap synthesis) | Claude Haiku 4.5 (`claude-haiku-4-5-20251001`) | Pattern insights over already-structured data don't need Sonnet-level reasoning. |
| Voice (Phase 2) | Browser/mobile WebRTC + your existing Gemini Live / ElevenLabs patterns | Concepts transfer from CallLive.ai; transport layer is new (in-app, not telephony). |
| Jobs/reminders | Redis-backed queue | You already run this pattern in production. |

---

Two companion files: this spec, and `proof-os-schema.sql` (the runnable schema, ready to execute against a fresh Supabase/Postgres instance).
