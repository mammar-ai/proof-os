import { describe, it, expect } from "vitest";
import {
  brier, expectedScore, updateRating, tierFor, stakePreview,
  RATING_START,
} from "../src/index.js";

describe("brier", () => {
  it("scores a confident hit near zero", () => {
    expect(brier(85, 1)).toBeCloseTo(0.0225, 6);
  });
  it("scores a confident miss high", () => {
    expect(brier(85, 0)).toBeCloseTo(0.7225, 6);
  });
  it("scores a partial outcome", () => {
    expect(brier(70, 0.5)).toBeCloseTo(0.04, 6);
  });
});

describe("expectedScore", () => {
  it("is 0 at the 1200 anchor", () => {
    expect(expectedScore(1200)).toBeCloseTo(0, 6);
  });
  it("clamps high ratings to 0.85", () => {
    expect(expectedScore(3000)).toBe(0.85);
  });
  it("clamps low ratings to -0.2", () => {
    expect(expectedScore(200)).toBe(-0.2);
  });
});

describe("updateRating", () => {
  it("rewards a calibrated confident hit (provisional K=40)", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 1, kind: "standard" });
    expect(r.delta).toBeCloseTo(38.2, 1); // 40 * (0.955 - 0)
    expect(r.k).toBe(40);
  });
  it("penalizes a confident miss less than the gain of a hit (proper scoring)", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 0, kind: "standard" });
    expect(r.delta).toBeCloseTo(-17.8, 1); // 40 * (-0.445 - 0)
  });
  it("drops to standard K=16 after 10 grades", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 10, confidence: 85, outcome: 1, kind: "standard" });
    expect(r.k).toBe(16);
    expect(r.delta).toBeCloseTo(15.28, 2);
  });
  it("caps any single loss at -30", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 99, outcome: 0, kind: "standard" });
    expect(r.delta).toBe(-30); // raw would be ~-38.4
  });
  it("floors at 1000 during the first 20 grades", () => {
    const r = updateRating({ rating: 1005, gradedCount: 5, confidence: 90, outcome: 0, kind: "standard" });
    expect(r.newRating).toBe(1000);
  });
  it("does not floor after 20 grades", () => {
    const r = updateRating({ rating: 1005, gradedCount: 25, confidence: 90, outcome: 0, kind: "standard" });
    expect(r.newRating).toBeLessThan(1000);
  });
  it("weights seed decisions at 25%", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 1, kind: "seed" });
    expect(r.delta).toBeCloseTo(38.2 * 0.25, 2);
  });
  it("weights sprint decisions at 50%", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 1, kind: "sprint" });
    expect(r.delta).toBeCloseTo(38.2 * 0.5, 2);
  });
  it("hedging at 50% earns almost nothing on a hit", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 50, outcome: 1, kind: "standard" });
    expect(r.delta).toBeCloseTo(20, 0); // s = 0.5; honesty at true belief beats this over time at higher ratings
  });
});

describe("tierFor", () => {
  it.each([
    [1100, "Calibrating"], [1200, "Sound"], [1400, "Sharp"],
    [1600, "Shrewd"], [1800, "Master Operator"], [2000, "Oracle"],
  ])("maps %i to %s", (rating, tier) => {
    expect(tierFor(rating)).toBe(tier);
  });
});

describe("stakePreview", () => {
  it("shows asymmetric stakes for high confidence", () => {
    const p = stakePreview({ rating: 1400, gradedCount: 30, confidence: 85, kind: "standard" });
    expect(p.ifHit).toBeGreaterThan(0);
    expect(p.ifMiss).toBeLessThan(0);
    expect(Math.abs(p.ifMiss)).toBeGreaterThan(Math.abs(p.ifHit)); // at above-par ratings, misses cost more
  });
});
