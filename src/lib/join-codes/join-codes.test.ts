import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildClubhouseJoinCodeCandidate,
  buildLeagueJoinCodeCandidate,
  buildPlayerCodeCandidate,
  buildTournamentJoinCodeCandidate,
  isClubhouseJoinCode,
  isLeagueJoinCode,
  isPlayerCode,
  isTournamentJoinCode,
  suggestCourseCodePrefix,
} from "@/lib/join-codes";
import { computeCourseTotals, validateCourseCard } from "@/lib/settings/course-math";
import { isValidJoinCode } from "@/lib/leagues/join-codes";

describe("join code formats", () => {
  it("suggests a three-letter clubhouse prefix from the course name", () => {
    assert.equal(suggestCourseCodePrefix("Adrian Country Club"), "ACC");
    assert.equal(suggestCourseCodePrefix("Austin Country Club"), "ACC");
  });

  it("builds clubhouse AAA#### codes", () => {
    const code = buildClubhouseJoinCodeCandidate("ACC");
    assert.equal(isClubhouseJoinCode(code), true);
    assert.match(code, /^ACC[0-9]{4}$/);
  });

  it("builds distinct league and tournament formats", () => {
    const league = buildLeagueJoinCodeCandidate();
    const tournament = buildTournamentJoinCodeCandidate();
    assert.match(league, /^L[0-9]{6}$/);
    assert.match(tournament, /^T[0-9]{6}$/);
    assert.equal(isLeagueJoinCode(league), true);
    assert.equal(isTournamentJoinCode(tournament), true);
    assert.equal(isClubhouseJoinCode(league), false);
  });

  it("accepts legacy AAA#### as league/tournament join codes", () => {
    assert.equal(isValidJoinCode("ACC7861"), true);
    assert.equal(isValidJoinCode("L123456"), true);
    assert.equal(isLeagueJoinCode("ACC7861"), true);
    assert.equal(isTournamentJoinCode("T429358"), true);
  });

  it("builds six-character player codes", () => {
    const code = buildPlayerCodeCandidate();
    assert.equal(isPlayerCode(code), true);
    assert.equal(code.length, 6);
  });

  it("documents permanent competition join codes (no regeneration)", () => {
    // L###### / T###### formats remain the only new-issue formats.
    assert.match(buildLeagueJoinCodeCandidate(), /^L[0-9]{6}$/);
    assert.match(buildTournamentJoinCodeCandidate(), /^T[0-9]{6}$/);
  });
});

describe("course card math", () => {
  it("totals front/back par and yardages", () => {
    const holes = Array.from({ length: 18 }, (_, i) => ({
      hole_number: i + 1,
      name: "",
      par: 4,
      stroke_index: i + 1,
      yardages: { White: 350 },
    }));
    const totals = computeCourseTotals(holes, [
      {
        name: "White",
        color: "#fff",
        sort_order: 0,
        gender_category: "all",
        course_rating: 72.1,
        slope_rating: 130,
        front_course_rating: null,
        front_slope_rating: null,
        back_course_rating: null,
        back_slope_rating: null,
      },
    ]);
    assert.equal(totals.frontPar, 36);
    assert.equal(totals.backPar, 36);
    assert.equal(totals.totalPar, 72);
    assert.equal(totals.teeYardages.White.total, 6300);
  });

  it("rejects incomplete ratings instead of inventing zeros", () => {
    const holes = Array.from({ length: 9 }, (_, i) => ({
      hole_number: i + 1,
      name: "",
      par: 4,
      stroke_index: i + 1,
      yardages: { Blue: 300 },
    }));
    const error = validateCourseCard({
      holesCount: 9,
      holes,
      tees: [
        {
          name: "Blue",
          color: "#00f",
          sort_order: 0,
          gender_category: "all",
          course_rating: 35.5,
          slope_rating: null,
          front_course_rating: null,
          front_slope_rating: null,
          back_course_rating: null,
          back_slope_rating: null,
        },
      ],
    });
    assert.ok(error);
    assert.match(error!, /together/i);
  });
});
