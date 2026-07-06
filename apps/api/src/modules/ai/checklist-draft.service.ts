import { Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { EncryptionService } from './encryption.service';
import { createAdapter } from './adapters/adapter-factory';
import { RefusalError, SchemaValidationError } from './adapters/errors';
import { CHECKLIST_DRAFT_JSON_SCHEMA, ChecklistDraftSchema, type ChecklistDraft } from './checklist-draft-schema';
import { buildDraftPrompt } from './checklist-draft-prompt';

export type ChecklistDraftOutcome =
  | { ok: true; draft: ChecklistDraft }
  | { ok: false; kind: 'no_key' | 'refusal' | 'schema' | 'provider_error'; message: string };

@Injectable()
export class ChecklistDraftService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly encryption: EncryptionService,
  ) {}

  async draft(userId: string, description: string): Promise<ChecklistDraftOutcome> {
    const client = this.supabase.client;

    const { data: config } = await client
      .from('ai_provider_configs')
      .select('provider, base_url, encrypted_key, model')
      .eq('user_id', userId)
      .eq('is_default', true)
      .maybeSingle();
    if (!config) {
      return { ok: false, kind: 'no_key', message: 'No AI provider connected' };
    }

    const adapter = createAdapter({
      provider: config.provider,
      apiKey: this.encryption.decrypt(config.encrypted_key),
      model: config.model,
      baseUrl: config.base_url,
    });

    const { data: session, error: sessionError } = await client
      .from('ai_review_sessions')
      .insert({
        user_id: userId,
        session_type: 'checklist_draft',
        modality: 'chat',
        transcript: description,
        provider: config.provider,
        model_used: config.model,
        status: 'in_progress',
      })
      .select('id')
      .single();
    if (sessionError || !session) throw new NotFoundException('Could not start an AI session');

    const { data: userRow } = await client.from('users').select('archetype').eq('id', userId).maybeSingle();
    const prompt = buildDraftPrompt(description, userRow?.archetype ?? null);

    const outcome = await this.extractWithOneRepair(adapter, prompt);

    await client
      .from('ai_review_sessions')
      .update({
        status: outcome.ok ? 'completed' : 'failed',
        structured_extraction: outcome.ok ? outcome.draft : null,
        ended_at: new Date().toISOString(),
      })
      .eq('id', session.id);

    return outcome;
  }

  private async extractWithOneRepair(
    adapter: ReturnType<typeof createAdapter>,
    description: string,
  ): Promise<ChecklistDraftOutcome> {
    try {
      const raw = await adapter.extract(description, CHECKLIST_DRAFT_JSON_SCHEMA);
      const parsed = ChecklistDraftSchema.safeParse(raw);
      if (parsed.success) return { ok: true, draft: parsed.data };

      // One automatic repair re-prompt, appending the validation issues.
      const repairPrompt = `${description}\n\nYour previous draft failed validation: ${JSON.stringify(
        parsed.error.issues,
      )}. Produce a corrected draft.`;
      const repaired = await adapter.extract(repairPrompt, CHECKLIST_DRAFT_JSON_SCHEMA);
      const repairedParsed = ChecklistDraftSchema.safeParse(repaired);
      if (repairedParsed.success) return { ok: true, draft: repairedParsed.data };

      return { ok: false, kind: 'schema', message: 'The draft did not pass validation after one retry' };
    } catch (e) {
      if (e instanceof RefusalError) {
        return { ok: false, kind: 'refusal', message: 'The provider declined to draft this checklist' };
      }
      if (e instanceof SchemaValidationError) {
        return { ok: false, kind: 'schema', message: 'The draft was not valid JSON' };
      }
      return { ok: false, kind: 'provider_error', message: (e as Error).message };
    }
  }
}
