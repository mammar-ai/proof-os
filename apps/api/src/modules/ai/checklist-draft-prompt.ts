/**
 * Prepends archetype context to a checklist-drafting prompt, when the user
 * has one set. This is separate from `ai_review_sessions.transcript` (which
 * always stores the raw, unmodified `description` the user typed) -- this
 * function only affects what's actually sent to the LLM adapter.
 *
 * Unlike the checklist-template ranking (apps/web/src/lib/
 * archetype-personalization.ts), this works for ANY archetype text, not just
 * the 6 predefined "Pick Your Proof" cards -- it's contextual framing
 * prepended to a free-text prompt, not matched against a fixed set, so a
 * custom free-text archetype benefits just as much as a predefined one.
 */
export function buildDraftPrompt(description: string, archetype: string | null): string {
  if (!archetype) return description;
  return `${description}\n\n(Context: this user described their own failure pattern as: "${archetype}". Let the checklist's tone and phrasing account for this tendency, without mentioning it explicitly.)`;
}
