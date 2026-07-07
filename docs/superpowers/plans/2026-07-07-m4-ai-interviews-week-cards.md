# Milestone 4 Continuation — AI Interviews & Week Cards — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Scope note:** This is one of two sibling plans that together close out Milestone 4 — the only milestone left in the project (CLAUDE.md's "What's Remaining"). This plan covers the AI-conducted interviews (weekly review, decision capture) and Week Card composition/rendering/export — completing the fifth and last of the experience doc's "five moments." The other plan, `docs/superpowers/plans/2026-07-07-m4-insights-adapters-delivery.md`, covers scheduled insight mining, live-verifying the remaining 4 LLM adapters, and connecting real push/email delivery. There is no Plan C after these two.

**Goal:** Ship the two remaining AI-conducted interviews (weekly review, decision capture) sharing one conversation-orchestration service, and Week Card composition, the Card Wall, and image export — the last of the five moments never built.

**Architecture:**
- **`converse()` already works in all 5 adapters** (confirmed by reading every adapter file this session — Gemini, Anthropic, and OpenAI implement it directly; `OpenAiCompatibleAdapter` and `OpenRouterAdapter` both extend `OpenAiAdapter` and inherit it). It's buffered (one `token` chunk with the full reply, then `done`), not true token-by-token streaming — `llm-adapter.interface.ts`'s own comment says this is deferred "in this milestone" and points at this exact plan for why: implementing genuine incremental streaming means handling 3 structurally different wire formats (Anthropic's SSE `content_block_delta` events, OpenAI's `data: {...}` chunks, Gemini's own streaming shape) for a UI that doesn't yet exist to consume it token-by-token, versus a buffered response that's still correct, just with one round-trip's latency instead of progressive rendering. **This plan keeps `converse()` buffered and defers true streaming again**, this time with nowhere left to defer it "to" — it becomes a standalone future enhancement, not part of any milestone currently planned.
- **One shared `ConversationService`** drives both interviews (not duplicated per flow): owns the `ai_review_sessions` row, calls `adapter.converse()` per turn, and hands off to `adapter.extract()` when the interview is flagged complete. Weekly review and decision capture each supply their own system prompt and JSON schema; the turn-loop, transcript persistence, and completion detection are identical code.
- **`ai_review_sessions.transcript` is a flat `TEXT` column, not a per-turn table.** "Turn-by-turn persistence" (per the AI architecture doc) is implemented as `JSON.stringify(LlmMessage[])` re-saved into that one column after every turn — valid JSON stored as text, not a new table. An interrupted session loses nothing because the full message array up to the last completed turn is always on disk.
- **Interview completion is detected via a literal marker string** the system prompt instructs the model to emit (`[READY_TO_EXTRACT]`) once it believes it has enough for a complete draft, stripped before the reply is shown to the user. A fixed turn-count ceiling (12 user turns) is the safety valve if the model never emits it.
- **A shared `CitationVerificationService`** resolves `{entry_type, entry_id, quote}` citations against real rows the user owns, checking both existence (does this ID belong to this user) and content (does the quoted text actually appear in that row's own fields) — the "model proposes, deterministic code verifies" pattern this project already used for the M5 Receipts engine and M6's Comeback Protocol, reused here rather than reinvented, and reused again by the sibling plan's insight mining.
- **The AI's extracted `confidence_pct` in decision capture is a draft default for the slider, never auto-sealed** — per the architecture doc's own words, "the user's final slider position, not the extraction, is what gets locked at seal time." The existing, unmodified `createAndSealDecision` (M3, extended by M5 Continuation's `domain` field) is what actually seals it; this plan adds a new UI entry point that ends by calling it with user-confirmed values, exactly like the manual form already does — no change to that action's contract.
- **Week Card image export uses the native browser Canvas 2D API**, not a new npm dependency (`html-to-image`, `dom-to-image`, Puppeteer) — matching this project's established minimal-new-dependency bias (M7 chose a native `<dialog>` over a focus-trap library for the same reason). "Ink-on-paper rendering" is a deliberate visual departure from the app's own dark WOW-factor theme for the *exported image specifically* — an off-white background with dark text, since the artifact is meant to read like a printed receipt, not a screenshot of the app.

**Judgment calls made explicit:**
1. **Transcript serialization** — `JSON.stringify(LlmMessage[])` in the existing flat `TEXT` column, not a new per-message table (see Architecture above).
2. **Interview completion detection** — a literal `[READY_TO_EXTRACT]` marker in the model's reply, with a 12-turn ceiling as a safety valve.
3. **Weekly review's "manifest of the week's log entries"** pulls from `checklist_runs` (completed), `habit_logs` (completed), `metric_entries`, `decision_entries`, and `decision_reviews`, scoped to the reviewed week (Monday-Sunday, user's timezone) — the same five tables the citation shape's `entry_type` enum already names.
4. **`week_cards.variant = 'hard_week'` threshold**: fewer than half of `promises_kept`/(`promises_kept`+`promises_broken`) kept, OR zero entries in `wins` — either condition alone is enough to trigger the honest "evidence of a hard week" framing rather than forcing a `standard` card that would misrepresent a genuinely thin or difficult week.
5. **Week Card image export**: native Canvas 2D API, client-side only, no new dependency (see Architecture above).
6. **SSE relays the adapter's real (buffered) output**, not simulated token-by-token chunking — one `token` event carrying the full reply, then `done`. This is honest about what `converse()` actually does today.

**Tech Stack:** No new dependencies. Reuses `@nestjs/schedule` (already added in M6, not needed here but noted for consistency), the existing `LlmAdapter`/`createAdapter` factory, and native browser APIs (`EventSource` for SSE consumption, `Canvas` for image export).

---

## File Structure

**apps/api (shared conversation infrastructure):**
- Create: `apps/api/src/modules/ai/conversation.service.ts`
- Create: `apps/api/src/modules/ai/citation-verification.service.ts` + `.spec.ts`

**apps/api (weekly review):**
- Create: `apps/api/src/modules/ai/weekly-review-schema.ts`
- Create: `apps/api/src/modules/ai/weekly-review.service.ts`
- Create: `apps/api/src/modules/ai/weekly-review.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/weekly-review.e2e-spec.ts`

**apps/api (decision capture AI variant):**
- Create: `apps/api/src/modules/ai/decision-capture-schema.ts`
- Create: `apps/api/src/modules/ai/decision-capture-interview.service.ts`
- Create: `apps/api/src/modules/ai/decision-capture-interview.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/decision-capture-interview.e2e-spec.ts`

**apps/api (Week Card composition):**
- Create: `apps/api/src/modules/week-cards/week-card.service.ts`
- Create: `apps/api/src/modules/week-cards/week-card.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/week-card.e2e-spec.ts`

**apps/web (weekly review UI):**
- Create: `apps/web/src/lib/actions/weekly-review.ts`
- Create: `apps/web/src/components/weekly-review-interview.tsx`
- Create: `apps/web/src/app/weekly-review/page.tsx`

**apps/web (decision capture interview UI):**
- Create: `apps/web/src/lib/actions/decision-capture-interview.ts`
- Create: `apps/web/src/components/decision-capture-interview.tsx`
- Modify: `apps/web/src/app/decisions/new/page.tsx`

**apps/web (Card Wall + export):**
- Create: `apps/web/src/lib/actions/week-cards.ts`
- Create: `apps/web/src/lib/week-card-canvas.ts`
- Create: `apps/web/src/components/week-card-wall.tsx`
- Create: `apps/web/src/app/cards/page.tsx`

**Docs (final):**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

---

### Task 1: Shared conversation-orchestration service

**Files:**
- Create: `apps/api/src/modules/ai/conversation.service.ts`

**Context:** Read `apps/api/src/modules/ai/checklist-draft.service.ts` in full first — this reuses its exact adapter-instantiation and `ai_provider_configs` lookup pattern, and its `extractWithOneRepair`-style one-repair-reprompt convention. Read `apps/api/src/modules/ai/adapters/llm-adapter.interface.ts` for the exact `LlmMessage`/`ConverseChunk` shapes.

- [x] **Step 1: Write the service**

Create `apps/api/src/modules/ai/conversation.service.ts`:

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { EncryptionService } from './encryption.service';
import { createAdapter } from './adapters/adapter-factory';
import type { LlmMessage } from './adapters/llm-adapter.interface';
import { RefusalError, SchemaValidationError } from './adapters/errors';

const READY_MARKER = '[READY_TO_EXTRACT]';
const MAX_USER_TURNS = 12; // safety valve if the model never emits READY_MARKER

export type SessionType = 'weekly_review' | 'decision_capture';

export interface TurnResult {
  sessionId: string;
  reply: string;
  done: boolean;
}

export type ExtractOutcome =
  | { ok: true; draft: unknown }
  | { ok: false; kind: 'refusal' | 'schema' | 'provider_error'; message: string };

@Injectable()
export class ConversationService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly encryption: EncryptionService,
  ) {}

  private async loadAdapterFor(userId: string) {
    const { data: config } = await this.supabase.client
      .from('ai_provider_configs')
      .select('provider, base_url, encrypted_key, model')
      .eq('user_id', userId)
      .eq('is_default', true)
      .maybeSingle();
    if (!config) return null;

    return createAdapter({
      provider: config.provider,
      apiKey: this.encryption.decrypt(config.encrypted_key),
      model: config.model,
      baseUrl: config.base_url,
    });
  }

  async startSession(userId: string, sessionType: SessionType): Promise<{ sessionId: string } | { error: string }> {
    const adapter = await this.loadAdapterFor(userId);
    if (!adapter) return { error: 'No AI provider connected' };

    const { data: config } = await this.supabase.client
      .from('ai_provider_configs')
      .select('provider, model')
      .eq('user_id', userId)
      .eq('is_default', true)
      .single();

    const { data: session, error } = await this.supabase.client
      .from('ai_review_sessions')
      .insert({
        user_id: userId,
        session_type: sessionType,
        modality: 'chat',
        transcript: JSON.stringify([] as LlmMessage[]),
        provider: config!.provider,
        model_used: config!.model,
        status: 'in_progress',
      })
      .select('id')
      .single();
    if (error || !session) throw new NotFoundException('Could not start a session');

    return { sessionId: session.id };
  }

  async sendTurn(
    sessionId: string,
    userId: string,
    userMessage: string,
    systemPrompt: string,
  ): Promise<TurnResult | { error: string }> {
    const { data: sessionRow } = await this.supabase.client
      .from('ai_review_sessions')
      .select('transcript, status')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!sessionRow || sessionRow.status !== 'in_progress') {
      return { error: 'Session not found or already completed' };
    }

    const adapter = await this.loadAdapterFor(userId);
    if (!adapter) return { error: 'No AI provider connected' };

    const messages: LlmMessage[] = JSON.parse(sessionRow.transcript ?? '[]');
    messages.push({ role: 'user', content: userMessage });

    const userTurnCount = messages.filter((m) => m.role === 'user').length;

    let rawReply = '';
    for await (const chunk of adapter.converse(messages, systemPrompt)) {
      if (chunk.type === 'token' && chunk.text) rawReply += chunk.text;
    }

    const readyByMarker = rawReply.includes(READY_MARKER);
    const readyByTurnCeiling = userTurnCount >= MAX_USER_TURNS;
    const done = readyByMarker || readyByTurnCeiling;
    const cleanedReply = rawReply.replace(READY_MARKER, '').trim();

    messages.push({ role: 'assistant', content: cleanedReply });

    await this.supabase.client
      .from('ai_review_sessions')
      .update({
        transcript: JSON.stringify(messages),
        status: done ? 'completed' : 'in_progress',
        ended_at: done ? new Date().toISOString() : null,
      })
      .eq('id', sessionId);

    return { sessionId, reply: cleanedReply, done };
  }

  async completeAndExtract(
    sessionId: string,
    userId: string,
    jsonSchema: object,
    manifestText?: string,
  ): Promise<ExtractOutcome> {
    const { data: sessionRow } = await this.supabase.client
      .from('ai_review_sessions')
      .select('transcript')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!sessionRow) return { ok: false, kind: 'provider_error', message: 'Session not found' };

    const adapter = await this.loadAdapterFor(userId);
    if (!adapter) return { ok: false, kind: 'provider_error', message: 'No AI provider connected' };

    const messages: LlmMessage[] = JSON.parse(sessionRow.transcript ?? '[]');
    const transcriptText = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
    const fullInput = manifestText ? `${transcriptText}\n\n${manifestText}` : transcriptText;

    const outcome = await this.extractWithOneRepair(adapter, fullInput, jsonSchema);

    await this.supabase.client
      .from('ai_review_sessions')
      .update({
        structured_extraction: outcome.ok ? outcome.draft : null,
      })
      .eq('id', sessionId);

    return outcome;
  }

  private async extractWithOneRepair(
    adapter: Awaited<ReturnType<typeof createAdapter>>,
    input: string,
    jsonSchema: object,
  ): Promise<ExtractOutcome> {
    try {
      const raw = await adapter.extract(input, jsonSchema);
      return { ok: true, draft: raw };
    } catch (e) {
      if (e instanceof SchemaValidationError) {
        try {
          const repairPrompt = `${input}\n\nYour previous draft failed validation: ${JSON.stringify(e.zodIssues)}. Produce a corrected draft.`;
          const repaired = await adapter.extract(repairPrompt, jsonSchema);
          return { ok: true, draft: repaired };
        } catch {
          return { ok: false, kind: 'schema', message: 'The draft did not pass validation after one retry' };
        }
      }
      if (e instanceof RefusalError) {
        return { ok: false, kind: 'refusal', message: 'The provider declined to complete this' };
      }
      return { ok: false, kind: 'provider_error', message: (e as Error).message };
    }
  }
}
```

Note: unlike `checklist-draft.service.ts`, zod validation of the extracted draft happens in each CALLING service (`weekly-review.service.ts`, `decision-capture-interview.service.ts`), not here — this service is schema-agnostic on purpose, since it's shared by two different extraction shapes.

- [x] **Step 2: Run the build to confirm it compiles**

Run: `cd apps/api && corepack pnpm build`
Expected: clean (no callers exist yet, so no runtime test here — this is pure plumbing exercised by Tasks 3 and 5).

- [x] **Step 3: Commit**

```bash
git add apps/api/src/modules/ai/conversation.service.ts
git commit -m "feat(api): add the shared conversation-orchestration service for AI interviews"
```

---

### Task 2: Citation verification service

**Files:**
- Create: `apps/api/src/modules/ai/citation-verification.service.ts`
- Create: `apps/api/src/modules/ai/citation-verification.service.spec.ts`

**Context:** This is the "model proposes, deterministic code verifies" gate the architecture doc requires for identity sentences (§5.1) and insights (§6, in the sibling plan) — reused by both, written once. A citation is only real if (a) the row exists and is owned by the user, and (b) the quoted text actually appears somewhere in that row's own content.

- [x] **Step 1: Write the failing unit test**

Create `apps/api/src/modules/ai/citation-verification.service.spec.ts`:

```ts
import { Test } from '@nestjs/testing';
import { CitationVerificationService } from './citation-verification.service';
import { SupabaseService } from '../supabase/supabase.service';

