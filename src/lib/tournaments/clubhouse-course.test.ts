import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyCourseSide,
  holeSetupFromLayout,
  inferRoundCourseSide,
  resolveTeeRatingsForSide,
  resolveRatingsFromLayout,
} from "@/lib/tournaments/clubhouse-course";
import type { CourseHoleRow, CourseLayoutBundle, CourseTeeInput } from "@/lib/settings/types";

function tee(over: Partial<CourseTeeInput> = {}): CourseTeeInput {
  return {
    id: "tee-1",
    name: "White",
    color: "#fff",
    sort_order: 1,
    gender_category: "all",
    course_rating: 71.2,
    slope_rating: 128,
    front_course_rating: 35.1,
    front_slope_rating: 125,
    back_course_rating: 36.1,
    back_slope_rating: 131,
    ...over,
  };
}

function holes18(): CourseHoleRow[] {
  return Array.from({ length: 18 }, (_, i) => ({
    hole_number: i + 1,
    name: `Hole ${i + 1}`,
    par: i % 3 === 0 ? 5 : i % 2 === 0 ? 3 : 4,
    stroke_index: i + 1,
    yardages: {},
  }));
}

describe("clubhouse course rating resolution", () => {
  it("maps course side to holes and starting hole", () => {
    assert.deepEqual(applyCourseSide("full_course"), {
      holes: 18,
      starting_hole: 1,
    });
    assert.deepEqual(applyCourseSide("front_nine"), {
      holes: 9,
      starting_hole: 1,
    });
    assert.deepEqual(applyCourseSide("back_nine"), {
      holes: 9,
      starting_hole: 10,
    });
  });

  it("infers back nine from starting hole 10", () => {
    assert.equal(
      inferRoundCourseSide({ holes: 9, starting_hole: 10 }),
      "back_nine"
    );
    assert.equal(
      inferRoundCourseSide({ holes: 18, starting_hole: 1 }),
      "full_course"
    );
  });

  it("uses front ratings for front-nine rounds and never 18-hole CR", () => {
    const resolved = resolveTeeRatingsForSide(tee(), "front_nine", 36);
    assert.equal(resolved.course_rating, 35.1);
    assert.equal(resolved.slope_rating, 125);
    assert.equal(resolved.tee_par, 36);
    assert.equal(resolved.missing.length, 0);
  });

  it("does not fall back to 18-hole ratings for nine-hole rounds", () => {
    const incomplete = tee({
      front_course_rating: null,
      front_slope_rating: null,
    });
    const resolved = resolveTeeRatingsForSide(incomplete, "front_nine", 36);
    assert.equal(resolved.course_rating, null);
    assert.equal(resolved.slope_rating, null);
    assert.ok(resolved.missing.some((m) => /Front Course Rating/i.test(m)));
  });

  it("reports missing clubhouse layout clearly", () => {
    const resolved = resolveRatingsFromLayout(null, "White", "full_course");
    assert.equal(resolved.source, "none");
    assert.ok(resolved.missing[0]?.includes("Settings → Course"));
  });

  it("builds hole setup from layout without inventing pars", () => {
    const layout: CourseLayoutBundle = {
      layout: {
        id: "l1",
        name: "Main",
        holes: 18,
        is_primary: true,
        notes: "",
      },
      tees: [tee()],
      holes: holes18(),
      totals: {
        frontPar: 36,
        backPar: 36,
        totalPar: 72,
        teeYardages: {},
      },
    };
    const setup = holeSetupFromLayout(layout.holes, "full_course");
    assert.equal(setup.length, 18);
    assert.equal(
      setup.reduce((s, h) => s + h.par, 0),
      layout.holes.reduce((s, h) => s + h.par, 0)
    );
    const front = holeSetupFromLayout(layout.holes, "front_nine");
    assert.equal(front.length, 9);
    assert.deepEqual(
      front.map((h) => h.hole_number),
      [1, 2, 3, 4, 5, 6, 7, 8, 9]
    );
  });
});
