import { describe, it, expect } from "vitest";
import { computeStreak } from "../src/index.js";

const d = (date: string, qualified: boolean) => ({ date, qualified });

describe("computeStreak", () => {
  it("counts consecutive qualifying days", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", true), d("2026-07-03", true)],
      { restDays: [] }, 0,
    );
    expect(r.current).toBe(3);
    expect(r.longest).toBe(3);
    expect(r.brokenOn).toBeNull();
  });

  it("preserves (without incrementing) across declared rest days", () => {
    // 2026-07-04 is a Saturday (ISO weekday 6)
    const r = computeStreak(
      [d("2026-07-03", true), d("2026-07-04", false), d("2026-07-05", true)],
      { restDays: [6] }, 0,
    );
    expect(r.current).toBe(2);
    expect(r.brokenOn).toBeNull();
  });

  it("consumes a freeze on a missed day", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", false), d("2026-07-03", true)],
      { restDays: [] }, 1,
    );
    expect(r.current).toBe(2);
    expect(r.freezesConsumed).toEqual(["2026-07-02"]);
    expect(r.brokenOn).toBeNull();
  });

  it("breaks when no freeze is available", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", false), d("2026-07-03", true)],
      { restDays: [] }, 0,
    );
    expect(r.current).toBe(1);
    expect(r.longest).toBe(1);
    expect(r.brokenOn).toBe("2026-07-02");
  });

  it("tracks longest across a break", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", true), d("2026-07-03", true),
       d("2026-07-04", false), d("2026-07-05", true)],
      { restDays: [] }, 0,
    );
    expect(r.longest).toBe(3);
    expect(r.current).toBe(1);
  });
});