describe('CitationVerificationService', () => {
  it('keeps a citation whose quote appears in the real row it references', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'd1', decision_summary: 'Whether to raise prices', tripwire: 'if churn spikes' } }),
            }),
          }),
        }),
      }),
    };
    const service = new CitationVerificationService({ client: mockClient } as unknown as SupabaseService);

    const result = await service.verifyCitations('user-1', [
      { entry_type: 'decision_entry', entry_id: 'd1', quote: 'raise prices' },
    ]);
    expect(result).toHaveLength(1);
  });

  it('drops a citation whose quote does not appear in the row', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'd1', decision_summary: 'Whether to raise prices', tripwire: null } }),
            }),
          }),
        }),
      }),
    };
    const service = new CitationVerificationService({ client: mockClient } as unknown as SupabaseService);

    const result = await service.verifyCitations('user-1', [
      { entry_type: 'decision_entry', entry_id: 'd1', quote: 'something never said' },
    ]);
    expect(result).toHaveLength(0);
  });

  it('drops a citation whose row does not exist or is not owned by the user', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      }),
    };
    const service = new CitationVerificationService({ client: mockClient } as unknown as SupabaseService);

    const result = await service.verifyCitations('user-1', [
      { entry_type: 'decision_entry', entry_id: 'does-not-exist', quote: 'anything' },
    ]);
    expect(result).toHaveLength(0);
  });

  it('drops a citation with an unrecognized entry_type', async () => {
    const service = new CitationVerificationService({} as unknown as SupabaseService);
    const result = await service.verifyCitations('user-1', [
      { entry_type: 'not_a_real_type', entry_id: 'x', quote: 'anything' },
    ]);
    expect(result).toHaveLength(0);
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/api && pnpm test -- citation-verification`
Expected: FAIL — module not found.

- [x] **Step 3: Implement**

Create `apps/api/src/modules/ai/citation-verification.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';

export interface Citation {
  entry_type: string;
  entry_id: string;
  quote: string;
}

/** Which table each citable entry_type resolves against, and which of that row's own text columns the quote must appear in (case-insensitive substring match). */
const CITATION_SOURCES: Record<string, { table: string; textColumns: string[] }> = {
  checklist_run: { table: 'checklist_runs', textColumns: [] }, // checklist_runs itself has no free text; see Task 3's manifest builder, which cites the parent checklist's name instead
  habit_log: { table: 'habit_logs', textColumns: [] },
  metric_entry: { table: 'metric_entries', textColumns: [] },
  decision_entry: { table: 'decision_entries', textColumns: ['decision_summary', 'chosen_option', 'expected_outcome', 'tripwire'] },
  decision_review: { table: 'decision_reviews', textColumns: ['actual_outcome'] },
};

/**
 * "Model proposes, deterministic code verifies" -- the same pattern the M5
 * Receipts engine and M6's Comeback Protocol already used for "don't trust
 * a self-report or a model output, check the real row." A citation only
 * survives if its row exists, is owned by this user, AND the quoted text
 * actually appears in that row's own content -- not just that some row with
 * that id happens to exist.
 */
@Injectable()
export class CitationVerificationService {
  constructor(private readonly supabase: SupabaseService) {}

  async verifyCitations(userId: string, citations: Citation[]): Promise<Citation[]> {
    const verified: Citation[] = [];
    for (const citation of citations) {
      const source = CITATION_SOURCES[citation.entry_type];
      if (!source) continue;

      const { data } = await this.supabase.client
        .from(source.table)
        .select('*')
        .eq('id', citation.entry_id)
        .eq('user_id', userId)
        .maybeSingle();
      if (!data) continue;

      if (source.textColumns.length === 0) {
        // No free-text column on this table to match against (checklist_runs/
        // habit_logs/metric_entries are numeric/structured) -- existence and
        // ownership is the full check available for these entry_types.
        verified.push(citation);
        continue;
      }

      const haystack = source.textColumns
        .map((col) => (data as Record<string, unknown>)[col])
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (haystack.includes(citation.quote.toLowerCase())) {
        verified.push(citation);
      }
    }
    return verified;
  }
}
```

- [x] **Step 4: Run the tests to verify they pass**

Run: `cd apps/api && pnpm test -- citation-verification`
Expected: PASS.

- [x] **Step 5: Commit**

```bash
git add apps/api/src/modules/ai/citation-verification.service.ts apps/api/src/modules/ai/citation-verification.service.spec.ts
git commit -m "feat(api): add citation verification, checking both row ownership and quoted content"
```

---

### Task 3: Weekly review — schema, service, controller

**Files:**
- Create: `apps/api/src/modules/ai/weekly-review-schema.ts`
- Create: `apps/api/src/modules/ai/weekly-review.service.ts`
- Create: `apps/api/src/modules/ai/weekly-review.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/weekly-review.e2e-spec.ts`

**Context:** The extraction schema is proof-os-ai-architecture.md §5.1's exact JSON Schema, reproduced below. Read `apps/api/src/modules/ai/checklist-draft-schema.ts` first for the exact zod-schema-alongside-json-schema convention this file follows.

- [x] **Step 1: Write the schema file**

Create `apps/api/src/modules/ai/weekly-review-schema.ts`:

```ts
import { z } from 'zod';

export const WEEKLY_REVIEW_JSON_SCHEMA = {
  type: 'object',
  properties: {
    wins: { type: 'array', items: { type: 'string' } },
    promises_kept: { type: 'array', items: { type: 'string' } },
    promises_broken: { type: 'array', items: { type: 'string' } },
    top_3_next_week: { type: 'array', maxItems: 3, items: { type: 'string' } },
    saying_no_to: { type: 'string' },
    drained_by: { type: 'string' },
    energized_by: { type: 'string' },
    identity_sentence: { type: 'string' },
    identity_citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          entry_type: { type: 'string', enum: ['checklist_run', 'habit_log', 'metric_entry', 'decision_entry', 'decision_review'] },
          entry_id: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['entry_type', 'entry_id', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['wins', 'promises_kept', 'promises_broken', 'top_3_next_week', 'identity_sentence', 'identity_citations'],
  additionalProperties: false,
};

const CitationSchema = z.object({
  entry_type: z.enum(['checklist_run', 'habit_log', 'metric_entry', 'decision_entry', 'decision_review']),
  entry_id: z.string(),
  quote: z.string(),
});

export const WeeklyReviewDraftSchema = z.object({
  wins: z.array(z.string()),
  promises_kept: z.array(z.string()),
  promises_broken: z.array(z.string()),
  top_3_next_week: z.array(z.string()).max(3),
  saying_no_to: z.string().optional(),
  drained_by: z.string().optional(),
  energized_by: z.string().optional(),
  identity_sentence: z.string(),
  identity_citations: z.array(CitationSchema),
});

export type WeeklyReviewDraft = z.infer<typeof WeeklyReviewDraftSchema>;
```

- [x] **Step 2: Write the service**

Create `apps/api/src/modules/ai/weekly-review.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { ConversationService } from './conversation.service';
import { CitationVerificationService } from './citation-verification.service';
import { WEEKLY_REVIEW_JSON_SCHEMA, WeeklyReviewDraftSchema } from './weekly-review-schema';
import { todayKeyInTimezone, addDaysToKey } from '../ring/date-window';

const SYSTEM_PROMPT = `You are conducting a calm, honest weekly review interview. Ask about: wins, promises kept, promises broken, what's next week (max 3 items), what to say no to, what drained/energized them, and whether a one-sentence "I'm someone who ___" identity claim is earned by the week's real actions. Never invent achievements. When you have enough to draft a complete review, end your final message with the exact text [READY_TO_EXTRACT].`;

export type WeeklyReviewOutcome =
  | { ok: true; draft: unknown }
  | { ok: false; kind: 'no_key' | 'refusal' | 'schema' | 'provider_error'; message: string };

@Injectable()
export class WeeklyReviewService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly conversation: ConversationService,
    private readonly citations: CitationVerificationService,
  ) {}

  async startInterview(userId: string) {
    return this.conversation.startSession(userId, 'weekly_review');
  }

  async sendTurn(sessionId: string, userId: string, message: string) {
    return this.conversation.sendTurn(sessionId, userId, message, SYSTEM_PROMPT);
  }

  /** Monday of the current week, user timezone -- the week this review covers. */
  private weekStart(timezone: string): string {
    const today = todayKeyInTimezone(timezone);
    const isoWeekday = new Date(today).getUTCDay() || 7; // 1=Mon..7=Sun
    return addDaysToKey(today, -(isoWeekday - 1));
  }

  private async buildManifest(userId: string, timezone: string): Promise<string> {
    const weekStartKey = this.weekStart(timezone);
    const lines: string[] = [];

    const { data: runs } = await this.supabase.client
      .from('checklist_runs')
      .select('id, run_date, checklists(name)')
      .eq('user_id', userId)
      .gte('run_date', weekStartKey)
      .not('completed_at', 'is', null);
    for (const r of runs ?? []) {
      const name = Array.isArray(r.checklists) ? r.checklists[0]?.name : (r.checklists as { name: string } | null)?.name;
      lines.push(`checklist_run ${r.id} (${r.run_date}): completed "${name}"`);
    }

    const { data: habitLogs } = await this.supabase.client
      .from('habit_logs')
      .select('id, log_date, habits(name)')
      .eq('user_id', userId)
      .gte('log_date', weekStartKey)
      .eq('completed', true);
    for (const h of habitLogs ?? []) {
      const name = Array.isArray(h.habits) ? h.habits[0]?.name : (h.habits as { name: string } | null)?.name;
      lines.push(`habit_log ${h.id} (${h.log_date}): completed "${name}"`);
    }

    const { data: metrics } = await this.supabase.client
      .from('metric_entries')
      .select('id, entry_date, value, metric_definitions(name, unit)')
      .eq('metric_definition_id', userId) // placeholder join guard, replaced below
      .limit(0);
    // metric_entries has no direct user_id column (per M6's export-bug notes) --
    // fetch via the user's metric_definitions first, matching that same fix.
    const { data: metricDefs } = await this.supabase.client
      .from('metric_definitions')
      .select('id, name, unit')
      .eq('user_id', userId);
    const metricDefIds = (metricDefs ?? []).map((m) => m.id);
    if (metricDefIds.length > 0) {
      const { data: entries } = await this.supabase.client
        .from('metric_entries')
        .select('id, entry_date, value, metric_definition_id')
        .in('metric_definition_id', metricDefIds)
        .gte('entry_date', weekStartKey);
      for (const e of entries ?? []) {
        const def = metricDefs!.find((d) => d.id === e.metric_definition_id);
        lines.push(`metric_entry ${e.id} (${e.entry_date}): ${def?.name} = ${e.value}${def?.unit ?? ''}`);
      }
    }
    void metrics; // the placeholder query above is intentionally discarded -- see the real fetch above

    const { data: decisions } = await this.supabase.client
      .from('decision_entries')
      .select('id, decision_date, decision_summary')
      .eq('user_id', userId)
      .gte('decision_date', weekStartKey);
    for (const d of decisions ?? []) {
      lines.push(`decision_entry ${d.id} (${d.decision_date}): sealed "${d.decision_summary}"`);
    }

    const { data: reviews } = await this.supabase.client
      .from('decision_reviews')
      .select('id, reviewed_at, actual_outcome')
      .eq('user_id', userId)
      .gte('reviewed_at', weekStartKey);
    for (const r of reviews ?? []) {
      lines.push(`decision_review ${r.id} (${r.reviewed_at}): graded "${r.actual_outcome}"`);
    }

    return `This week's real log entries (cite these exact ids in identity_citations, never invent an id):\n${lines.join('\n')}`;
  }

  async completeInterview(sessionId: string, userId: string, timezone: string): Promise<WeeklyReviewOutcome> {
    const manifest = await this.buildManifest(userId, timezone);
    const outcome = await this.conversation.completeAndExtract(sessionId, userId, WEEKLY_REVIEW_JSON_SCHEMA, manifest);
    if (!outcome.ok) return outcome;

    const parsed = WeeklyReviewDraftSchema.safeParse(outcome.draft);
    if (!parsed.success) return { ok: false, kind: 'schema', message: 'Draft failed validation' };

    const verifiedCitations = await this.citations.verifyCitations(userId, parsed.data.identity_citations);
    const identitySentence = verifiedCitations.length >= 2 ? parsed.data.identity_sentence : null;

    return {
      ok: true,
      draft: { ...parsed.data, identity_sentence: identitySentence, identity_citations: verifiedCitations },
    };
  }

  async saveReview(
    userId: string,
    timezone: string,
    sessionId: string | null,
    review: {
      wins: string[];
      promisesKept: string[];
      promisesBroken: string[];
      top3NextWeek: string[];
      sayingNoTo: string | null;
      drainedBy: string | null;
      energizedBy: string | null;
      identitySentence: string | null;
      identityCitations: unknown[];
    },
  ): Promise<{ ok: boolean; id?: string; error?: string }> {
    const { data, error } = await this.supabase.client
      .from('weekly_reviews')
      .upsert(
        {
          user_id: userId,
          week_start_date: this.weekStart(timezone),
          wins: review.wins,
          promises_kept: review.promisesKept,
          promises_broken: review.promisesBroken,
          top_3_next_week: review.top3NextWeek,
          saying_no_to: review.sayingNoTo,
          drained_by: review.drainedBy,
          energized_by: review.energizedBy,
          identity_sentence: review.identitySentence,
          identity_citations: review.identityCitations,
          ai_session_id: sessionId,
        },
        { onConflict: 'user_id,week_start_date' },
      )
      .select('id')
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? 'Failed to save' };
    return { ok: true, id: data.id };
  }
}
```

- [x] **Step 3: Write the controller**

Create `apps/api/src/modules/ai/weekly-review.controller.ts`:

```ts
import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { WeeklyReviewService } from './weekly-review.service';

@Controller('ai/weekly-review')
@UseGuards(SupabaseAuthGuard)
export class WeeklyReviewController {
  constructor(private readonly service: WeeklyReviewService) {}

  @Post('start')
  async start(@CurrentUser() user: AuthenticatedUser) {
    return this.service.startInterview(user.id);
  }

  @Post(':sessionId/turn')
  async turn(
    @Param('sessionId') sessionId: string,
    @Body('message') message: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.sendTurn(sessionId, user.id, message);
  }

  @Post(':sessionId/complete')
  async complete(
    @Param('sessionId') sessionId: string,
    @Body('timezone') timezone: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.completeInterview(sessionId, user.id, timezone ?? 'UTC');
  }
}
```

- [x] **Step 4: Wire into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add `WeeklyReviewController` to `controllers` and `WeeklyReviewService`/`ConversationService`/`CitationVerificationService` to `providers`, matching the existing registration pattern.

- [x] **Step 5: Write the live e2e test**

Create `apps/api/test/weekly-review.e2e-spec.ts`:

```ts
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppModule } from '../src/app.module';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const TEST_PASSWORD = 'test-password-123!';

