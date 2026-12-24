/**
 * League scorecard holes and ratings for the week being played.
 * Nine-hole weeks keep course hole numbers and remap stroke indexes to 1–9.
 * Ratings come from the locked week snapshot. Eighteen-hole ratings are never
 * used as a substitute for a nine-hole side.
 */
import type { CourseHoleRow } from "@/lib/settings/types";
import type { HoleScoreInput, HoleSetup } from "@/lib/scoring/types";
import type { CourseSide } from "@/lib/tournaments/types";
import { selectLayoutHoles } from "@/lib/tournaments/clubhouse-course";

export type LeagueWeekSideInput = {
  holes?: number | null;
  course_side?: CourseSide | string | null;
};

export function leagueWeekCourseSide(
  event: LeagueWeekSideInput,
  leagueSide?: CourseSide | string | null
): CourseSide {
  const holes = event.holes === 9 ? 9 : event.holes === 18 ? 18 : null;
  if (holes === 18) return "full_course";
  const side = event.course_side ?? leagueSide ?? null;
  if (side === "back_nine") return "back_nine";
  if (side === "full_course" && holes !== 9) return "full_course";
  return "front_nine";
}

/**
 * Scorecard hole setup for one league week.
 * Hole numbers stay on the course card (1–9 or 10–18).
 * Stroke indexes are remapped to 1..N for the played side.
 */
export function leagueScorecardHoleSetup(
  holes: CourseHoleRow[],
  side: CourseSide
): HoleSetup[] {
  const selected = selectLayoutHoles(holes, side);
  if (selected.length === 0) return [];

  const byDifficulty = [...selected].sort(
    (a, b) => a.stroke_index - b.stroke_index
  );
  const siMap = new Map<number, number>();
  byDifficulty.forEach((hole, index) => {
    siMap.set(hole.hole_number, index + 1);
  });

  return selected.map((hole) => ({
    hole_number: hole.hole_number,
    par: hole.par,
    stroke_index: siMap.get(hole.hole_number) ?? hole.stroke_index,
  }));
}

/** Keep only scores for holes on the played card. */
export function scoresForPlayedHoles(
  scores: HoleScoreInput[],
  setup: HoleSetup[]
): HoleScoreInput[] {
  const allowed = new Set(setup.map((hole) => hole.hole_number));
  return scores.filter((score) => allowed.has(score.hole_number));
}

export function lockedWeekRatings(snapshot: {
  course_rating?: number | null;
  slope_rating?: number | null;
} | null): { courseRating: number | null; slopeRating: number | null } {
  const courseRating =
    snapshot?.course_rating == null ? null : Number(snapshot.course_rating);
  const slopeRating =
    snapshot?.slope_rating == null ? null : Number(snapshot.slope_rating);
  return {
    courseRating:
      courseRating != null && Number.isFinite(courseRating) ? courseRating : null,
    slopeRating:
      slopeRating != null && Number.isFinite(slopeRating) ? slopeRating : null,
  };
}

export function weekRatingsAreLocked(
  courseRating: number | null,
  slopeRating: number | null
): boolean {
  return courseRating != null && slopeRating != null;
}
