import { AnthropicAdapter } from './anthropic.adapter';
import { RefusalError } from './errors';

describe('AnthropicAdapter (mocked fetch)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('extract() parses JSON from the first text content block', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn' }),
    }) as unknown as typeof fetch;

    const adapter = new AnthropicAdapter('test-key', 'claude-sonnet-5');
    expect(await adapter.extract('x', {})).toEqual({ ok: true });
  });

  it('throws RefusalError on stop_reason "refusal"', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: [], stop_reason: 'refusal' }),
    }) as unknown as typeof fetch;

    const adapter = new AnthropicAdapter('test-key', 'claude-sonnet-5');
    await expect(adapter.extract('x', {})).rejects.toThrow(RefusalError);
  });
});