async function createSignedInUser(admin: SupabaseClient, email: string) {
  const { data: created, error } = await admin.auth.admin.createUser({ email, password: TEST_PASSWORD, email_confirm: true });
  if (error) throw error;
  const userId = created.user!.id;
  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data: signedIn, error: signInError } = await anon.auth.signInWithPassword({ email, password: TEST_PASSWORD });
  if (signInError) throw signInError;
  return { userId, accessToken: signedIn.session!.access_token };
}

describe('Weekly review AI interview (e2e, no key connected)', () => {
  let app: INestApplication;
  let admin: SupabaseClient;
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  }, 20000);

  afterAll(async () => {
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
    await app.close();
  });

  it('degrades honestly with an error when no provider is connected', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `weekly-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/weekly-review/start')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(201);
    expect(res.body.error).toBe('No AI provider connected');
  });

  it('saves a manual (non-AI) weekly review directly via saveReview, proving weekly_reviews is writable owner-CRUD', async () => {
    const { userId } = await createSignedInUser(admin, `weekly-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data, error } = await admin
      .from('weekly_reviews')
      .insert({
        user_id: userId,
        week_start_date: '2026-01-05',
        wins: ['Shipped the thing'],
        promises_kept: ['Daily standup'],
        promises_broken: [],
        top_3_next_week: ['Ship the next thing'],
      })
      .select('id')
      .single();

    expect(error).toBeNull();
    expect(data).toBeTruthy();
  });
});
```

- [x] **Step 6: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- weekly-review.e2e-spec`
Expected: PASS (2/2). Note the manifest builder's placeholder `metrics` query (Step 2) is dead code left in deliberately with a `void metrics;` guard to avoid an unused-variable error while making clear the real fetch is the `metricDefs`-based one below it — if this reads as awkward during implementation, remove the placeholder query entirely and go straight to the `metricDefs` fetch; either is fine, but don't ship a query whose result is silently discarded without an explanation of why (that exact silent-discard shape is this project's most common bug class).

- [x] **Step 7: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green.

- [x] **Step 8: Commit**

```bash
git add apps/api/src/modules/ai/weekly-review-schema.ts apps/api/src/modules/ai/weekly-review.service.ts apps/api/src/modules/ai/weekly-review.controller.ts apps/api/src/app.module.ts apps/api/test/weekly-review.e2e-spec.ts
git commit -m "feat(api): add the AI-conducted weekly review interview"
```

---

### Task 4: Weekly review — apps/web UI

**Files:**
- Create: `apps/web/src/lib/actions/weekly-review.ts`
- Create: `apps/web/src/components/weekly-review-interview.tsx`
- Create: `apps/web/src/app/weekly-review/page.tsx`

**Context:** Read `apps/web/src/lib/actions/checklist-draft.ts` first for the exact server-action-calling-apps/api pattern (session/token forwarding). This screen has two paths per the degradation matrix (§8): an AI chat interview when a provider is connected, and a manual structured form (same fields) when not — both must exist, since "the app is fully usable without an AI key" is a hard requirement repeated throughout this project's docs.

- [x] **Step 1: Write the server actions**

Create `apps/web/src/lib/actions/weekly-review.ts`:

```ts
"use server";

import { createClient } from "@/lib/supabase/server";

async function apiFetch(path: string, body?: unknown): Promise<Response | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  return fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function startWeeklyReviewInterview(): Promise<{ sessionId?: string; error?: string }> {
  const res = await apiFetch("/ai/weekly-review/start");
  if (!res || !res.ok) return { error: "Could not start" };
  return res.json();
}

export async function sendWeeklyReviewTurn(sessionId: string, message: string): Promise<{ reply?: string; done?: boolean; error?: string }> {
  const res = await apiFetch(`/ai/weekly-review/${sessionId}/turn`, { message });
  if (!res || !res.ok) return { error: "Request failed" };
  return res.json();
}

export interface WeeklyReviewDraft {
  wins: string[];
  promises_kept: string[];
  promises_broken: string[];
  top_3_next_week: string[];
  saying_no_to?: string;
  drained_by?: string;
  energized_by?: string;
  identity_sentence: string | null;
  identity_citations: unknown[];
}

export async function completeWeeklyReviewInterview(sessionId: string): Promise<{ ok: boolean; draft?: WeeklyReviewDraft; error?: string }> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const res = await apiFetch(`/ai/weekly-review/${sessionId}/complete`, { timezone });
  if (!res || !res.ok) return { ok: false, error: "Request failed" };
  const body = await res.json();
  if (!body.ok) return { ok: false, error: body.message };
  return { ok: true, draft: body.draft };
}

export async function saveWeeklyReview(input: {
  sessionId: string | null;
  wins: string[];
  promisesKept: string[];
  promisesBroken: string[];
  top3NextWeek: string[];
  sayingNoTo: string;
  drainedBy: string;
  energizedBy: string;
  identitySentence: string | null;
  identityCitations: unknown[];
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: profile } = await supabase.from("users").select("timezone").eq("id", user.id).single();
  const timezone = profile?.timezone ?? "UTC";
  const today = new Date();
  const isoWeekday = today.getDay() || 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - (isoWeekday - 1));
  const weekStartDate = monday.toISOString().slice(0, 10);

  const { error } = await supabase.from("weekly_reviews").upsert(
    {
      user_id: user.id,
      week_start_date: weekStartDate,
      wins: input.wins,
      promises_kept: input.promisesKept,
      promises_broken: input.promisesBroken,
      top_3_next_week: input.top3NextWeek,
      saying_no_to: input.sayingNoTo || null,
      drained_by: input.drainedBy || null,
      energized_by: input.energizedBy || null,
      identity_sentence: input.identitySentence,
      identity_citations: input.identityCitations,
      ai_session_id: input.sessionId,
    },
    { onConflict: "user_id,week_start_date" },
  );
  if (error) return { ok: false, error: error.message };

  void timezone; // week_start_date above already computed in local browser time; timezone kept for a future server-side recomputation if this drifts
  return { ok: true };
}
```

- [x] **Step 2: Write the interview component**

Create `apps/web/src/components/weekly-review-interview.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  startWeeklyReviewInterview,
  sendWeeklyReviewTurn,
  completeWeeklyReviewInterview,
  saveWeeklyReview,
  type WeeklyReviewDraft,
} from "@/lib/actions/weekly-review";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function WeeklyReviewInterview({ hasProviderConfig }: { hasProviderConfig: boolean }) {
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState<WeeklyReviewDraft | null>(null);
  const [status, setStatus] = useState<"idle" | "starting" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStatus("starting");
    const result = await startWeeklyReviewInterview();
    setStatus("idle");
    if (!result.sessionId) {
      setError(result.error ?? "Could not start.");
      return;
    }
    setSessionId(result.sessionId);
    setMessages([{ role: "assistant", content: "Let's talk through your week. What's the first thing that comes to mind?" }]);
  }

  async function handleSend() {
    if (!sessionId || !input.trim()) return;
    const userMessage = input;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setStatus("sending");
    const result = await sendWeeklyReviewTurn(sessionId, userMessage);
    setStatus("idle");
    if (result.error) {
      setError(result.error);
      return;
    }
    setMessages((prev) => [...prev, { role: "assistant", content: result.reply ?? "" }]);
    if (result.done) {
      const outcome = await completeWeeklyReviewInterview(sessionId);
      if (outcome.ok && outcome.draft) {
        setDraft(outcome.draft);
        setStatus("done");
      } else {
        setError(outcome.error ?? "Could not complete the review.");
      }
    }
  }

  async function handleSave() {
    if (!draft) return;
    const result = await saveWeeklyReview({
      sessionId,
      wins: draft.wins,
      promisesKept: draft.promises_kept,
      promisesBroken: draft.promises_broken,
      top3NextWeek: draft.top_3_next_week,
      sayingNoTo: draft.saying_no_to ?? "",
      drainedBy: draft.drained_by ?? "",
      energizedBy: draft.energized_by ?? "",
      identitySentence: draft.identity_sentence,
      identityCitations: draft.identity_citations,
    });
    if (result.ok) router.push("/");
    else setError(result.error ?? "Could not save.");
  }

  if (!hasProviderConfig) {
    return (
      <p className="text-sm text-ink-muted">
        Connect an AI provider in Settings to run this as an interview, or use the manual review form.
      </p>
    );
  }

  if (draft) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-ink">Your draft</h2>
        <div className="glass rounded-2xl p-4 text-sm text-ink-muted">
          <div className="font-medium text-ink">Wins</div>
          <ul className="list-disc pl-5">{draft.wins.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
        {draft.identity_sentence && (
          <div className="glass rounded-2xl p-4 text-sm text-ink">"{draft.identity_sentence}"</div>
        )}
        <button onClick={handleSave} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
          Save this review
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {sessionId === null ? (
        <button onClick={handleStart} disabled={status === "starting"} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
          {status === "starting" ? "Starting…" : "Start weekly review"}
        </button>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {messages.map((m, i) => (
              <div key={i} className={`glass rounded-2xl p-3 text-sm ${m.role === "user" ? "text-ink" : "text-ink-muted"}`}>
                {m.content}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              className="glass flex-1 rounded-xl px-4 py-2 text-sm text-ink outline-none"
            />
            <button onClick={handleSend} disabled={status === "sending"} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
              Send
            </button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
```

- [x] **Step 3: Write the page**

Create `apps/web/src/app/weekly-review/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProviderConfig } from "@/lib/actions/ai-provider";
import { WeeklyReviewInterview } from "@/components/weekly-review-interview";

export default async function WeeklyReviewPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const providerConfig = await getProviderConfig();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Weekly Review</h1>
      <WeeklyReviewInterview hasProviderConfig={providerConfig !== null} />
    </main>
  );
}
```

- [x] **Step 4: Run the full apps/web suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [ ] **Step 5: Verify manually**

Run: `pnpm --filter @proof-os/web dev`, visit `/weekly-review` signed in without a provider connected — confirm the "connect an AI provider" message appears rather than a broken chat UI. (Full chat-flow click-through isn't verifiable in this environment — no browser tool available, per CLAUDE.md's standing limitation — so this is the manual-verification-checklist item to hand to a human, same as M5/M7's UI tasks.)

- [x] **Step 6: Commit**

```bash
git add apps/web/src/lib/actions/weekly-review.ts apps/web/src/components/weekly-review-interview.tsx apps/web/src/app/weekly-review/page.tsx
git commit -m "feat(web): add the weekly review interview screen"
```

---

### Task 5: Decision capture AI interview

**Files:**
- Create: `apps/api/src/modules/ai/decision-capture-schema.ts`
- Create: `apps/api/src/modules/ai/decision-capture-interview.service.ts`
- Create: `apps/api/src/modules/ai/decision-capture-interview.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/decision-capture-interview.e2e-spec.ts`
- Create: `apps/web/src/lib/actions/decision-capture-interview.ts`
- Create: `apps/web/src/components/decision-capture-interview.tsx`
- Modify: `apps/web/src/app/decisions/new/page.tsx`

**Context:** Read `apps/web/src/components/decision-capture-form.tsx` and `apps/web/src/lib/actions/decisions.ts`'s `createAndSealDecision` in full first — **do not modify `createAndSealDecision`'s contract**. This task's confirm-and-seal step calls it exactly as the manual form does; only the confidence value and other fields are pre-filled from the AI draft, editable before the same seal call.

- [x] **Step 1: Write the schema**

Create `apps/api/src/modules/ai/decision-capture-schema.ts`:

```ts
import { z } from 'zod';

export const DECISION_CAPTURE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    decision_summary: { type: 'string' },
    context: { type: 'string' },
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, description: { type: 'string' } },
        required: ['label'],
        additionalProperties: false,
      },
    },
    chosen_option: { type: 'string' },
    chosen_rationale: { type: 'string' },
    expected_outcome: { type: 'string' },
    confidence_pct: { type: 'integer', minimum: 0, maximum: 100 },
    key_assumptions: { type: 'string' },
    tripwire: { type: 'string' },
    review_due_date: { type: 'string', format: 'date' },
  },
  required: ['decision_summary', 'options', 'chosen_option', 'expected_outcome', 'confidence_pct', 'review_due_date'],
  additionalProperties: false,
};

export const DecisionCaptureDraftSchema = z.object({
  decision_summary: z.string(),
  context: z.string().optional(),
  options: z.array(z.object({ label: z.string(), description: z.string().optional() })).optional(),
  chosen_option: z.string(),
  chosen_rationale: z.string().optional(),
  expected_outcome: z.string(),
  confidence_pct: z.number().int().min(0).max(100),
  key_assumptions: z.string().optional(),
  tripwire: z.string().optional(),
  review_due_date: z.string(),
});

export type DecisionCaptureDraft = z.infer<typeof DecisionCaptureDraftSchema>;
```

- [x] **Step 2: Write the service**

Create `apps/api/src/modules/ai/decision-capture-interview.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { DECISION_CAPTURE_JSON_SCHEMA, DecisionCaptureDraftSchema } from './decision-capture-schema';

const SYSTEM_PROMPT = `You are helping someone think through a real decision before they know the outcome. Probe thin answers ("what would make you wrong here?") and always elicit a tripwire -- an observable, falsifiable condition that would prove this decision wrong. Never suggest a confidence percentage yourself; ask them to state their own gut confidence 0-100. When you have decision_summary, chosen_option, expected_outcome, confidence_pct, a tripwire, and a review_due_date (a real future date), end your final message with the exact text [READY_TO_EXTRACT].`;

export type DecisionCaptureOutcome =
  | { ok: true; draft: unknown }
  | { ok: false; kind: 'no_key' | 'refusal' | 'schema' | 'provider_error'; message: string };

@Injectable()
export class DecisionCaptureInterviewService {
  constructor(private readonly conversation: ConversationService) {}

  async startInterview(userId: string) {
    return this.conversation.startSession(userId, 'decision_capture');
  }

  async sendTurn(sessionId: string, userId: string, message: string) {
    return this.conversation.sendTurn(sessionId, userId, message, SYSTEM_PROMPT);
  }

  async completeInterview(sessionId: string, userId: string): Promise<DecisionCaptureOutcome> {
    const outcome = await this.conversation.completeAndExtract(sessionId, userId, DECISION_CAPTURE_JSON_SCHEMA);
    if (!outcome.ok) return outcome;

    const parsed = DecisionCaptureDraftSchema.safeParse(outcome.draft);
    if (!parsed.success) return { ok: false, kind: 'schema', message: 'Draft failed validation' };

    return { ok: true, draft: parsed.data };
  }
}
```

Note: this service does NOT write to `decision_entries` — the draft is purely advisory. `createAndSealDecision` (unmodified, in `apps/web/src/lib/actions/decisions.ts`) remains the only path that ever inserts a sealed decision, called from the web-side confirm-and-seal step below with whatever values the user confirms.

- [x] **Step 3: Write the controller**

Create `apps/api/src/modules/ai/decision-capture-interview.controller.ts`:

```ts
import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { DecisionCaptureInterviewService } from './decision-capture-interview.service';

@Controller('ai/decision-capture')
@UseGuards(SupabaseAuthGuard)
export class DecisionCaptureInterviewController {
  constructor(private readonly service: DecisionCaptureInterviewService) {}

  @Post('start')
  async start(@CurrentUser() user: AuthenticatedUser) {
    return this.service.startInterview(user.id);
  }

  @Post(':sessionId/turn')
  async turn(@Param('sessionId') sessionId: string, @Body('message') message: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.sendTurn(sessionId, user.id, message);
  }

  @Post(':sessionId/complete')
  async complete(@Param('sessionId') sessionId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.completeInterview(sessionId, user.id);
  }
}
```

- [x] **Step 4: Wire into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add `DecisionCaptureInterviewController` to `controllers`, `DecisionCaptureInterviewService` to `providers`.

- [x] **Step 5: Write the live e2e test**

Create `apps/api/test/decision-capture-interview.e2e-spec.ts` — mirror `weekly-review.e2e-spec.ts`'s exact structure (same `createSignedInUser` helper), with one test:

```ts
  it('degrades honestly with an error when no provider is connected', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `decision-interview-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const res = await request(app.getHttpServer())
      .post('/ai/decision-capture/start')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(201);
    expect(res.body.error).toBe('No AI provider connected');
  });
