/**
 * Resolve clubhouse course layout data into tournament round ratings and holes.
 * Never invents Course/Slope ratings or substitutes zeros / unrelated tee values.
 */
import type {
  CourseHoleRow,
  CourseLayoutBundle,
  CourseTeeInput,
} from "@/lib/settings/types";
import type { HoleSetup } from "@/lib/scoring/types";
import type { CourseSide } from "@/lib/tournaments/types";

export type ResolvedTeeRatings = {
  course_rating: number | null;
  slope_rating: number | null;
  tee_par: number | null;
  missing: string[];
  source: "clubhouse" | "none";
};

export function findClubhouseTee(
  tees: CourseTeeInput[],
  teeName: string | null | undefined
): CourseTeeInput | null {
  if (!teeName) return null;
  const needle = teeName.trim().toLowerCase();
  return (
    tees.find((t) => t.name.trim().toLowerCase() === needle) ??
    tees.find((t) => t.name.trim().toLowerCase().includes(needle)) ??
    null
  );
}

export function inferRoundCourseSide(options: {
  holes: 9 | 18 | null | undefined;
  starting_hole: number | null | undefined;
  tournamentSide?: CourseSide | null;
}): CourseSide {
  const holes =
    options.holes ??
    (options.tournamentSide === "front_nine" ||
    options.tournamentSide === "back_nine"
      ? 9
      : 18);
  if (holes === 18) return "full_course";
  const start = options.starting_hole ?? 1;
  if (start >= 10) return "back_nine";
  if (options.tournamentSide === "back_nine") return "back_nine";
  return "front_nine";
}

export function applyCourseSide(side: CourseSide): {
  holes: 9 | 18;
  starting_hole: number;
} {
  if (side === "full_course") return { holes: 18, starting_hole: 1 };
  if (side === "back_nine") return { holes: 9, starting_hole: 10 };
  return { holes: 9, starting_hole: 1 };
}

export function selectLayoutHoles(
  holes: CourseHoleRow[],
  side: CourseSide
): CourseHoleRow[] {
  const sorted = [...holes].sort((a, b) => a.hole_number - b.hole_number);
  if (side === "front_nine") {
    return sorted.filter((h) => h.hole_number <= 9);
  }
  if (side === "back_nine") {
    return sorted.filter((h) => h.hole_number > 9);
  }
  return sorted;
}

/** Snapshot for tournament_holes — hole numbers always 1..N for scoring validation. */
export function holeSetupFromLayout(
  holes: CourseHoleRow[],
  side: CourseSide
): HoleSetup[] {
  const selected = selectLayoutHoles(holes, side);
  if (selected.length === 0) return [];

  // Remap stroke indexes to 1..N while preserving relative difficulty order.
  const byDifficulty = [...selected].sort(
    (a, b) => a.stroke_index - b.stroke_index
  );
  const siMap = new Map<number, number>();
  byDifficulty.forEach((h, i) => {
    siMap.set(h.hole_number, i + 1);
  });

  return selected.map((h, idx) => ({
    hole_number: idx + 1,
    par: h.par,
    stroke_index: siMap.get(h.hole_number) ?? idx + 1,
  }));
}

export function parForSide(holes: CourseHoleRow[], side: CourseSide): number {
  return selectLayoutHoles(holes, side).reduce(
    (sum, h) => sum + Number(h.par || 0),
    0
  );
}

/**
 * Pick CR/Slope for the played side. Never uses 18-hole ratings for a 9-hole
 * round, and never invents zeros.
 */
export function resolveTeeRatingsForSide(
  tee: CourseTeeInput | null,
  side: CourseSide,
  teePar: number | null
): ResolvedTeeRatings {
  if (!tee) {
    return {
      course_rating: null,
      slope_rating: null,
      tee_par: teePar,
      missing: [
        "Tee box not found in Settings → Course",
        side === "full_course"
          ? "Course Rating and Slope Rating"
          : side === "front_nine"
            ? "Front Course Rating and Front Slope Rating"
            : "Back Course Rating and Back Slope Rating",
        teePar == null || teePar <= 0 ? "Applicable par" : "",
      ].filter(Boolean),
      source: "none",
    };
  }

  let course_rating: number | null = null;
  let slope_rating: number | null = null;
  const missing: string[] = [];

  if (side === "front_nine") {
    course_rating = tee.front_course_rating;
    slope_rating = tee.front_slope_rating;
    if (course_rating == null || slope_rating == null) {
      missing.push(
        `Front Course Rating and Front Slope for ${tee.name} (Settings → Course)`
      );
    }
  } else if (side === "back_nine") {
    course_rating = tee.back_course_rating;
    slope_rating = tee.back_slope_rating;
    if (course_rating == null || slope_rating == null) {
      missing.push(
        `Back Course Rating and Back Slope for ${tee.name} (Settings → Course)`
      );
    }
  } else {
    course_rating = tee.course_rating;
    slope_rating = tee.slope_rating;
    if (course_rating == null || slope_rating == null) {
      missing.push(
        `Course Rating and Slope for ${tee.name} (Settings → Course)`
      );
    }
  }

  if (teePar == null || teePar <= 0) {
    missing.push("Hole pars for the selected layout (Settings → Course)");
  }

  const ready =
    course_rating != null && slope_rating != null && teePar != null && teePar > 0;

  return {
    course_rating: ready ? course_rating : course_rating,
    slope_rating: ready ? slope_rating : slope_rating,
    tee_par: teePar != null && teePar > 0 ? teePar : null,
    missing,
    source: "clubhouse",
  };
}

export function resolveRatingsFromLayout(
  layout: CourseLayoutBundle | null,
  teeName: string | null | undefined,
  side: CourseSide
): ResolvedTeeRatings {
  if (!layout || layout.holes.length === 0) {
    return {
      course_rating: null,
      slope_rating: null,
      tee_par: null,
      missing: [
        "Clubhouse course layout is not configured (Settings → Course)",
      ],
      source: "none",
    };
  }
  const tee = findClubhouseTee(layout.tees, teeName);
  const teePar = parForSide(layout.holes, side);
  return resolveTeeRatingsForSide(tee, side, teePar > 0 ? teePar : null);
}

export function displayHoleRowsFromLayout(
  layout: CourseLayoutBundle | null,
  side: CourseSide
): Array<{ hole_number: number; name: string; par: number; stroke_index: number }> {
  if (!layout) return [];
  const selected = selectLayoutHoles(layout.holes, side);
  const setup = holeSetupFromLayout(layout.holes, side);
  return setup.map((h, i) => ({
    hole_number: h.hole_number,
    name: selected[i]?.name ?? "",
    par: h.par,
    stroke_index: h.stroke_index,
  }));
}
