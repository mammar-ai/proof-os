import { AnthropicAdapter } from './anthropic.adapter';
import { OpenAiAdapter } from './openai.adapter';
import { GeminiAdapter } from './gemini.adapter';
import { OpenRouterAdapter } from './openrouter.adapter';
import { OpenAiCompatibleAdapter } from './openai-compatible.adapter';
import type { LlmAdapter } from './llm-adapter.interface';

export interface ResolvedProviderConfig {
  provider: 'anthropic' | 'openai' | 'google' | 'openrouter' | 'custom';
  apiKey: string;
  model: string;
  baseUrl: string | null;
}

export function createAdapter(config: ResolvedProviderConfig): LlmAdapter {
  switch (config.provider) {
    case 'anthropic':
      return new AnthropicAdapter(config.apiKey, config.model);
    case 'openai':
      return new OpenAiAdapter(config.apiKey, config.model);
    case 'google':
      return new GeminiAdapter(config.apiKey, config.model);
    case 'openrouter':
      return new OpenRouterAdapter(config.apiKey, config.model);
    case 'custom':
      if (!config.baseUrl) throw new Error('Custom provider requires a base URL');
      return new OpenAiCompatibleAdapter(config.apiKey, config.model, config.baseUrl);
  }
}
