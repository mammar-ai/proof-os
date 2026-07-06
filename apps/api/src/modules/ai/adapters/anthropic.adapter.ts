import type { ConverseChunk, LlmAdapter, LlmMessage } from './llm-adapter.interface';
import { RefusalError, SchemaValidationError } from './errors';

export class AnthropicAdapter implements LlmAdapter {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async *converse(messages: LlmMessage[], system: string): AsyncIterable<ConverseChunk> {
    const text = await this.call(messages, system);
    yield { type: 'token', text };
    yield { type: 'done' };
  }

  async extract(transcript: string, jsonSchema: object): Promise<unknown> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 4096,
        messages: [{ role: 'user', content: transcript }],
        output_config: { format: { type: 'json_schema', schema: jsonSchema } },
      }),
    });
    const json = (await res.json()) as {
      content?: { type: string; text?: string }[];
      stop_reason?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(`Anthropic request failed (${res.status}): ${json.error?.message ?? 'unknown error'}`);
    }
    if (json.stop_reason === 'refusal') {
      throw new RefusalError('anthropic');
    }
    const text = json.content?.find((c) => c.type === 'text')?.text;
    if (!text) throw new Error('Anthropic response had no text content');
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new SchemaValidationError((e as Error).message, text);
    }
  }

  private async call(messages: LlmMessage[], system: string): Promise<string> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 4096,
        system,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    const json = (await res.json()) as {
      content?: { type: string; text?: string }[];
      stop_reason?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(`Anthropic request failed (${res.status}): ${json.error?.message ?? 'unknown error'}`);
    }
    if (json.stop_reason === 'refusal') {
      throw new RefusalError('anthropic');
    }
    const text = json.content?.find((c) => c.type === 'text')?.text;
    if (!text) throw new Error('Anthropic response had no text content');
    return text;
  }
}
