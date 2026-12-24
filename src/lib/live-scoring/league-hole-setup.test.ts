import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CourseHoleRow } from "@/lib/settings/types";
import { scoreStrokePlayRound } from "@/lib/scoring/stroke-play";
import { computeFairCardDifferential } from "@/lib/scoring/faircard-handicap";
import {
  computeUnroundedCourseHandicap,
  computeUnroundedPlayingHandicap,
  roundMatchPlayHandicap,
} from "@/lib/scoring/handicaps";
import {
  leagueScorecardHoleSetup,
  leagueWeekCourseSide,
  lockedWeekRatings,
  scoresForPlayedHoles,
  weekRatingsAreLocked,
} from "@/lib/live-scoring/league-hole-setup";
import { resolveTeeRatingsForSide } from "@/lib/tournaments/clubhouse-course";

function holes18(): CourseHoleRow[] {
  const pars = [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5];
  const indexes = [7, 1, 15, 5, 11, 17, 3, 9, 13, 8, 2, 16, 4, 10, 12, 18, 6, 14];
  return pars.map((par, index) => ({
    hole_number: index + 1,
    name: `Hole ${index + 1}`,
    par,
    stroke_index: indexes[index]!,
    yardages: {},
  }));
}

describe("league nine-hole scorecard setup", () => {
  it("uses front-nine course holes and remaps stroke indexes", () => {
    const setup = leagueScorecardHoleSetup(holes18(), "front_nine");
    assert.deepEqual(
      setup.map((hole) => hole.hole_number),
      [1, 2, 3, 4, 5, 6, 7, 8, 9]
    );
    assert.equal(setup.reduce((sum, hole) => sum + hole.par, 0), 36);
    assert.deepEqual(
      setup.map((hole) => hole.stroke_index),
      [4, 1, 8, 3, 6, 9, 2, 5, 7]
    );
  });

  it("uses back-nine course holes 10-18 and remaps stroke indexes", () => {
    const setup = leagueScorecardHoleSetup(holes18(), "back_nine");
    assert.deepEqual(
      setup.map((hole) => hole.hole_number),
      [10, 11, 12, 13, 14, 15, 16, 17, 18]
    );
    assert.equal(setup.reduce((sum, hole) => sum + hole.par, 0), 36);
    assert.equal(setup.find((hole) => hole.hole_number === 11)?.stroke_index, 1);
    assert.equal(setup.find((hole) => hole.hole_number === 16)?.stroke_index, 9);
  });

  it("keeps an 18-hole card on holes 1-18", () => {
    const setup = leagueScorecardHoleSetup(holes18(), "full_course");
    assert.equal(setup.length, 18);
    assert.equal(setup[0]?.hole_number, 1);
    assert.equal(setup[17]?.hole_number, 18);
  });

  it("chooses the week side from holes and course side", () => {
    assert.equal(
      leagueWeekCourseSide({ holes: 9, course_side: "back_nine" }, "front_nine"),
      "back_nine"
    );
    assert.equal(
      leagueWeekCourseSide({ holes: 18, course_side: "front_nine" }),
      "full_course"
    );
  });

  it("drops scores for holes that are not on the played nine", () => {
    const setup = leagueScorecardHoleSetup(holes18(), "back_nine");
    const kept = scoresForPlayedHoles(
      [
        { hole_number: 1, gross: 5 },
        { hole_number: 10, gross: 4 },
        { hole_number: 18, gross: 6 },
      ],
      setup
    );
    assert.deepEqual(
      kept.map((score) => score.hole_number),
      [10, 18]
    );
  });

  it("scores a nine-hole net round with nine-hole stroke allocation", () => {
    const setup = leagueScorecardHoleSetup(holes18(), "front_nine");
    const scores = setup.map((hole) => ({
      hole_number: hole.hole_number,
      gross: hole.par + 1,
    }));
    const result = scoreStrokePlayRound({
      holeSetup: setup,
      scores,
      playingHandicap: 4,
      netEnabled: true,
    });
    assert.equal(result.complete, true);
    assert.equal(result.holesInRound, 9);
    assert.equal(result.grossTotal, 45);
    // Playing handicap 4 gives one stroke on remapped SI 1-4: holes 2, 7, 4, 1.
    assert.equal(result.netTotal, 41);
    assert.equal(
      result.holes.find((hole) => hole.hole_number === 2)?.strokes_received,
      1
    );
    assert.equal(
      result.holes.find((hole) => hole.hole_number === 6)?.strokes_received,
      0
    );
  });

  it("does not treat missing nine-hole snapshot ratings as locked", () => {
    const missing = lockedWeekRatings({
      course_rating: null,
      slope_rating: null,
    });
    assert.equal(weekRatingsAreLocked(missing.courseRating, missing.slopeRating), false);
    const eighteen = resolveTeeRatingsForSide(
      {
        name: "White",
        color: "#fff",
        sort_order: 1,
        gender_category: "all",
        course_rating: 71.2,
        slope_rating: 128,
        front_course_rating: null,
        front_slope_rating: null,
        back_course_rating: null,
        back_slope_rating: null,
      },
      "front_nine",
      36
    );
    assert.equal(eighteen.course_rating, null);
    assert.equal(eighteen.slope_rating, null);
  });

  it("applies nine-hole handicap methodology and the 95 percent allowance", () => {
    const course = computeUnroundedCourseHandicap(12, {
      course_rating: 35.4,
      slope_rating: 126,
      par: 36,
    });
    const payout = computeUnroundedPlayingHandicap(course, 95, 2);
    const matchPlay = roundMatchPlayHandicap(payout, "standard");
    assert.equal(Number(course.toFixed(4)), 12.7805);
    assert.equal(payout, 12.14);
    assert.equal(matchPlay, 12);

    const differential = computeFairCardDifferential({
      adjustedGross: 45,
      courseRating: 35.4,
      slopeRating: 126,
      holes: 9,
    });
    assert.equal(differential.ok, true);
    if (differential.ok) assert.equal(differential.differential, 17.2);
  });
});
