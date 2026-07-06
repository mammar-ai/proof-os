import type { ConverseChunk, LlmAdapter, LlmMessage } from './llm-adapter.interface';
import { RefusalError, SchemaValidationError } from './errors';

const REFUSAL_FINISH_REASONS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT']);

/**
 * Gemini's responseSchema is a restricted subset of JSON Schema (an OpenAPI
 * 3.0 Schema Object) and rejects the whole request with a 400 if it sees a
 * keyword it doesn't recognize -- "additionalProperties" being the one this
 * project's checklist-draft schema actually used. Confirmed by a real 400
 * response, not by documentation: the fix is to strip unsupported keywords
 * recursively before sending, not to change the canonical JSON Schema (which
 * other providers, e.g. OpenAI's strict mode, actually require).
 */
function toGeminiSchema(schema: object): object {
  if (Array.isArray(schema)) {
    return schema.map((s) => (typeof s === 'object' && s !== null ? toGeminiSchema(s) : s));
  }
  const { additionalProperties: _additionalProperties, ...rest } = schema as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    result[key] = typeof value === 'object' && value !== null ? toGeminiSchema(value) : value;
  }
  return result;
}

export class GeminiAdapter implements LlmAdapter {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  private endpoint(): string {
    return `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;
  }

  async *converse(messages: LlmMessage[], system: string): AsyncIterable<ConverseChunk> {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
    };
    const text = await this.call(body);
    yield { type: 'token', text };
    yield { type: 'done' };
  }

  async extract(transcript: string, jsonSchema: object): Promise<unknown> {
    const body = {
      systemInstruction: { parts: [{ text: 'Respond with JSON matching the provided schema only.' }] },
      contents: [{ role: 'user', parts: [{ text: transcript }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: toGeminiSchema(jsonSchema),
      },
    };
    const text = await this.call(body);
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new SchemaValidationError((e as Error).message, text);
    }
  }

  private async call(body: unknown): Promise<string> {
    const res = await fetch(this.endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(`Gemini request failed (${res.status}): ${json.error?.message ?? 'unknown error'}`);
    }
    const candidate = json.candidates?.[0];
    if (candidate?.finishReason && REFUSAL_FINISH_REASONS.has(candidate.finishReason)) {
      throw new RefusalError('google', candidate.finishReason);
    }
    const text = candidate?.content?.parts?.[0]?.text;
    if (text === undefined) {
      throw new Error('Gemini response had no text content');
    }
    return text;
  }
}
