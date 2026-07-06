import { describe, it, expect } from "vitest";
import { calibrationUnlockCount, CALIBRATION_UNLOCK_THRESHOLD } from "../src/lib/calibration-unlock";

describe("calibrationUnlockCount", () => {
  it("counts standard and seed grades in full", () => {
    expect(calibrationUnlockCount({ standard: 4, seed: 2, sprint: 0 })).toBe(6);
  });

  it("counts sprint grades in full up to 2", () => {
    expect(calibrationUnlockCount({ standard: 0, seed: 0, sprint: 2 })).toBe(2);
  });

  it("caps sprint grades at 2 even when there are more", () => {
    expect(calibrationUnlockCount({ standard: 0, seed: 0, sprint: 5 })).toBe(2);
  });

  it("combines all three tiers with the sprint cap applied", () => {
    // 3 standard + 1 seed + (5 sprint, capped at 2) = 6, not 9
    expect(calibrationUnlockCount({ standard: 3, seed: 1, sprint: 5 })).toBe(6);
  });

  it("exposes the unlock threshold as 10", () => {
    expect(CALIBRATION_UNLOCK_THRESHOLD).toBe(10);
  });
});