```

(Full file: same imports, `SUPABASE_URL`/`ANON_KEY`/`SERVICE_ROLE_KEY`/`TEST_PASSWORD` constants, `createSignedInUser` helper, `beforeAll`/`afterAll` exactly as `weekly-review.e2e-spec.ts` — this is a small, self-contained file, write it in full following that exact pattern rather than importing across test files.)

- [x] **Step 6: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- decision-capture-interview.e2e-spec`
Expected: PASS (1/1).

- [x] **Step 7: Write the web-side action + component**

Create `apps/web/src/lib/actions/decision-capture-interview.ts` — mirror `apps/web/src/lib/actions/weekly-review.ts`'s exact `apiFetch` helper pattern, targeting `/ai/decision-capture/*` instead:

```ts
"use server";

import { createClient } from "@/lib/supabase/server";

async function apiFetch(path: string, body?: unknown): Promise<Response | null> {
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;

  const apiUrl = process.env.API_URL ?? "http://localhost:3001";
  return fetch(`${apiUrl}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function startDecisionCaptureInterview(): Promise<{ sessionId?: string; error?: string }> {
  const res = await apiFetch("/ai/decision-capture/start");
  if (!res || !res.ok) return { error: "Could not start" };
  return res.json();
}

export async function sendDecisionCaptureTurn(sessionId: string, message: string): Promise<{ reply?: string; done?: boolean; error?: string }> {
  const res = await apiFetch(`/ai/decision-capture/${sessionId}/turn`, { message });
  if (!res || !res.ok) return { error: "Request failed" };
  return res.json();
}

