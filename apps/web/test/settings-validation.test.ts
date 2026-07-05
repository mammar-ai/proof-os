import { describe, it, expect } from "vitest";
import { validateRestDays } from "../src/lib/settings-validation";

describe("validateRestDays", () => {
  it("accepts zero, one, or two ISO weekdays", () => {
    expect(validateRestDays([])).toEqual({ ok: true });
    expect(validateRestDays([6])).toEqual({ ok: true });
    expect(validateRestDays([6, 7])).toEqual({ ok: true });
  });

  it("rejects more than two rest days", () => {
    expect(validateRestDays([1, 2, 3])).toEqual({
      ok: false,
      error: "At most 2 rest days are allowed.",
    });
  });

  it("rejects weekday numbers outside 1-7", () => {
    expect(validateRestDays([0])).toEqual({
      ok: false,
      error: "Rest days must be ISO weekday numbers (1=Mon..7=Sun).",
    });
    expect(validateRestDays([8])).toEqual({
      ok: false,
      error: "Rest days must be ISO weekday numbers (1=Mon..7=Sun).",
    });
  });

  it("rejects duplicate weekday numbers", () => {
    expect(validateRestDays([6, 6])).toEqual({
      ok: false,
      error: "Rest days cannot repeat.",
    });
  });
});
