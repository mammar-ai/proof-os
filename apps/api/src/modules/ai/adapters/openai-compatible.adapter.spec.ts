import { OpenAiCompatibleAdapter } from './openai-compatible.adapter';

describe('OpenAiCompatibleAdapter (mocked fetch)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('falls back to instruction-based prompting when response_format is rejected', async () => {
    let callCount = 0;
    global.fetch = jest.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        return { ok: false, status: 400, json: async () => ({ error: { message: 'response_format not supported' } }) };
      }
      return { ok: true, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) };
    }) as unknown as typeof fetch;

    const adapter = new OpenAiCompatibleAdapter('test-key', 'local-model', 'http://localhost:11434/v1');
    const result = await adapter.extract('describe a checklist', {});
    expect(result).toEqual({ ok: true });
    expect(callCount).toBe(2);
  });
});