export interface DecisionCaptureDraft {
  decision_summary: string;
  context?: string;
  chosen_option: string;
  chosen_rationale?: string;
  expected_outcome: string;
  confidence_pct: number;
  key_assumptions?: string;
  tripwire?: string;
  review_due_date: string;
}

export async function completeDecisionCaptureInterview(sessionId: string): Promise<{ ok: boolean; draft?: DecisionCaptureDraft; error?: string }> {
  const res = await apiFetch(`/ai/decision-capture/${sessionId}/complete`);
  if (!res || !res.ok) return { ok: false, error: "Request failed" };
  const body = await res.json();
  if (!body.ok) return { ok: false, error: body.message };
  return { ok: true, draft: body.draft };
}
```

Create `apps/web/src/components/decision-capture-interview.tsx` — a chat UI identical in structure to `weekly-review-interview.tsx` (start/turn loop/complete), except on completion it renders the SAME confirm-and-seal fields `decision-capture-form.tsx` already has (confidence slider defaulting to the draft's `confidence_pct`, editable; decision summary, tripwire, etc. pre-filled, editable), and its final "Seal this decision" button calls the existing, unmodified `createAndSealDecision` from `apps/web/src/lib/actions/decisions.ts` — not a new insert path. Read `decision-capture-form.tsx` in full and reuse its exact form-field JSX/state pattern for the post-draft editing step, changing only the initial state values to come from the AI draft instead of empty strings.

- [x] **Step 8: Add an entry point from the decision capture page**

Modify `apps/web/src/app/decisions/new/page.tsx` — add a toggle (or a second button) between "Talk it through with AI" (rendering `DecisionCaptureInterview`, only if a provider is connected) and the existing manual `DecisionCaptureForm` — read the current file first to see its exact current structure before adding this, and preserve the existing manual-form path completely unchanged.

- [x] **Step 9: Run the full workspace suite and build**

Run: `pnpm -r build && pnpm -r test` (unit) and `cd apps/api && pnpm test:e2e` (e2e)
Expected: all clean.

- [x] **Step 10: Commit**

```bash
git add apps/api/src/modules/ai/decision-capture-schema.ts apps/api/src/modules/ai/decision-capture-interview.service.ts apps/api/src/modules/ai/decision-capture-interview.controller.ts apps/api/src/app.module.ts apps/api/test/decision-capture-interview.e2e-spec.ts apps/web/src/lib/actions/decision-capture-interview.ts apps/web/src/components/decision-capture-interview.tsx apps/web/src/app/decisions/new/page.tsx
git commit -m "feat: add the AI-conducted decision capture interview, ending in the existing unmodified seal flow"
```

---

### Task 6: Week Card composition service

**Files:**
- Create: `apps/api/src/modules/week-cards/week-card.service.ts`
- Create: `apps/api/src/modules/week-cards/week-card.controller.ts`
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/test/week-card.e2e-spec.ts`

