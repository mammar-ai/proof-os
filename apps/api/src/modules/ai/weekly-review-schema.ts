import { z } from 'zod';

export const WEEKLY_REVIEW_JSON_SCHEMA = {
  type: 'object',
  properties: {
    wins: { type: 'array', items: { type: 'string' } },
    promises_kept: { type: 'array', items: { type: 'string' } },
    promises_broken: { type: 'array', items: { type: 'string' } },
    top_3_next_week: { type: 'array', maxItems: 3, items: { type: 'string' } },
    saying_no_to: { type: 'string' },
    drained_by: { type: 'string' },
    energized_by: { type: 'string' },
    identity_sentence: { type: 'string' },
    identity_citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          entry_type: { type: 'string', enum: ['checklist_run', 'habit_log', 'metric_entry', 'decision_entry', 'decision_review'] },
          entry_id: { type: 'string' },
          quote: { type: 'string' },
        },
        required: ['entry_type', 'entry_id', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['wins', 'promises_kept', 'promises_broken', 'top_3_next_week', 'identity_sentence', 'identity_citations'],
  additionalProperties: false,
};

const CitationSchema = z.object({
  entry_type: z.enum(['checklist_run', 'habit_log', 'metric_entry', 'decision_entry', 'decision_review']),
  entry_id: z.string(),
  quote: z.string(),
});

export const WeeklyReviewDraftSchema = z.object({
  wins: z.array(z.string()),
  promises_kept: z.array(z.string()),
  promises_broken: z.array(z.string()),
  top_3_next_week: z.array(z.string()).max(3),
  saying_no_to: z.string().optional(),
  drained_by: z.string().optional(),
  energized_by: z.string().optional(),
  identity_sentence: z.string(),
  identity_citations: z.array(CitationSchema),
});

export type WeeklyReviewDraft = z.infer<typeof WeeklyReviewDraftSchema>;
