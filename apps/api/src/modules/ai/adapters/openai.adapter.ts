import type { ConverseChunk, LlmAdapter, LlmMessage } from './llm-adapter.interface';
import { RefusalError, SchemaValidationError } from './errors';

export class OpenAiAdapter implements LlmAdapter {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl: string = 'https://api.openai.com/v1',
  ) {}

  async *converse(messages: LlmMessage[], system: string): AsyncIterable<ConverseChunk> {
    const text = await this.call([{ role: 'system' as const, content: system }, ...messages]);
    yield { type: 'token', text };
    yield { type: 'done' };
  }

  async extract(transcript: string, jsonSchema: object): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: 'user', content: transcript }],
        response_format: { type: 'json_schema', json_schema: { name: 'extraction', strict: true, schema: jsonSchema } },
      }),
    });
    const json = await this.parseCompletion(res);
    try {
      return JSON.parse(json.text);
    } catch (e) {
      throw new SchemaValidationError((e as Error).message, json.text);
    }
  }

  private async call(messages: { role: string; content: string }[]): Promise<string> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, messages }),
    });
    const { text } = await this.parseCompletion(res);
    return text;
  }

  private async parseCompletion(res: Response): Promise<{ text: string }> {
    const json = (await res.json()) as {
      choices?: { message?: { content?: string; refusal?: string } }[];
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(`OpenAI request failed (${res.status}): ${json.error?.message ?? 'unknown error'}`);
    }
    const message = json.choices?.[0]?.message;
    if (message?.refusal) {
      throw new RefusalError('openai', message.refusal);
    }
    if (!message?.content) {
      throw new Error('OpenAI response had no content');
    }
    return { text: message.content };
  }
}