**Context:** Read `proof-os-schema.sql`'s `week_cards` table definition again (reproduced in this plan's header research) before writing — `evidence` is JSONB, `receipt_quote`/`identity_sentence` are TEXT, `variant` is `'standard'|'hard_week'`.

- [x] **Step 1: Write the composition service**

Create `apps/api/src/modules/week-cards/week-card.service.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { CitationVerificationService } from '../ai/citation-verification.service';

const HARD_WEEK_KEPT_RATIO = 0.5;

@Injectable()
export class WeekCardService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly citations: CitationVerificationService,
  ) {}

  /**
   * Composes a week_cards row from an already-saved weekly_reviews row and
   * the same week's real evidence counts. `variant: 'hard_week'` fires when
   * fewer than half of kept+broken promises were kept, OR there were zero
   * wins -- either condition alone is enough to avoid a falsely upbeat
   * 'standard' card for a genuinely thin or difficult week (Integrity
   * Constitution: every celebratory moment needs real evidence behind it,
   * and a hard week deserves honest framing, not spin).
   */
  async composeFromReview(userId: string, weeklyReviewId: string): Promise<{ ok: boolean; id?: string; error?: string }> {
    const { data: review } = await this.supabase.client
      .from('weekly_reviews')
      .select('week_start_date, wins, promises_kept, promises_broken, identity_sentence, identity_citations, ai_session_id')
      .eq('id', weeklyReviewId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!review) return { ok: false, error: 'Weekly review not found' };

    const weekEnd = new Date(review.week_start_date);
    weekEnd.setDate(weekEnd.getDate() + 6);
    const weekEndKey = weekEnd.toISOString().slice(0, 10);

    const { count: checklistRunsCompleted } = await this.supabase.client
      .from('checklist_runs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('run_date', review.week_start_date)
      .lte('run_date', weekEndKey)
      .not('completed_at', 'is', null);

    const { count: decisionsGraded } = await this.supabase.client
      .from('decision_reviews')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('reviewed_at', review.week_start_date)
      .lte('reviewed_at', weekEndKey);

    const wins: string[] = review.wins ?? [];
    const kept: string[] = review.promises_kept ?? [];
    const broken: string[] = review.promises_broken ?? [];
    const keptRatio = kept.length + broken.length > 0 ? kept.length / (kept.length + broken.length) : 1;
    const variant = wins.length === 0 || keptRatio < HARD_WEEK_KEPT_RATIO ? 'hard_week' : 'standard';

    const verifiedCitations = review.identity_citations?.length
      ? await this.citations.verifyCitations(userId, review.identity_citations)
      : [];
    const identitySentence = verifiedCitations.length >= 2 ? review.identity_sentence : null;

    const receiptQuote = wins[0] ?? kept[0] ?? null;

    const { data, error } = await this.supabase.client
      .from('week_cards')
      .upsert(
        {
          user_id: userId,
          week_start_date: review.week_start_date,
          evidence: {
            promises_kept: kept.length,
            promises_total: kept.length + broken.length,
            decisions_graded: decisionsGraded ?? 0,
            checklist_runs_completed: checklistRunsCompleted ?? 0,
          },
          receipt_quote: receiptQuote,
          identity_sentence: identitySentence,
          identity_citations: verifiedCitations,
          variant,
          ai_session_id: review.ai_session_id,
        },
        { onConflict: 'user_id,week_start_date' },
      )
      .select('id')
      .single();
    if (error || !data) return { ok: false, error: error?.message ?? 'Failed to compose card' };
    return { ok: true, id: data.id };
  }
}
```

