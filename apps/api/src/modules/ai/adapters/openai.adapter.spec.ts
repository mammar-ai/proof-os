import { OpenAiAdapter } from './openai.adapter';
import { RefusalError } from './errors';

describe('OpenAiAdapter (mocked fetch)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('extract() parses JSON from choices[0].message.content', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
    }) as unknown as typeof fetch;

    const adapter = new OpenAiAdapter('test-key', 'gpt-5');
    expect(await adapter.extract('x', {})).toEqual({ ok: true });
  });

  it('throws RefusalError when message.refusal is present', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { refusal: 'cannot help with that' } }] }),
    }) as unknown as typeof fetch;

    const adapter = new OpenAiAdapter('test-key', 'gpt-5');
    await expect(adapter.extract('x', {})).rejects.toThrow(RefusalError);
  });
});
