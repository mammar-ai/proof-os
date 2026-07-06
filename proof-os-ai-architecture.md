# Proof OS — AI Architecture (BYOK Multi-Provider)

**Status:** Approved for build — **partially implemented** (Milestone 4 continuation is the only remaining milestone in the whole project; Milestones 0-3, 5, 6, and 7 are done). Live: §2/§3 (`ai_provider_configs` CRUD, AES-256-GCM encryption, verify-on-save), §4 (the `LlmAdapter` layer, all 5 providers — only Google/Gemini live-verified so far), §5.3 (checklist drafting, end to end, now archetype-tone-aware per the M5 Continuation). Not yet implemented: §5.1 (weekly review, including the Week Card artifact it composes), §5.2 (decision capture's AI variant), §6 (insight mining), true SSE streaming (§7), and live-verifying the other 4 adapters. Milestone 5's onboarding flow reuses this same infrastructure as-is (the "Connect your AI" step and the checklist-from-confession step both call the existing provider-config and checklist-drafting code below) — no new AI architecture scope was added by M5. Milestone 6 built a full notification system (a separate doc's §7) whose `NotificationSender` is currently a logging stub — connecting a real push/email provider is now part of this remaining milestone's scope too. See `CLAUDE.md` / `AGENTS.md` for current progress and exactly what's left.
**Companion documents:** `proof-os-prd.md` (scope, metrics, NFRs) · `proof-os-experience-design.md` (screen-level flows, copy, onboarding script) · `proof-os-schema.sql` (runnable schema; tables referenced below)
**Stack:** NestJS backend · PostgreSQL via Supabase · Next.js frontend

---

## 1. Overview: BYOK-Only MVP

All AI in Proof OS runs on the user's own credentials: their API key, their chosen provider, their chosen model. There is no server-side AI spend, no shared pool key, and no hosted inference tier in the MVP (a hosted tier is a Phase 2+ monetization option, out of scope here).

Three consequences drive the whole design:

1. **The app must be fully usable with no key at all.** Every AI-conducted flow (weekly review, decision capture, checklist drafting) has a structured-form manual variant of equal standing. AI removes friction; it never gates a feature. AI surfaces without a key show a one-line connect prompt — never a wall (see §8).
2. **The adapter layer must normalize five provider shapes** (Anthropic, OpenAI, Google, OpenRouter, custom OpenAI-compatible) behind one NestJS interface, because the product cannot dictate which provider a user brings (§4).
3. **Key custody is a trust-critical obligation.** The user is handing over a billable credential; handling it carelessly would contradict the product's own evidence-over-affirmations posture (§3).

Success metric owned by this document (targets in `proof-os-prd.md`): BYOK key connected within the first session ≥ 50%.

---

## 2. Provider Setup UX

Provider setup appears in two places: **Settings → AI Provider**, and **onboarding step 1b** ("Connect your AI", ~45 seconds, skippable). The onboarding framing line: "Proof OS runs on your own AI — your key, your provider, your data." Skipping switches every subsequent AI step in Verdict Zero onboarding to its structured-form variant; the flow still completes, and AI surfaces show a one-line connect prompt afterward. Full onboarding script is in `proof-os-experience-design.md`.

### 2.1 Setup flow

1. **Provider picker** — Anthropic / OpenAI / Google / OpenRouter / Custom (OpenAI-compatible base URL). Selecting Custom exposes a base-URL field.
2. **Key paste** — single masked input. The key is sent once over TLS, encrypted server-side (§3), and never displayed again.
3. **Verify** — a minimal test call against the chosen provider runs on save (§3.4). Failure blocks the save with the provider's error surfaced plainly (invalid key vs. quota vs. network).
4. **Masked display** — after save, the client only ever sees provider name, model selection, and the key's last 4 characters.
5. **Model selection** — a curated list per provider, plus a free-text model ID override for users who want a model not on the list.
6. **Background model (optional)** — a second, typically cheaper model used only for scheduled insight mining (§6). If unset, the default model is used for everything.

One default provider config per user. The record lives in `ai_provider_configs` (see `proof-os-schema.sql`): provider, encrypted key, base URL (custom only), model, optional background model.

### 2.2 Model catalogs are data, not code

Curated model lists change on provider release cadence, not on Proof OS deploy cadence. The catalog is **config-driven data** — a database table or remotely-fetched config document — editable without a code deploy. Hardcoding model IDs into the frontend or adapter layer is a defect: catalogs must be updatable the day a provider ships or deprecates a model.

Example catalog entries, current as of mid-2026 (illustrative — the live catalog is the source of truth):

| Provider | Curated defaults | Suggested background model |
| --- | --- | --- |
| Anthropic | `claude-sonnet-5` | `claude-haiku-4-5` |
| OpenAI | `gpt-5` family (e.g. `gpt-5`, `gpt-5-mini`) | `gpt-5-mini` |
| Google | `gemini-2.5` family (e.g. `gemini-2.5-pro`, `gemini-2.5-flash`) | `gemini-2.5-flash` |
| OpenRouter | passthrough IDs (e.g. `anthropic/claude-sonnet-5`) | user's choice |
| Custom | free-text only | free-text only |

The free-text override always works regardless of catalog state, so a stale catalog degrades UX but never blocks a user.

---

## 3. Key Security

The API key is the most sensitive credential the product holds. Rules, all non-negotiable:

1. **Encryption at rest: AES-256-GCM**, using an app-level data-encryption key managed by a KMS (Supabase Vault or a cloud KMS; the wrapping key never touches application code or the database). Ciphertext, IV, and auth tag are stored in `ai_provider_configs`; plaintext exists only transiently in backend memory during an outbound provider call.
2. **Never logged.** Request/response logging, error reporting, and APM must redact the key field structurally (denylist at the logger serializer level), not by convention. A key appearing in any log is a sev-1 incident.
3. **Never returned to the client after save.** No API response contains the key in any form except the last-4 mask. There is no "reveal" affordance.
4. **Server-side use only.** The browser never calls a provider directly with the user's key. All provider traffic originates from the NestJS backend.
5. **Verify-on-save.** Every save triggers a minimal live test call; a key that fails verification is not persisted.
6. **Hard delete.** "Remove key" deletes the ciphertext row immediately — no soft-delete, no retention window. Runtime auth failures (revoked key) mark the config invalid and prompt re-entry (§8); they never silently retry indefinitely.

---

## 4. Adapter Layer

One NestJS `LlmAdapter` interface, one adapter implementation per provider. Two methods:

```typescript
interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ConverseChunk {
  type: 'token' | 'done';
  text?: string; // present on 'token'
}

interface LlmAdapter {
  /** Pass 1: multi-turn conversation, streamed. */
  converse(
    messages: LlmMessage[],
    system: string,
  ): AsyncIterable<ConverseChunk>;

  /** Pass 2: schema-constrained extraction over a completed transcript. */
  extract(
    transcript: string,
    jsonSchema: object, // JSON Schema, translated per provider
  ): Promise<unknown>;   // raw parsed JSON; zod validation happens above the adapter
}
```

Adapters: `AnthropicAdapter`, `OpenAiAdapter`, `GeminiAdapter`, `OpenRouterAdapter`, `OpenAiCompatibleAdapter` (custom base URL). A factory resolves the adapter from the user's `ai_provider_configs` row per request. OpenRouter and custom endpoints reuse the OpenAI wire shape.

### 4.1 Structured-output normalization per provider

| Provider | Mechanism for `extract()` |
| --- | --- |
| Anthropic | `output_config.format` with `type: "json_schema"` — schema compiled to a grammar constraining generation |
| OpenAI | `response_format: { type: "json_schema", json_schema: { strict: true, ... } }` |
| Google (Gemini) | `generationConfig.responseSchema` + `responseMimeType: "application/json"` |
| OpenRouter | OpenAI shape (`response_format` json_schema); support varies by routed model |
| Custom OpenAI-compatible | OpenAI shape if the endpoint supports it; otherwise instruction-based JSON prompting with strict downstream validation |

### 4.2 Defensive post-validation — always, on every provider

Provider schema modes constrain **shape**, not semantics. Two failure classes must be engineered for rather than discovered in production:

- **Length and numeric constraints are not enforced by any provider's schema mode.** `minItems`/`maxItems`, string lengths, and integer ranges may be ignored even in "strict" modes. Every `extract()` result is validated with **zod** above the adapter, regardless of provider. Where safe, the validator repairs (truncate `top_3_next_week` to 3 items); where not safe (out-of-range `confidence_pct`, wrong killer-item count), the result is rejected and the repair/fallback path runs (§8).
- **Safety refusals arrive as HTTP 200 responses that fail the schema.** A refusal is not malformed JSON; it is a distinct condition with distinct handling. Adapters detect refusal signals (Anthropic `stop_reason: "refusal"`, OpenAI `refusal` field, Gemini finish/safety metadata, or a refusal-shaped plain-text body from a custom endpoint) and throw `RefusalError` — never `SchemaValidationError`.

```typescript
class RefusalError extends Error {
  constructor(public readonly provider: string, public readonly detail?: string) {
    super('Provider declined to complete the request');
  }
}

class SchemaValidationError extends Error {
  constructor(public readonly zodIssues: unknown, public readonly raw: unknown) {
    super('Extraction failed schema validation');
  }
}

// Service-layer contract above the adapter:
type ExtractOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; kind: 'refusal' | 'schema' | 'provider_error'; recoverable: boolean };
```

On `SchemaValidationError`, the service makes **one** automatic repair attempt (re-prompt with the zod issues appended); a second failure falls through to the degradation path. `RefusalError` is never blind-retried.

### 4.3 Capability probing at verify time

The verify-on-save test call (§3.5) doubles as a capability probe, recorded on the provider config:

- **Structured-output support.** For OpenRouter and custom endpoints, the probe attempts a trivial `response_format` json_schema request. If unsupported, the config is flagged and `extract()` for that adapter falls back to instruction-based JSON prompting — the zod layer (§4.2) is identical either way, so callers never branch on this.
- **Streaming support.** The probe confirms SSE streaming works end-to-end. A non-streaming custom endpoint is still usable: `converse()` degrades to buffered single-chunk delivery, and the UI shows a typing indicator instead of token flow.

Probe results are re-checked whenever the user changes model or base URL, since capabilities are per-model, not per-provider.

---

## 5. The Two-Pass Pattern

A single call cannot be both a good conversation and strict structured output — the constraints pull against each other. Every conversational flow therefore runs two passes:

- **Pass 1 — `converse()`:** a natural multi-turn interview, no format constraints, streamed to the client. The transcript persists turn-by-turn in `ai_review_sessions` (so an abandoned or failed session loses nothing).
- **Pass 2 — `extract()`:** when the interview is flagged complete, one schema-constrained call turns the full transcript into a structured draft. **The extraction is always a draft**: the user reviews and confirms it before anything is saved as a record. Nothing is sealed by the model — `confidence_pct` and `expected_outcome` become immutable only when the user seals the decision (Integrity Constitution, `proof-os-experience-design.md`).

The three flows and their exact extraction schemas:

### 5.1 Weekly review → `weekly_reviews`

Pass 2 input includes the transcript **plus a manifest of the week's log entries** (id, type, date, snippet) so `identity_citations` can reference real rows. The identity sentence is proposable on the Week Card only if the rules layer (§6) resolves ≥ 2 citations against the database.

```json
{
  "type": "object",
  "properties": {
    "wins": { "type": "array", "items": { "type": "string" } },
    "promises_kept": { "type": "array", "items": { "type": "string" } },
    "promises_broken": { "type": "array", "items": { "type": "string" } },
    "top_3_next_week": { "type": "array", "maxItems": 3, "items": { "type": "string" } },
    "saying_no_to": { "type": "string" },
    "drained_by": { "type": "string" },
    "energized_by": { "type": "string" },
    "identity_sentence": { "type": "string" },
    "identity_citations": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "entry_type": { "type": "string", "enum": ["checklist_run", "habit_log", "metric_entry", "decision_entry", "decision_review"] },
          "entry_id": { "type": "string" },
          "quote": { "type": "string" }
        },
        "required": ["entry_type", "entry_id", "quote"],
        "additionalProperties": false
      }
    }
  },
  "required": ["wins", "promises_kept", "promises_broken", "top_3_next_week", "identity_sentence", "identity_citations"],
  "additionalProperties": false
}
```

### 5.2 Decision capture → `decision_entries`

Fields match `decision_entries` in `proof-os-schema.sql`. The interview probes thin answers ("what would make you wrong here?") and always elicits a tripwire — a falsifiable condition the user names in advance.

```json
{
  "type": "object",
  "properties": {
    "decision_summary": { "type": "string" },
    "context": { "type": "string" },
    "options": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "label": { "type": "string" },
          "description": { "type": "string" }
        },
        "required": ["label"],
        "additionalProperties": false
      }
    },
    "chosen_option": { "type": "string" },
    "chosen_rationale": { "type": "string" },
    "expected_outcome": { "type": "string" },
    "confidence_pct": { "type": "integer", "minimum": 0, "maximum": 100 },
    "key_assumptions": { "type": "string" },
    "tripwire": { "type": "string" },
    "emotional_state": { "type": "string", "enum": ["calm", "rushed", "pressured", "excited", "tired", "other"] },
    "review_due_date": { "type": "string", "format": "date" }
  },
  "required": ["decision_summary", "options", "chosen_option", "expected_outcome", "confidence_pct", "review_due_date"],
  "additionalProperties": false
}
```

The confirm-and-seal screen renders the draft with the confidence slider live (including the Judgment Rating stake preview); the user's final slider position, not the extraction, is what gets locked at seal time. `emotional_state` is context for later self-review only — by Integrity Constitution rule 3, no self-report value can ever feed the reward engine.

### 5.3 Checklist drafting → `checklists` + `checklist_items`

One plain-language failure description in, a 5–9 item draft out, with exactly one nominated killer item and its rationale. (The Verdict Zero onboarding variant prompts for 5–7 items; the schema bound stays 5–9.) The user must edit or delete at least one item before saving — enforced by the UI, not the model.

```json
{
  "type": "object",
  "properties": {
    "name": { "type": "string" },
    "trigger_description": { "type": "string" },
    "checklist_type": { "type": "string", "enum": ["do_confirm", "read_do"] },
    "items": {
      "type": "array",
      "minItems": 5,
      "maxItems": 9,
      "items": {
        "type": "object",
        "properties": {
          "content": { "type": "string" },
          "is_killer_item": { "type": "boolean" }
        },
        "required": ["content", "is_killer_item"],
        "additionalProperties": false
      }
    },
    "killer_rationale": { "type": "string" }
  },
  "required": ["name", "trigger_description", "checklist_type", "items", "killer_rationale"],
  "additionalProperties": false
}
```

Zod post-validation enforces what schema modes will not: 5–9 items, **exactly one** `is_killer_item: true`, non-empty `killer_rationale`.

---

## 6. Insight Quality Bar

Scheduled insight mining (weekly, using the background model if configured) pre-computes the **one** candidate pattern the weekly review may deliver mid-conversation, and that the Sunday notification may tease.

**The gate is a rules layer, not the model.** A mined pattern is eligible for teasing or delivery only if the rules layer independently verifies **≥ 2 concrete log-entry citations** — each citation must resolve to a real row in the user's data, and the claimed values must match. The model proposes; deterministic code verifies. If no candidate clears the bar, the honest fallback copy runs ("Nothing cleared the evidence bar this week — that changes as the ledger grows") and the Sunday notification carries no tease. A model-asserted pattern with unverifiable citations is discarded, never softened into vaguer copy.

Statistical floors, enforced by the same rules layer: insights fire only on buckets with **n ≥ 5**; any insight on a bucket below **n = 10** renders hedged language and its confidence interval.

**Insight tier ladder by data volume** — shown to the user in-product, so locked tiers read as honest data requirements rather than arbitrary gates:

| Tier | Unlocks | Example shape |
| --- | --- | --- |
| Descriptive | week 1–2 | "You logged 4 of 5 planned deep-work blocks." |
| Correlational | week 4+ | "Broken promises cluster on days after late habit logs." |
| Calibration-by-context | week 8+ | "Your confidence runs 15 points hot on hiring decisions specifically." |
| Longitudinal | quarter+ | "Q2 overconfidence down 7 points versus Q1." |

Insight output is stored in `ai_insights` with its citation set; the citation set is what the Week Card and notifications render as tappable receipts.

---

## 7. Latency and Streaming

- **Conversation (Pass 1): sub-2-second first token** is the target. `converse()` streams from the provider; NestJS relays tokens to the Next.js client over SSE. Time-to-first-token is measured per provider config and surfaced in diagnostics.
- **Extraction (Pass 2) is async-tolerable.** It runs as a queued job after the interview ends. The user sees the draft when it lands; seconds of delay are acceptable, and retries with backoff are safe because the input transcript is already persisted.
- **Scheduled insight mining** is fully offline (cron/queue), the least latency-sensitive workload, and the reason the cheaper background model option exists.
- **Prompt caching** — the reusable system prompts (weekly-review interviewer, decision-capture prober, checklist drafter) are cache-friendly. Use provider caching where available (Anthropic explicit `cache_control`, OpenAI automatic prompt caching, Gemini context caching); availability and semantics vary per provider and per model. **Treat caching strictly as a cost/latency optimization, never a dependency** — adapters must be correct with caching unavailable, since custom endpoints and routed OpenRouter models may not support it at all.

---

## 8. Degradation Matrix

Governing principles: the manual form variant is always reachable, drafts and transcripts are never lost, and no failure state renders a dead end or a wall.

| Condition | Weekly review | Decision capture | Checklist drafting | Scheduled insights |
| --- | --- | --- | --- | --- |
| **No key configured** | Manual structured form (same fields as §5.1). AI surface shows a one-line connect prompt. | Manual form; confidence slider and seal flow fully available. | Blank checklist editor + starter template library. | Not mined. Insight slot shows the tier ladder as a ghost state — no error. |
| **Invalid / revoked key** (verify fails, or auth error at call time) | Config marked invalid; one-line re-connect prompt in Settings; flow falls back to manual form. In-flight transcript preserved and attached to the session. | Same; any partial interview content is carried into the manual form. | Same; falls back to editor + templates. | Mining paused; resumes silently on re-verify. No nag notifications. |
| **Provider outage / rate limit** | Mid-conversation: plain retry affordance + "continue manually"; transcript intact either way. | Same. | Same. | Job retries with exponential backoff; skipped week degrades to fallback copy. |
| **Refusal (`RefusalError`)** | No blind retry. Interview continues if mid-conversation; if at extraction, manual form opens pre-filled with the transcript visible for self-structuring. | Same — the user structures their own words; nothing is lost. | Plain notice + manual editor with the user's description carried over. | Candidate discarded; fallback copy runs. |
| **Schema-fail** (zod rejects after one automatic repair re-prompt) | Manual form pre-filled with whatever fields validated; invalid fields left blank, transcript viewable alongside. | Same. | Draft shown in editor with invalid items flagged for manual fix. | Candidate discarded; fallback copy runs. |

Every AI-conducted session writes its transcript turn-by-turn to `ai_review_sessions` before any extraction is attempted; recovery from any row of this matrix starts from persisted state, never from memory.

---

## 9. Privacy Posture

BYOK strengthens the privacy position, and the product states it in plain language in-app (Settings → AI Provider and onboarding step 1b), not only in a terms document:

- **User content goes only to the user's own provider, under their own key.** Proof OS servers relay the request and store the result; no third-party AI intermediary sits in the path, and no Proof OS-owned key ever carries user content.
- **The provider relationship is the user's.** Setup links each provider's data-use policy; the user's agreement with their provider governs that leg.
- **No training on user content without explicit, separate opt-in** — stated in-product; never a buried default.
- **Encryption at rest** for transcripts and structured extractions (`ai_review_sessions.transcript`, `structured_extraction`), in addition to TLS in transit and the key encryption in §3.
- **Granular delete:** a single decision entry, a single session transcript, a single insight, or the whole account — each independently deletable, with hard deletion semantics. One-click full export sits alongside.
- **Row-level security:** all AI-related tables carry Supabase RLS policies scoped to `user_id` (see `proof-os-schema.sql`); per-user isolation is enforced at the database, not only the application.

---

*End of document. For the reward mechanics these flows feed (the Ring, the Docket, Judgment Rating, Sealed Verdict, Week Card, Receipts, Verdict Drops, Comeback Protocol), see `proof-os-experience-design.md`. For scope, phasing, and non-functional requirements, see `proof-os-prd.md`.*
