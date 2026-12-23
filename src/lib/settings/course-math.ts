import type { CourseHoleRow, CourseTeeInput } from "@/lib/settings/types";

export function computeCourseTotals(
  holes: CourseHoleRow[],
  tees: CourseTeeInput[]
) {
  const sorted = [...holes].sort((a, b) => a.hole_number - b.hole_number);
  const front = sorted.filter((h) => h.hole_number <= 9);
  const back = sorted.filter((h) => h.hole_number > 9);

  const frontPar = front.reduce((sum, h) => sum + Number(h.par || 0), 0);
  const backPar = back.reduce((sum, h) => sum + Number(h.par || 0), 0);

  const teeYardages: Record<
    string,
    { front: number; back: number; total: number }
  > = {};

  for (const tee of tees) {
    const key = tee.id ?? tee.name;
    let frontYds = 0;
    let backYds = 0;
    for (const hole of sorted) {
      const y = hole.yardages[key];
      if (y == null || !Number.isFinite(y)) continue;
      if (hole.hole_number <= 9) frontYds += y;
      else backYds += y;
    }
    teeYardages[key] = {
      front: frontYds,
      back: backYds,
      total: frontYds + backYds,
    };
  }

  return {
    frontPar,
    backPar,
    totalPar: frontPar + backPar,
    teeYardages,
  };
}

export function validateCourseCard(options: {
  holesCount: 9 | 18;
  holes: CourseHoleRow[];
  tees: CourseTeeInput[];
  requireYardages?: boolean;
}): string | null {
  const { holesCount, holes, tees } = options;
  if (holes.length !== holesCount) {
    return `Exactly ${holesCount} holes are required.`;
  }
  if (tees.length === 0) {
    return "Add at least one tee box.";
  }

  const numbers = holes.map((h) => h.hole_number).sort((a, b) => a - b);
  for (let i = 0; i < holesCount; i += 1) {
    if (numbers[i] !== i + 1) {
      return "Hole numbers must be sequential starting at 1.";
    }
  }

  const indexes = holes.map((h) => h.stroke_index).sort((a, b) => a - b);
  for (let i = 0; i < holesCount; i += 1) {
    if (indexes[i] !== i + 1) {
      return `Stroke indexes must be unique from 1 to ${holesCount}.`;
    }
  }

  for (const hole of holes) {
    if (hole.par < 3 || hole.par > 6) {
      return `Hole ${hole.hole_number} par must be between 3 and 6.`;
    }
  }

  for (const tee of tees) {
    if (!tee.name.trim()) return "Each tee box needs a name.";
    if (
      tee.slope_rating != null &&
      (tee.slope_rating < 55 || tee.slope_rating > 155)
    ) {
      return `Slope rating for ${tee.name} must be between 55 and 155.`;
    }
    if (
      tee.front_slope_rating != null &&
      (tee.front_slope_rating < 55 || tee.front_slope_rating > 155)
    ) {
      return `Front slope for ${tee.name} must be between 55 and 155.`;
    }
    if (
      tee.back_slope_rating != null &&
      (tee.back_slope_rating < 55 || tee.back_slope_rating > 155)
    ) {
      return `Back slope for ${tee.name} must be between 55 and 155.`;
    }
    if ((tee.course_rating == null) !== (tee.slope_rating == null)) {
      return `Provide Course Rating and Slope together for ${tee.name}, or leave ratings blank. FairCard never invents zeros.`;
    }
    if ((tee.front_course_rating == null) !== (tee.front_slope_rating == null)) {
      return `Front Course Rating and Front Slope for ${tee.name} must be entered together.`;
    }
    if ((tee.back_course_rating == null) !== (tee.back_slope_rating == null)) {
      return `Back Course Rating and Back Slope for ${tee.name} must be entered together.`;
    }
  }

  const requireYardages =
    options.requireYardages ??
    holes.some((hole) =>
      tees.some((tee) => hole.yardages[tee.id ?? tee.name] != null)
    );

  for (const tee of tees) {
    const key = tee.id ?? tee.name;
    for (const hole of holes) {
      const y = hole.yardages[key];
      if (y == null) {
        if (requireYardages) {
          return `Yardage missing for hole ${hole.hole_number} on ${tee.name}.`;
        }
        continue;
      }
      if (y < 1 || y > 999) {
        return `Yardage on hole ${hole.hole_number} (${tee.name}) looks invalid.`;
      }
    }
  }

  return null;
}

export function defaultHoles(holesCount: 9 | 18): CourseHoleRow[] {
  return Array.from({ length: holesCount }, (_, i) => ({
    hole_number: i + 1,
    name: "",
    par: i % 9 === 2 ? 3 : i % 9 === 5 ? 5 : 4,
    stroke_index: i + 1,
    yardages: {},
  }));
}
