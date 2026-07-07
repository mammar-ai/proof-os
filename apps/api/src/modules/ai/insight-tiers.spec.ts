import { eligibleTier, clearsCitationBar } from './insight-tiers';

describe('eligibleTier', () => {
  it('returns descriptive for a brand-new account (week 1-2)', () => {
    expect(eligibleTier(10)).toBe('descriptive');
    expect(eligibleTier(13)).toBe('descriptive');
  });

  it('returns correlational once >= 28 days of history exist (week 4+)', () => {
    expect(eligibleTier(28)).toBe('correlational');
  });

  it('returns contextual once >= 56 days of history exist (week 8+)', () => {
    expect(eligibleTier(56)).toBe('contextual');
  });

  it('returns longitudinal once >= 90 days of history exist (quarter+)', () => {
    expect(eligibleTier(91)).toBe('longitudinal');
  });
});

describe('clearsCitationBar', () => {
  it('requires at least 2 verified citations', () => {
    expect(clearsCitationBar(0)).toBe(false);
    expect(clearsCitationBar(1)).toBe(false);
    expect(clearsCitationBar(2)).toBe(true);
    expect(clearsCitationBar(3)).toBe(true);
  });
});
