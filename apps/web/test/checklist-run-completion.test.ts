import { describe, it, expect } from "vitest";
import { isRunComplete } from "../src/lib/checklist-run-completion";

describe("isRunComplete", () => {
  it("is false when there are no items at all", () => {
    expect(isRunComplete(0, 0)).toBe(false);
  });

  it("is false when some items are unchecked", () => {
    expect(isRunComplete(3, 2)).toBe(false);
  });

  it("is true only when every item is checked", () => {
    expect(isRunComplete(3, 3)).toBe(true);
  });
});
