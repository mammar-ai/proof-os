import { GeminiAdapter } from './gemini.adapter';
import { RefusalError } from './errors';

describe('GeminiAdapter (mocked fetch)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('extract() parses the JSON text out of the candidate response', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] }, finishReason: 'STOP' }],
      }),
    }) as unknown as typeof fetch;

    const adapter = new GeminiAdapter('test-key', 'gemini-2.5-flash');
    const result = await adapter.extract('describe something', { type: 'object' });
    expect(result).toEqual({ ok: true });
  });

  it('throws RefusalError on a safety finishReason', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ finishReason: 'SAFETY' }] }),
    }) as unknown as typeof fetch;

    const adapter = new GeminiAdapter('test-key', 'gemini-2.5-flash');
    await expect(adapter.extract('x', {})).rejects.toThrow(RefusalError);
  });

  it('converse() yields one buffered token chunk then done', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'hello there' }] }, finishReason: 'STOP' }],
      }),
    }) as unknown as typeof fetch;

    const adapter = new GeminiAdapter('test-key', 'gemini-2.5-flash');
    const chunks = [];
    for await (const chunk of adapter.converse([{ role: 'user', content: 'hi' }], 'You are terse.')) {
      chunks.push(chunk);
    }
    expect(chunks).toEqual([{ type: 'token', text: 'hello there' }, { type: 'done' }]);
  });
});
