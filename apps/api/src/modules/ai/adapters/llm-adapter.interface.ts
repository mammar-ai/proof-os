export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ConverseChunk {
  type: 'token' | 'done';
  text?: string;
}

export interface LlmAdapter {
  /** Pass 1: multi-turn conversation. Buffered (single chunk + done) in this
   * milestone -- see the M4 plan header for why true streaming is deferred. */
  converse(messages: LlmMessage[], system: string): AsyncIterable<ConverseChunk>;

  /** Pass 2: schema-constrained extraction over a completed transcript. */
  extract(transcript: string, jsonSchema: object): Promise<unknown>;
}
