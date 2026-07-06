import { z } from 'zod';

export const DECISION_CAPTURE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    decision_summary: { type: 'string' },
    context: { type: 'string' },
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, description: { type: 'string' } },
        required: ['label'],
        additionalProperties: false,
      },
    },
    chosen_option: { type: 'string' },
    chosen_rationale: { type: 'string' },
    expected_outcome: { type: 'string' },
    confidence_pct: { type: 'integer', minimum: 0, maximum: 100 },
    key_assumptions: { type: 'string' },
    tripwire: { type: 'string' },
    review_due_date: { type: 'string', format: 'date' },
  },
  required: ['decision_summary', 'options', 'chosen_option', 'expected_outcome', 'confidence_pct', 'review_due_date'],
  additionalProperties: false,
};

export const DecisionCaptureDraftSchema = z.object({
  decision_summary: z.string(),
  context: z.string().optional(),
  options: z.array(z.object({ label: z.string(), description: z.string().optional() })).optional(),
  chosen_option: z.string(),
  chosen_rationale: z.string().optional(),
  expected_outcome: z.string(),
  confidence_pct: z.number().int().min(0).max(100),
  key_assumptions: z.string().optional(),
  tripwire: z.string().optional(),
  review_due_date: z.string(),
});

export type DecisionCaptureDraft = z.infer<typeof DecisionCaptureDraftSchema>;
