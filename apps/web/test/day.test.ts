import { describe, it, expect } from "vitest";
import { dateKeyInTimezone, todayKeyInTimezone } from "../src/lib/day";

describe("dateKeyInTimezone", () => {
  it("resolves the calendar date in a negative-offset timezone, not UTC", () => {
    // 2026-01-01T02:00:00Z is still Dec 31 in US/Pacific (UTC-8)
    const date = new Date("2026-01-01T02:00:00Z");
    expect(dateKeyInTimezone(date, "America/Los_Angeles")).toBe("2025-12-31");
    expect(dateKeyInTimezone(date, "UTC")).toBe("2026-01-01");
  });

  it("resolves the calendar date in a positive-offset timezone", () => {
    // 2026-01-01T23:00:00Z is already Jan 2 in Asia/Kolkata (UTC+5:30)
    const date = new Date("2026-01-01T23:00:00Z");
    expect(dateKeyInTimezone(date, "Asia/Kolkata")).toBe("2026-01-02");
  });
});

describe("todayKeyInTimezone", () => {
  it("resolves 'now' the same way dateKeyInTimezone resolves an explicit instant", () => {
    const now = new Date("2026-06-15T12:00:00Z");
    expect(todayKeyInTimezone("Asia/Kolkata", now)).toBe(dateKeyInTimezone(now, "Asia/Kolkata"));
  });
});
