import { OpenAiAdapter } from './openai.adapter';
import { SchemaValidationError } from './errors';

export class OpenAiCompatibleAdapter extends OpenAiAdapter {
  constructor(apiKey: string, model: string, baseUrl: string) {
    super(apiKey, model, baseUrl);
  }

  override async extract(transcript: string, jsonSchema: object): Promise<unknown> {
    try {
      return await super.extract(transcript, jsonSchema);
    } catch {
      // Fall back to instruction-based JSON prompting -- the zod layer
      // above the adapter validates either way, so callers never branch
      // on which path produced the result (architecture doc §4.3).
      const prompted = `${transcript}\n\nRespond with ONLY JSON matching this schema, no other text:\n${JSON.stringify(jsonSchema)}`;
      const text = await this.callRaw(prompted);
      try {
        return JSON.parse(text);
      } catch (e) {
        throw new SchemaValidationError((e as Error).message, text);
      }
    }
  }

  private async callRaw(prompt: string): Promise<string> {
    const chunks: string[] = [];
    for await (const chunk of this.converse([{ role: 'user', content: prompt }], '')) {
      if (chunk.type === 'token' && chunk.text) chunks.push(chunk.text);
    }
    return chunks.join('');
  }
}