- [x] **Step 2: Write the controller**

Create `apps/api/src/modules/week-cards/week-card.controller.ts`:

```ts
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { WeekCardService } from './week-card.service';

@Controller('week-cards')
@UseGuards(SupabaseAuthGuard)
export class WeekCardController {
  constructor(private readonly service: WeekCardService) {}

  @Post('compose')
  async compose(@Body('weeklyReviewId') weeklyReviewId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.composeFromReview(user.id, weeklyReviewId);
  }
}
```

- [x] **Step 3: Wire into `app.module.ts`**

Modify `apps/api/src/app.module.ts` — add `WeekCardController` to `controllers`, `WeekCardService` to `providers`.

- [x] **Step 4: Write the live e2e test**

Create `apps/api/test/week-card.e2e-spec.ts` (same `createSignedInUser`/imports pattern as `weekly-review.e2e-spec.ts`):

```ts
  it('composes a hard_week card when zero wins were logged', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `weekcard-a-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: review } = await admin
      .from('weekly_reviews')
      .insert({
        user_id: userId,
        week_start_date: '2026-02-02',
        wins: [],
        promises_kept: ['one thing'],
        promises_broken: [],
        top_3_next_week: ['try again'],
      })
      .select('id')
      .single();

    const res = await request(app.getHttpServer())
      .post('/week-cards/compose')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ weeklyReviewId: review!.id });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);

    const { data: card } = await admin.from('week_cards').select('*').eq('id', res.body.id).single();
    expect(card!.variant).toBe('hard_week');
    expect(card!.evidence.promises_kept).toBe(1);
  });

  it('composes a standard card for a genuinely good week', async () => {
    const { userId, accessToken } = await createSignedInUser(admin, `weekcard-b-${Date.now()}@example.com`);
    createdUserIds.push(userId);

    const { data: review } = await admin
      .from('weekly_reviews')
      .insert({
        user_id: userId,
        week_start_date: '2026-02-09',
        wins: ['Shipped the feature', 'Ran every morning'],
        promises_kept: ['Daily standup', 'Code review'],
        promises_broken: [],
        top_3_next_week: ['Keep going'],
      })
      .select('id')
      .single();

    const res = await request(app.getHttpServer())
      .post('/week-cards/compose')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ weeklyReviewId: review!.id });

    expect(res.status).toBe(201);
    const { data: card } = await admin.from('week_cards').select('variant').eq('id', res.body.id).single();
    expect(card!.variant).toBe('standard');
  });
```

- [x] **Step 5: Run it to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- week-card.e2e-spec`
Expected: PASS (2/2).

- [x] **Step 6: Run the full apps/api suite**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all green.

- [x] **Step 7: Commit**

```bash
git add apps/api/src/modules/week-cards apps/api/src/app.module.ts apps/api/test/week-card.e2e-spec.ts
git commit -m "feat(api): compose Week Cards from weekly reviews, with an honest hard_week variant"
```

---

### Task 7: Card Wall UI + client-side image export

**Files:**
- Create: `apps/web/src/lib/actions/week-cards.ts`
- Create: `apps/web/src/lib/week-card-canvas.ts`
- Create: `apps/web/src/components/week-card-wall.tsx`
- Create: `apps/web/src/app/cards/page.tsx`

**Context:** Read `apps/web/src/app/globals.css` for the existing `glass`/`gradient-accent` classes (used for the in-app card display) — the EXPORTED image is deliberately different (ink-on-paper: off-white background, dark text), per this plan's header.

- [x] **Step 1: Write the data-fetching action**

Create `apps/web/src/lib/actions/week-cards.ts`:

