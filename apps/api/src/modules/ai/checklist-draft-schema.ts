import { z } from 'zod';

/** JSON Schema sent to the provider's structured-output mode. */
export const CHECKLIST_DRAFT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    trigger_description: { type: 'string' },
    checklist_type: { type: 'string', enum: ['do_confirm', 'read_do'] },
    items: {
      type: 'array',
      minItems: 5,
      maxItems: 9,
      items: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          is_killer_item: { type: 'boolean' },
        },
        required: ['content', 'is_killer_item'],
        additionalProperties: false,
      },
    },
    killer_rationale: { type: 'string' },
  },
  required: ['name', 'trigger_description', 'checklist_type', 'items', 'killer_rationale'],
  additionalProperties: false,
};

/**
 * Defensive post-validation (architecture doc §4.2): provider schema modes
 * constrain shape, not semantics. minItems/maxItems and "exactly one killer
 * item" are exactly the kind of constraint no provider's schema mode
 * reliably enforces -- this is checked here, always, regardless of provider.
 */
export const ChecklistDraftSchema = z
  .object({
    name: z.string().min(1),
    trigger_description: z.string().min(1),
    checklist_type: z.enum(['do_confirm', 'read_do']),
    items: z
      .array(z.object({ content: z.string().min(1), is_killer_item: z.boolean() }))
      .min(5)
      .max(9),
    killer_rationale: z.string().min(1),
  })
  .refine((draft) => draft.items.filter((i) => i.is_killer_item).length === 1, {
    message: 'Exactly one item must be marked is_killer_item',
  });

export type ChecklistDraft = z.infer<typeof ChecklistDraftSchema>;
