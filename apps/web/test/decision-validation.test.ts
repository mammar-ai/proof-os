import { describe, it, expect } from "vitest";
import {
  validateDecisionCapture,
  assertNoSealedFieldEdit,
  resolveStakesTier,
  DECISION_DOMAINS,
} from "../src/lib/decision-validation";

describe("validateDecisionCapture", () => {
  const valid = {
    decisionSummary: "Ship the pricing change",
    expectedOutcome: "Conversion rate holds or improves",
    confidencePct: 70,
    reviewDueDate: "2026-08-01",
    domain: "work",
  };

  it("accepts a fully filled capture", () => {
    expect(validateDecisionCapture(valid, "2026-07-06")).toEqual({ ok: true });
  });

  it("rejects a missing decision summary", () => {
    expect(validateDecisionCapture({ ...valid, decisionSummary: "  " }, "2026-07-06")).toEqual({
      ok: false,
      error: "Decision summary is required.",
    });
  });

  it("rejects a missing expected outcome", () => {
    expect(validateDecisionCapture({ ...valid, expectedOutcome: "" }, "2026-07-06")).toEqual({
      ok: false,
      error: "Expected outcome is required.",
    });
  });

  it("rejects confidence out of 0-100 range", () => {
    expect(validateDecisionCapture({ ...valid, confidencePct: 101 }, "2026-07-06")).toEqual({
      ok: false,
      error: "Confidence must be between 0 and 100.",
    });
    expect(validateDecisionCapture({ ...valid, confidencePct: -1 }, "2026-07-06")).toEqual({
      ok: false,
      error: "Confidence must be between 0 and 100.",
    });
  });

  it("rejects a review date that isn't after the decision date", () => {
    expect(validateDecisionCapture({ ...valid, reviewDueDate: "2020-01-01" }, "2026-07-06")).toEqual({
      ok: false,
      error: "Review date must be in the future.",
    });
  });
});

describe("assertNoSealedFieldEdit", () => {
  it("allows edits to non-sealed fields once sealed", () => {
    expect(() =>
      assertNoSealedFieldEdit({ context: "new context", tripwire: "new tripwire" }),
    ).not.toThrow();
  });

  it("rejects an attempt to edit confidence_pct", () => {
    expect(() => assertNoSealedFieldEdit({ confidencePct: 90 })).toThrow(
      "confidencePct is immutable once sealed",
    );
  });

  it("rejects an attempt to edit expectedOutcome", () => {
    expect(() => assertNoSealedFieldEdit({ expectedOutcome: "different" })).toThrow(
      "expectedOutcome is immutable once sealed",
    );
  });

  it("rejects an attempt to edit chosenOption", () => {
    expect(() => assertNoSealedFieldEdit({ chosenOption: "different" })).toThrow(
      "chosenOption is immutable once sealed",
    );
  });
});

describe("validateDecisionCapture -- domain", () => {
  const base = {
    decisionSummary: "Whether to raise prices",
    expectedOutcome: "Revenue increases without losing customers",
    confidencePct: 70,
    reviewDueDate: "2099-01-01",
  };

  it("rejects a missing domain", () => {
    const result = validateDecisionCapture({ ...base, domain: undefined as unknown as string });
    expect(result).toEqual({ ok: false, error: "Pick a domain for this decision." });
  });

  it("rejects a domain outside the fixed set", () => {
    const result = validateDecisionCapture({ ...base, domain: "hobby" });
    expect(result).toEqual({ ok: false, error: "Pick a domain for this decision." });
  });

  it("accepts every domain in the fixed set", () => {
    for (const domain of DECISION_DOMAINS) {
      expect(validateDecisionCapture({ ...base, domain })).toEqual({ ok: true });
    }
  });
});

describe("resolveStakesTier", () => {
  it("is 'sprint' when the review gap is under 7 days", () => {
    expect(resolveStakesTier("2026-07-06", "2026-07-10")).toBe("sprint");
  });

  it("is 'standard' when the review gap is 7 days or more", () => {
    expect(resolveStakesTier("2026-07-06", "2026-07-13")).toBe("standard");
    expect(resolveStakesTier("2026-07-06", "2026-08-01")).toBe("standard");
  });
});
