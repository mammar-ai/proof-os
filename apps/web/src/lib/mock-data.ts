// Judgment Rating isn't wired to real persistence until Milestone 3
// (see docs/superpowers/plans/2026-07-05-proof-os-mlp.md). Everything else
// this file used to seed (tasks, streak) is real data as of Milestone 2 --
// see apps/web/src/app/page.tsx and today-view.tsx.
export const MOCK_RATING = {
  value: 1274,
  tier: "Sharp" as const,
  delta: 14,
  provisional: false,
  gradedCount: 33,
};
