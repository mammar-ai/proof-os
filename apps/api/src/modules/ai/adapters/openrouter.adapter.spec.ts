import { OpenRouterAdapter } from './openrouter.adapter';

describe('OpenRouterAdapter (mocked fetch)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('calls the openrouter.ai base URL with the OpenAI wire shape', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = new OpenRouterAdapter('test-key', 'anthropic/claude-sonnet-5');
    await adapter.extract('x', {});

    expect(fetchMock).toHaveBeenCalledWith(
      'https://openrouter.ai/api/v1/chat/completions',
      expect.anything(),
    );
  });
});
