export type InsightTier = 'descriptive' | 'correlational' | 'contextual' | 'longitudinal';

const MIN_CITATIONS = 2;

/**
 * Data-volume ladder (architecture doc S6): descriptive from day 1,
 * correlational at week 4+, contextual at week 8+, longitudinal at a
 * quarter+. `accountAgeDays` is days since the user's account was created
 * (a simple, unambiguous proxy for "how much log history could exist" --
 * the mining service itself additionally checks the bucket floors below
 * before actually attempting a tier).
 */
export function eligibleTier(accountAgeDays: number): InsightTier {
  if (accountAgeDays >= 90) return 'longitudinal';
  if (accountAgeDays >= 56) return 'contextual';
  if (accountAgeDays >= 28) return 'correlational';
  return 'descriptive';
}

/** The >= 2 concrete citations gate (architecture doc S6): a candidate insight is only ever delivered if this many citations survive CitationVerificationService's real-row-and-quoted-content check. */
export function clearsCitationBar(verifiedCitationCount: number): boolean {
  return verifiedCitationCount >= MIN_CITATIONS;
}

export const BUCKET_FIRE_FLOOR = 5; // insights fire only on buckets with n >= 5
export const BUCKET_HEDGE_FLOOR = 10; // any insight on a bucket below n = 10 renders hedged language + its confidence interval
