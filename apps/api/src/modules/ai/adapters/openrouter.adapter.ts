import { OpenAiAdapter } from './openai.adapter';

export class OpenRouterAdapter extends OpenAiAdapter {
  constructor(apiKey: string, model: string) {
    super(apiKey, model, 'https://openrouter.ai/api/v1');
  }
}
