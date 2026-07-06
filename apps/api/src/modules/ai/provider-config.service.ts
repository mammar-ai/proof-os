import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { EncryptionService } from './encryption.service';
import { createAdapter } from './adapters/adapter-factory';
import { RefusalError } from './adapters/errors';

export interface SaveProviderConfigInput {
  provider: 'anthropic' | 'openai' | 'google' | 'openrouter' | 'custom';
  baseUrl: string | null;
  apiKey: string;
  model: string;
  backgroundModel: string | null;
}

@Injectable()
export class ProviderConfigService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly encryption: EncryptionService,
  ) {}

  async save(userId: string, input: SaveProviderConfigInput): Promise<{ id: string; keyLast4: string }> {
    if (input.provider === 'custom' && !input.baseUrl) {
      throw new BadRequestException('base_url is required for the custom provider');
    }

    // Verify-on-save: a real test call against the chosen provider. A key
    // that fails this is never persisted (architecture doc §3.5).
    const adapter = createAdapter({
      provider: input.provider,
      apiKey: input.apiKey,
      model: input.model,
      baseUrl: input.baseUrl,
    });
    try {
      const chunks: string[] = [];
      for await (const chunk of adapter.converse(
        [{ role: 'user', content: 'Reply with the single word: OK' }],
        'You are a connectivity test. Reply with exactly one word.',
      )) {
        if (chunk.type === 'token' && chunk.text) chunks.push(chunk.text);
      }
      if (chunks.join('').trim().length === 0) {
        throw new Error('Empty response from provider');
      }
    } catch (e) {
      if (e instanceof RefusalError) {
        throw new BadRequestException('Provider refused the verification call');
      }
      throw new BadRequestException(`Could not verify this key: ${(e as Error).message}`);
    }

    const client = this.supabase.client;
    const encryptedKey = this.encryption.encrypt(input.apiKey);
    const keyLast4 = input.apiKey.slice(-4);

    const { data: existing } = await client
      .from('ai_provider_configs')
      .select('id')
      .eq('user_id', userId)
      .eq('is_default', true)
      .maybeSingle();

    const row = {
      user_id: userId,
      provider: input.provider,
      base_url: input.baseUrl,
      encrypted_key: encryptedKey,
      key_last4: keyLast4,
      model: input.model,
      background_model: input.backgroundModel,
      verified_at: new Date().toISOString(),
      is_default: true,
    };

    if (existing) {
      const { error } = await client.from('ai_provider_configs').update(row).eq('id', existing.id);
      if (error) throw new BadRequestException(error.message);
      return { id: existing.id, keyLast4 };
    }

    const { data: created, error } = await client
      .from('ai_provider_configs')
      .insert(row)
      .select('id')
      .single();
    if (error || !created) throw new BadRequestException(error?.message ?? 'Failed to save provider config');
    return { id: created.id, keyLast4 };
  }

  async remove(userId: string): Promise<void> {
    const client = this.supabase.client;
    const { error } = await client.from('ai_provider_configs').delete().eq('user_id', userId);
    if (error) throw new NotFoundException(error.message);
  }
}