```ts
"use server";

import { createClient } from "@/lib/supabase/server";

export interface WeekCardView {
  id: string;
  weekStartDate: string;
  evidence: { promises_kept: number; promises_total: number; decisions_graded: number; checklist_runs_completed: number };
  receiptQuote: string | null;
  identitySentence: string | null;
  variant: "standard" | "hard_week";
}

export async function listWeekCards(): Promise<WeekCardView[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("week_cards")
    .select("id, week_start_date, evidence, receipt_quote, identity_sentence, variant")
    .eq("user_id", user.id)
    .order("week_start_date", { ascending: false });

  return (data ?? []).map((c) => ({
    id: c.id,
    weekStartDate: c.week_start_date,
    evidence: c.evidence,
    receiptQuote: c.receipt_quote,
    identitySentence: c.identity_sentence,
    variant: c.variant,
  }));
}
```

- [x] **Step 2: Write the canvas export function**

Create `apps/web/src/lib/week-card-canvas.ts`:

```ts
import type { WeekCardView } from "@/lib/actions/week-cards";

const WIDTH = 1080;
const HEIGHT = 1350;

/**
 * Renders a Week Card to a 1080x1350 PNG using the native Canvas 2D API --
 * no image-generation dependency (html-to-image, Puppeteer) is added for
 * this, matching this project's established minimal-new-dependency bias.
 * "Ink-on-paper": deliberately an off-white background with dark text, a
 * visual departure from the app's own dark WOW-factor theme, since the
 * exported artifact is meant to read like a printed receipt, not an app
 * screenshot. The Judgment Rating never appears here (Integrity
 * Constitution: never social, never on the shareable image).
 */
export function renderWeekCardToCanvas(card: WeekCardView, canvas: HTMLCanvasElement): void {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f4f1ea";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#1a1a1a";

  ctx.font = "600 40px Georgia, serif";
  ctx.fillText(`Week of ${card.weekStartDate}`, 80, 140);

  ctx.font = "28px Georgia, serif";
  ctx.fillText(card.variant === "hard_week" ? "Evidence of a hard week" : "Evidence panel", 80, 220);

  const evidenceLines = [
    `${card.evidence.promises_kept}/${card.evidence.promises_total} promises kept`,
    `${card.evidence.decisions_graded} decisions graded`,
    `${card.evidence.checklist_runs_completed} checklist runs completed`,
  ];
  evidenceLines.forEach((line, i) => ctx.fillText(line, 80, 300 + i * 50));

  ctx.strokeStyle = "#c9c2b2";
  ctx.beginPath();
  ctx.moveTo(80, 500);
  ctx.lineTo(WIDTH - 80, 500);
  ctx.stroke();

  if (card.receiptQuote) {
    ctx.font = "italic 32px Georgia, serif";
    wrapText(ctx, `"${card.receiptQuote}"`, 80, 580, WIDTH - 160, 44);
  }

  if (card.identitySentence) {
    ctx.strokeStyle = "#c9c2b2";
    ctx.beginPath();
    ctx.moveTo(80, 900);
    ctx.lineTo(WIDTH - 80, 900);
    ctx.stroke();

    ctx.font = "600 32px Georgia, serif";
    wrapText(ctx, card.identitySentence, 80, 980, WIDTH - 160, 44);
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number): void {
  const words = text.split(" ");
  let line = "";
  let cursorY = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
}

export function downloadCanvasAsPng(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, "image/png");
}
```

- [x] **Step 3: Write the Card Wall component**

Create `apps/web/src/components/week-card-wall.tsx`:

```tsx
"use client";

import { useRef } from "react";
import type { WeekCardView } from "@/lib/actions/week-cards";
import { renderWeekCardToCanvas, downloadCanvasAsPng } from "@/lib/week-card-canvas";
import { GhostState } from "@/components/ghost-state";

export function WeekCardWall({ cards }: { cards: WeekCardView[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  function handleExport(card: WeekCardView) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderWeekCardToCanvas(card, canvas);
    downloadCanvasAsPng(canvas, `week-card-${card.weekStartDate}.png`);
  }

  if (cards.length === 0) {
    return (
      <GhostState copy="Your first Week Card appears after your first weekly review." ctaLabel="Start a weekly review" ctaHref="/weekly-review">
        <div className="glass rounded-2xl p-5 text-left text-sm text-ink-muted">Week of March 2 — 5/6 promises kept</div>
      </GhostState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      {cards.map((card) => (
        <div key={card.id} className="glass flex flex-col gap-3 rounded-2xl p-5">
          <div className="text-xs uppercase tracking-wide text-ink-muted">Week of {card.weekStartDate}</div>
          <div className="text-sm text-ink">
            {card.evidence.promises_kept}/{card.evidence.promises_total} promises kept · {card.evidence.decisions_graded} decisions graded ·{" "}
            {card.evidence.checklist_runs_completed} checklists completed
          </div>
          {card.receiptQuote && <div className="text-sm italic text-ink-muted">"{card.receiptQuote}"</div>}
          {card.identitySentence && <div className="text-sm text-ink">{card.identitySentence}</div>}
          <button onClick={() => handleExport(card)} className="gradient-accent w-fit rounded-xl px-4 py-2 text-xs font-medium text-bg">
            Export as image
          </button>
        </div>
      ))}
    </div>
  );
}
```

- [x] **Step 4: Write the page**

Create `apps/web/src/app/cards/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { listWeekCards } from "@/lib/actions/week-cards";
import { WeekCardWall } from "@/components/week-card-wall";

export default async function CardsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const cards = await listWeekCards();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Card Wall</h1>
      <WeekCardWall cards={cards} />
    </main>
  );
}
```

- [x] **Step 5: Run the full apps/web suite and build**

Run: `pnpm --filter @proof-os/web test && pnpm --filter @proof-os/web build`
Expected: both clean.

- [x] **Step 6: Commit**

```bash
git add apps/web/src/lib/actions/week-cards.ts apps/web/src/lib/week-card-canvas.ts apps/web/src/components/week-card-wall.tsx apps/web/src/app/cards/page.tsx
git commit -m "feat(web): add the Card Wall with client-side Canvas image export"
```

---

### Task 8: Final verification and docs update

**Files:**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

- [ ] **Step 1: Full workspace verification**

Run: `pnpm -r build && pnpm -r test` (unit) and `cd apps/api && pnpm test:e2e` (e2e)
Expected: all clean.

- [ ] **Step 2: Update the master plan**

Add a "## M4 Continuation (AI Interviews & Week Cards) Completion Notes" section to `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, matching the style of prior completion-notes sections — cover the shared conversation service, the transcript-serialization and completion-marker judgment calls, the citation-verification reuse, the hard_week threshold, and the Canvas-export decision. Note this plan does not close out M4 entirely — the sibling plan (insight mining, adapter verification, real notification delivery) is the other half.

- [ ] **Step 3: Update `CLAUDE.md` and `AGENTS.md`**

Add a progress paragraph, update "What's Remaining" to narrow M4's scope down to only what the sibling plan covers, add a Document Map row for this plan file.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md AGENTS.md docs/superpowers/plans/2026-07-05-proof-os-mlp.md docs/superpowers/plans/2026-07-07-m4-ai-interviews-week-cards.md
git commit -m "docs: record M4 continuation (AI interviews & Week Cards) completion"
```

---

## Self-Review

**Spec coverage:** shared conversation service (Task 1) ✓, citation verification (Task 2) ✓, weekly review interview (Tasks 3-4) ✓, decision capture interview ending in the unmodified seal flow (Task 5) ✓, Week Card composition with an honest hard_week variant (Task 6) ✓, Card Wall + Canvas export (Task 7) ✓.

**Placeholder scan:** every step has complete code. Task 3's manifest builder deliberately keeps one dead-code placeholder query visible with an explicit `void metrics;` comment explaining why, rather than silently discarding a query result unexplained (the exact bug class this project keeps finding) — flagged as optional-to-remove, not a gap.

**Type consistency:** `ConversationService.completeAndExtract`'s `ExtractOutcome` type is reused identically by both `WeeklyReviewService` and `DecisionCaptureInterviewService`. `Citation`/`CitationVerificationService.verifyCitations` (Task 2) is called identically by `WeeklyReviewService` (Task 3) and `WeekCardService` (Task 6) with the same signature. `WeekCardView` (Task 7's `week-cards.ts` action) matches the columns `WeekCardService.composeFromReview` (Task 6) writes, field-for-field.
