/**
 * FairCard internal handicap estimate helpers.
 * These are NOT USGA / GHIN Handicap Index calculations.
 * Differentials require verified course rating and slope — never invent zeros.
 */

export type DifferentialInput = {
  adjustedGross: number;
  courseRating: number;
  slopeRating: number;
  holes: 9 | 18;
};

export type DifferentialResult =
  | { ok: true; differential: number }
  | { ok: false; code: "missing_ratings" | "invalid_input"; message: string };

/** Score differential used only for FairCard Handicap estimates. */
export function computeFairCardDifferential(
  input: DifferentialInput
): DifferentialResult {
  if (
    input.courseRating == null ||
    input.slopeRating == null ||
    !Number.isFinite(input.courseRating) ||
    !Number.isFinite(input.slopeRating)
  ) {
    return {
      ok: false,
      code: "missing_ratings",
      message:
        "Course rating and slope are required before FairCard Handicap differentials can be calculated.",
    };
  }
  if (input.slopeRating < 55 || input.slopeRating > 155) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Slope rating must be between 55 and 155.",
    };
  }
  if (!Number.isFinite(input.adjustedGross) || input.adjustedGross <= 0) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Adjusted gross score is invalid.",
    };
  }

  // 9-hole differentials are scaled to an 18-hole equivalent estimate.
  const gross =
    input.holes === 9 ? input.adjustedGross * 2 : input.adjustedGross;
  const rating =
    input.holes === 9 ? input.courseRating * 2 : input.courseRating;

  const raw = ((gross - rating) * 113) / input.slopeRating;
  const differential = Math.round(raw * 10) / 10;
  return { ok: true, differential };
}

/**
 * FairCard Handicap estimate from recent differentials.
 * Uses a simple average of up to `windowSize` most recent differentials.
 * Documented as an internal estimate — not an official Handicap Index.
 */
export function computeFairCardHandicapFromDifferentials(
  differentials: number[],
  windowSize = 8
): number | null {
  const recent = differentials
    .filter((d) => Number.isFinite(d))
    .slice(0, windowSize);
  if (recent.length === 0) return null;
  const avg = recent.reduce((sum, d) => sum + d, 0) / recent.length;
  return Math.round(avg * 10) / 10;
}

export function clampFairCardHandicap(value: number): number {
  return Math.min(54, Math.max(-10, Math.round(value * 10) / 10));
}
