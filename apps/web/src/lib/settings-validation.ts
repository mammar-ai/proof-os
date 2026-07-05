export type ValidationResult = { ok: true } | { ok: false; error: string };

/** Mirrors the CHECK constraints on user_settings.rest_days in proof-os-schema.sql. */
export function validateRestDays(days: number[]): ValidationResult {
  if (days.length > 2) {
    return { ok: false, error: "At most 2 rest days are allowed." };
  }
  if (days.some((d) => d < 1 || d > 7)) {
    return {
      ok: false,
      error: "Rest days must be ISO weekday numbers (1=Mon..7=Sun).",
    };
  }
  if (new Set(days).size !== days.length) {
    return { ok: false, error: "Rest days cannot repeat." };
  }
  return { ok: true };
}
