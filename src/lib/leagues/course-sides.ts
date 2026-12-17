/**
 * League course-side helpers (static + alternating Front/Back).
 * Reuses tournament side math for holes/starting hole; never invents ratings.
 */
import { applyCourseSide as applyTournamentCourseSide } from "@/lib/tournaments/clubhouse-course";
import type { CourseSide } from "@/lib/leagues/types";
import type { CourseSide as TournamentCourseSide } from "@/lib/tournaments/types";

export type CourseSideMode = "static" | "alternate";

export type LeagueCourseSideChoice =
  | "front_nine"
  | "back_nine"
  | "full_course"
  | "alternating";

export const LEAGUE_COURSE_SIDE_CHOICES: LeagueCourseSideChoice[] = [
  "front_nine",
  "back_nine",
  "full_course",
  "alternating",
];

export const LEAGUE_COURSE_SIDE_CHOICE_LABELS: Record<
  LeagueCourseSideChoice,
  string
> = {
  front_nine: "Front 9",
  back_nine: "Back 9",
  full_course: "18 Holes",
  alternating: "Alternating Each Week",
};

export function applyCourseSide(side: CourseSide): {
  holes: 9 | 18;
  starting_hole: number;
} {
  return applyTournamentCourseSide(side as TournamentCourseSide);
}

/** Week 1-based alternating Front/Back pattern. */
export function alternateSideForWeek(
  weekNumber: number,
  startSide: "front_nine" | "back_nine"
): "front_nine" | "back_nine" {
  const odd = weekNumber % 2 === 1;
  if (startSide === "front_nine") {
    return odd ? "front_nine" : "back_nine";
  }
  return odd ? "back_nine" : "front_nine";
}

export function resolveEventCourseSide(options: {
  weekNumber: number;
  mode: CourseSideMode;
  leagueSide: CourseSide;
  alternateStartSide?: "front_nine" | "back_nine" | null;
  /** Explicit week override wins. */
  eventSide?: CourseSide | null;
}): CourseSide {
  if (options.eventSide) return options.eventSide;
  if (options.mode === "alternate") {
    return alternateSideForWeek(
      options.weekNumber,
      options.alternateStartSide ?? "front_nine"
    );
  }
  return options.leagueSide;
}

export function previewAlternatingSeason(options: {
  weekCount: number;
  startSide: "front_nine" | "back_nine";
}): Array<{ weekNumber: number; course_side: "front_nine" | "back_nine"; holes: 9 }> {
  const weeks: Array<{
    weekNumber: number;
    course_side: "front_nine" | "back_nine";
    holes: 9;
  }> = [];
  for (let w = 1; w <= options.weekCount; w += 1) {
    const side = alternateSideForWeek(w, options.startSide);
    weeks.push({ weekNumber: w, course_side: side, holes: 9 });
  }
  return weeks;
}

export function choiceFromLeagueFields(options: {
  mode: CourseSideMode;
  course_side: CourseSide;
}): LeagueCourseSideChoice {
  if (options.mode === "alternate") return "alternating";
  return options.course_side;
}

export function leagueFieldsFromChoice(
  choice: LeagueCourseSideChoice,
  alternateStart: "front_nine" | "back_nine" = "front_nine"
): {
  course_side_mode: CourseSideMode;
  course_side: CourseSide;
  alternate_start_side: "front_nine" | "back_nine" | null;
  holes: 9 | 18;
  starting_hole: number;
} {
  if (choice === "alternating") {
    const applied = applyCourseSide(alternateStart);
    return {
      course_side_mode: "alternate",
      course_side: alternateStart,
      alternate_start_side: alternateStart,
      holes: 9,
      starting_hole: applied.starting_hole,
    };
  }
  const applied = applyCourseSide(choice);
  return {
    course_side_mode: "static",
    course_side: choice,
    alternate_start_side: null,
    holes: applied.holes,
    starting_hole: applied.starting_hole,
  };
}

export function courseSideLabel(side: CourseSide): string {
  if (side === "front_nine") return "Front 9";
  if (side === "back_nine") return "Back 9";
  return "18 Holes";
}
