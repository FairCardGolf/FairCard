import { SCRAMBLE_HANDICAP_PERCENTS } from "@/lib/scoring/format-defaults";
import type { TournamentFormat } from "@/lib/tournaments/types";

export type CourseTeeRatings = {
  course_rating: number;
  slope_rating: number;
  par: number;
};

export type HandicapComputeError = {
  ok: false;
  code: "missing_course_ratings" | "missing_handicap" | "invalid_input";
  message: string;
};

export type CourseHandicapResult =
  | { ok: true; courseHandicap: number }
  | HandicapComputeError;

export type PlayingHandicapResult =
  | { ok: true; playingHandicap: number }
  | HandicapComputeError;

export type MatchPlayHandicapRounding = "standard" | "floor" | "ceil";

/** Standard mathematical rounding (0.5 away from zero toward +∞ for positive). */
export function roundHandicapValue(value: number): number {
  return Math.round(value);
}

/**
 * Convert a decimal playing handicap into the whole-number match-play handicap
 * using the league's configured rounding method. Default remains standard.
 */
export function roundMatchPlayHandicap(
  value: number,
  method: MatchPlayHandicapRounding = "standard"
): number {
  if (!Number.isFinite(value)) return 0;
  switch (method) {
    case "floor":
      return Math.floor(value);
    case "ceil":
      return Math.ceil(value);
    case "standard":
    default:
      return Math.round(value);
  }
}

/**
 * Unrounded course handicap for payout net scores.
 * Match play continues to use roundHandicapValue / computeCourseHandicap.
 */
export function computeUnroundedCourseHandicap(
  faircardHandicap: number,
  tee: CourseTeeRatings
): number {
  return (
    faircardHandicap * (tee.slope_rating / 113) +
    (tee.course_rating - tee.par)
  );
}

/**
 * Unrounded playing handicap (course handicap × allowance%), kept to
 * controlled decimal precision for payout rankings — never used for
 * match-play stroke allocation.
 */
export function computeUnroundedPlayingHandicap(
  unroundedCourseHandicap: number,
  allowancePct: number,
  decimalPlaces = 2
): number {
  const raw = unroundedCourseHandicap * (allowancePct / 100);
  const factor = 10 ** decimalPlaces;
  return Math.round(raw * factor) / factor;
}

/**
 * Course Handicap from FairCard Handicap (Index estimate):
 *   CH = Round( Index × (Slope / 113) + (Course Rating − Par) )
 * Plus handicaps are stored as negative index values.
 *
 * Blocks computation when ratings are missing — never substitutes zero.
 */
export function computeCourseHandicap(
  faircardHandicap: number | null | undefined,
  tee: CourseTeeRatings | null | undefined
): CourseHandicapResult {
  if (faircardHandicap === null || faircardHandicap === undefined) {
    return {
      ok: false,
      code: "missing_handicap",
      message:
        "A FairCard Handicap snapshot is required before course handicap can be calculated.",
    };
  }
  if (
    !tee ||
    tee.course_rating == null ||
    tee.slope_rating == null ||
    tee.par == null
  ) {
    return {
      ok: false,
      code: "missing_course_ratings",
      message:
        "Course rating, slope rating, and par are required for net scoring. Gross scoring remains available.",
    };
  }
  if (tee.slope_rating < 55 || tee.slope_rating > 155) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Slope rating must be between 55 and 155.",
    };
  }
  const raw =
    faircardHandicap * (tee.slope_rating / 113) +
    (tee.course_rating - tee.par);
  return { ok: true, courseHandicap: roundHandicapValue(raw) };
}

/**
 * Playing Handicap = Round( Course Handicap × Allowance% )
 * Allowance is 0–100 from competition settings / Appendix C defaults.
 */
export function computePlayingHandicap(
  courseHandicap: number,
  allowancePct: number
): PlayingHandicapResult {
  if (!Number.isFinite(courseHandicap)) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Course handicap is invalid.",
    };
  }
  if (!Number.isFinite(allowancePct) || allowancePct < 0 || allowancePct > 100) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Handicap allowance must be between 0 and 100%.",
    };
  }
  return {
    ok: true,
    playingHandicap: roundHandicapValue(courseHandicap * (allowancePct / 100)),
  };
}

/**
 * Strokes received on a hole for a given playing handicap and stroke index.
 * Stroke index 1 is the hardest hole. Supports handicaps above 18 / 36 / etc.
 * Plus handicaps (negative PH) give strokes on easiest holes (highest SI).
 */
export function strokesReceivedOnHole(
  playingHandicap: number,
  strokeIndex: number,
  holesInRound = 18
): number {
  if (!Number.isInteger(strokeIndex) || strokeIndex < 1) return 0;
  if (playingHandicap === 0) return 0;

  if (playingHandicap > 0) {
    const full = Math.floor(playingHandicap / holesInRound);
    const rem = playingHandicap % holesInRound;
    return full + (strokeIndex <= rem ? 1 : 0);
  }

  // Plus handicap: give strokes back on easiest holes (highest stroke indexes)
  const abs = Math.abs(playingHandicap);
  const full = Math.floor(abs / holesInRound);
  const rem = abs % holesInRound;
  const easiestRank = holesInRound - strokeIndex + 1;
  return -(full + (easiestRank <= rem ? 1 : 0));
}

export function netStrokesForHole(
  gross: number,
  playingHandicap: number,
  strokeIndex: number,
  holesInRound = 18
): number {
  return (
    gross - strokesReceivedOnHole(playingHandicap, strokeIndex, holesInRound)
  );
}

/**
 * Scramble team course handicap from member course handicaps (low to high),
 * using Appendix C percentage splits.
 */
export function computeScrambleTeamCourseHandicap(
  format: Extract<
    TournamentFormat,
    "scramble_2" | "scramble_3" | "scramble_4"
  >,
  memberCourseHandicaps: number[]
): CourseHandicapResult {
  const percents = SCRAMBLE_HANDICAP_PERCENTS[format];
  if (memberCourseHandicaps.length !== percents.length) {
    return {
      ok: false,
      code: "invalid_input",
      message: `This scramble requires exactly ${percents.length} player course handicaps.`,
    };
  }
  const sorted = [...memberCourseHandicaps].sort((a, b) => a - b);
  const raw = sorted.reduce(
    (sum, ch, i) => sum + ch * (percents[i] / 100),
    0
  );
  return { ok: true, courseHandicap: roundHandicapValue(raw) };
}

/** Alternate shot / foursomes: 50% of combined course handicaps (default). */
export function computeAlternateShotTeamCourseHandicap(
  memberCourseHandicaps: number[],
  combinedAllowancePct = 50
): CourseHandicapResult {
  if (memberCourseHandicaps.length !== 2) {
    return {
      ok: false,
      code: "invalid_input",
      message: "Alternate shot requires exactly two player course handicaps.",
    };
  }
  const combined = memberCourseHandicaps[0] + memberCourseHandicaps[1];
  return {
    ok: true,
    courseHandicap: roundHandicapValue(combined * (combinedAllowancePct / 100)),
  };
}

/**
 * Match play stroke difference: higher handicap player receives
 * the difference in playing handicaps (after allowance already applied).
 */
export function matchPlayStrokeDifference(
  playerAPlayingHandicap: number,
  playerBPlayingHandicap: number
): { receiver: "a" | "b" | null; strokes: number } {
  const diff = playerAPlayingHandicap - playerBPlayingHandicap;
  if (diff === 0) return { receiver: null, strokes: 0 };
  if (diff > 0) return { receiver: "a", strokes: diff };
  return { receiver: "b", strokes: Math.abs(diff) };
}
