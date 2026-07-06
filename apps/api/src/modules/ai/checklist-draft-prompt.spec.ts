import { buildDraftPrompt } from './checklist-draft-prompt';

describe('buildDraftPrompt', () => {
  it('returns the description unchanged when archetype is null', () => {
    expect(buildDraftPrompt('I keep shipping on Fridays.', null)).toBe('I keep shipping on Fridays.');
  });

  it('appends archetype context when archetype is set', () => {
    const result = buildDraftPrompt('I keep shipping on Fridays.', "I say yes to everything and lose the week.");
    expect(result).toContain('I keep shipping on Fridays.');
    expect(result).toContain("I say yes to everything and lose the week.");
    expect(result.length).toBeGreaterThan('I keep shipping on Fridays.'.length);
  });

  it('works for custom free-text archetypes too, not just the 6 predefined cards', () => {
    const result = buildDraftPrompt('desc', 'I overthink every small choice.');
    expect(result).toContain('I overthink every small choice.');
  });
});
