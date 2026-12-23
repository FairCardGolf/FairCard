import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultHoles, validateCourseCard } from "@/lib/settings/course-math";
import type { CourseTeeInput } from "@/lib/settings/types";

const tee: CourseTeeInput = {
  id: "tee-1",
  name: "[TEST-SEED] White",
  color: "#64748b",
  sort_order: 1,
  gender_category: "all",
  course_rating: 71.2,
  slope_rating: 128,
  front_course_rating: null,
  front_slope_rating: null,
  back_course_rating: null,
  back_slope_rating: null,
};

function holesWithoutYardages() {
  return defaultHoles(18).map((hole) => ({
    ...hole,
    yardages: { "tee-1": null },
  }));
}

describe("course card rating validation", () => {
  it("requires a front slope when a front course rating is entered", () => {
    const error = validateCourseCard({
      holesCount: 18,
      holes: holesWithoutYardages(),
      tees: [{ ...tee, front_course_rating: 35.4 }],
    });
    assert.equal(
      error,
      "Front Course Rating and Front Slope for [TEST-SEED] White must be entered together."
    );
  });

  it("requires a back slope when a back course rating is entered", () => {
    const error = validateCourseCard({
      holesCount: 18,
      holes: holesWithoutYardages(),
      tees: [{ ...tee, back_course_rating: 35.8 }],
    });
    assert.equal(
      error,
      "Back Course Rating and Back Slope for [TEST-SEED] White must be entered together."
    );
  });

  it("accepts complete front and back rating pairs when yardages are not stored", () => {
    const error = validateCourseCard({
      holesCount: 18,
      holes: holesWithoutYardages(),
      tees: [
        {
          ...tee,
          front_course_rating: 35.4,
          front_slope_rating: 122,
          back_course_rating: 35.8,
          back_slope_rating: 126,
        },
      ],
    });
    assert.equal(error, null);
  });

  it("rejects a front slope outside the allowed range", () => {
    const error = validateCourseCard({
      holesCount: 18,
      holes: holesWithoutYardages(),
      tees: [
        {
          ...tee,
          front_course_rating: 35.4,
          front_slope_rating: 40,
        },
      ],
    });
    assert.equal(
      error,
      "Front slope for [TEST-SEED] White must be between 55 and 155."
    );
  });
});
