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
