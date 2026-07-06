/**
 * Maps each of the 6 predefined "Pick Your Proof" archetype cards
 * (apps/web/src/components/onboarding/step-archetype.tsx's CARDS) to a
 * ranked ordering of the 4 seeded checklist template slugs, most-relevant
 * first. A free-text (custom, non-matching) archetype gets no reordering --
 * see rankTemplatesForArchetype below.
 *
 * JUDGMENT CALL: the six cards and four templates were never designed as a
 * 1:1 mapping (see CLAUDE.md's M5 deferral note), and users.archetype is
 * deliberately free text, not an enum (see the users.archetype column
 * comment in proof-os-schema.sql) -- so this maps by exact string match
 * against the six known predefined card strings below, not a stored
 * slug/id. "I build the perfect system, then don't run it." has no single
 * best-fit template -- its problem is follow-through on ANY checklist, not a
 * particular one -- so its entry is the templates' own default sort_order
 * (morning-launch, pre-ship, weekly-shutdown, pre-decision), unchanged: the
 * explicit "no strong signal" case, not a forced pick.
 */
export const ARCHETYPE_TEMPLATE_RANKING: Record<string, string[]> = {
  "I start strong and fade by week 3.": [
    "morning-launch",
    "weekly-shutdown",
    "pre-ship",
    "pre-decision",
  ],
  "I trust my gut, but I've never checked its batting average.": [
    "pre-decision",
    "morning-launch",
    "pre-ship",
    "weekly-shutdown",
  ],
  "I build the perfect system, then don't run it.": [
    "morning-launch",
    "pre-ship",
    "weekly-shutdown",
    "pre-decision",
  ],
  "I say yes to everything and lose the week.": [
    "morning-launch",
    "weekly-shutdown",
    "pre-decision",
    "pre-ship",
  ],
  "I'm confident in the room and wrong in the postmortem.": [
    "pre-decision",
    "morning-launch",
    "weekly-shutdown",
    "pre-ship",
  ],
  "I'm busy every day and can't prove any of it mattered.": [
    "weekly-shutdown",
    "morning-launch",
    "pre-decision",
    "pre-ship",
  ],
};

/**
 * Reorders `templates` (already in their default sort_order) to match the
 * user's archetype-specific ranking, when the archetype exactly matches one
 * of the 6 predefined cards. Custom free-text archetypes, or no archetype at
 * all, return `templates` unchanged (default sort_order) -- a graceful,
 * honest no-op rather than a guessed match on arbitrary text.
 */
export function rankTemplatesForArchetype<T extends { slug: string }>(
  templates: T[],
  archetype: string | null,
): T[] {
  if (!archetype) return templates;
  const ranking = ARCHETYPE_TEMPLATE_RANKING[archetype];
  if (!ranking) return templates;

  const bySlug = new Map(templates.map((t) => [t.slug, t]));
  const ranked: T[] = [];
  for (const slug of ranking) {
    const t = bySlug.get(slug);
    if (t) {
      ranked.push(t);
      bySlug.delete(slug);
    }
  }
  for (const t of templates) {
    if (bySlug.has(t.slug)) ranked.push(t);
  }
  return ranked;
}
