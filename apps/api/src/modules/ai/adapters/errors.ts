/** The provider declined to complete the request (safety refusal) -- distinct
 * from malformed output. Never blind-retried. */
export class RefusalError extends Error {
  constructor(
    public readonly provider: string,
    public readonly detail?: string,
  ) {
    super('Provider declined to complete the request');
    this.name = 'RefusalError';
  }
}

/** extract()'s result failed zod validation. The caller gets exactly one
 * automatic repair re-prompt before falling through to degradation. */
export class SchemaValidationError extends Error {
  constructor(
    public readonly zodIssues: unknown,
    public readonly raw: unknown,
  ) {
    super('Extraction failed schema validation');
    this.name = 'SchemaValidationError';
  }
}
