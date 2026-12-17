import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allocateStrokes,
  aggregateSeasonStandings,
  scoreCombinedTeamMatchPlay,
  type HoleStrokeIndex,
} from "@/lib/leagues/points-engine";

const NINE: HoleStrokeIndex[] = Array.from({ length: 9 }, (_, i) => ({
  holeNumber: i + 1,
  strokeIndex: i + 1,
  par: 4,
}));

function flatGross(score: number) {
  const out: Record<number, { golfer1: number; golfer2: number }> = {};
  for (let h = 1; h <= 9; h += 1) {
    out[h] = { golfer1: Math.floor(score / 2), golfer2: Math.ceil(score / 2) };
  }
  return out;
}

describe("combined team match play points", () => {
  it("handles zero handicap difference with hole ties and overall tie", () => {
    const result = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [5, 5],
      teamBPlayingHandicaps: [6, 4],
      holes: NINE,
      teamAGross: flatGross(8),
      teamBGross: flatGross(8),
      extraHolePointsRule: "strokes_only",
    });
    assert.equal(result.handicapDifference, 0);
    assert.equal(result.higherTeam, "tie");
    assert.equal(result.holePointsA, 4.5);
    assert.equal(result.holePointsB, 4.5);
    assert.equal(result.overallPointsA, 0.5);
    assert.equal(result.overallPointsB, 0.5);
    assert.equal(result.totalPointsA, 5);
    assert.equal(result.totalPointsB, 5);
  });

  it("applies strokes for differences below nine", () => {
    const strokes = allocateStrokes(3, NINE);
    assert.equal(strokes.get(1), 1);
    assert.equal(strokes.get(2), 1);
    assert.equal(strokes.get(3), 1);
    assert.equal(strokes.get(4), 0);

    const result = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [8, 7],
      teamBPlayingHandicaps: [5, 3],
      holes: NINE,
      teamAGross: flatGross(10),
      teamBGross: flatGross(8),
      extraHolePointsRule: "strokes_only",
    });
    assert.equal(result.handicapDifference, 7);
    assert.equal(result.higherTeam, "a");
    assert.equal(result.holes[0].strokesToA, 1);
    assert.equal(result.holes[0].strokesToB, 0);
    // A 10-1=9 vs B 8 on hardest hole → B wins hole
    assert.equal(result.holes[0].winner, "b");
  });

  it("supports difference of exactly nine with one stroke per hole", () => {
    const strokes = allocateStrokes(9, NINE);
    for (let h = 1; h <= 9; h += 1) {
      assert.equal(strokes.get(h), 1);
    }
    const result = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [10, 8],
      teamBPlayingHandicaps: [5, 4],
      holes: NINE,
      teamAGross: flatGross(9),
      teamBGross: flatGross(8),
      extraHolePointsRule: "strokes_only",
    });
    assert.equal(result.handicapDifference, 9);
    assert.equal(result.holes.every((h) => h.pointPool === 1), true);
    // After 1 stroke, A net 8 vs B 8 → all holes tie
    assert.equal(result.holePointsA, 4.5);
    assert.equal(result.holePointsB, 4.5);
  });

  it("difference greater than nine: strokes_only keeps one point per hole", () => {
    const result = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [12, 10],
      teamBPlayingHandicaps: [5, 6],
      holes: NINE,
      teamAGross: flatGross(10),
      teamBGross: flatGross(8),
      extraHolePointsRule: "strokes_only",
    });
    assert.equal(result.handicapDifference, 11);
    assert.equal(result.holes[0].strokesToA, 2); // wrap stack on hardest
    assert.equal(result.holes[0].pointPool, 1);
    assert.equal(result.holes.every((h) => h.pointPool === 1), true);
  });

  it("difference greater than nine: extra_hole_points doubles the two hardest", () => {
    const result = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [12, 10],
      teamBPlayingHandicaps: [5, 6],
      holes: NINE,
      teamAGross: flatGross(10),
      teamBGross: flatGross(8),
      extraHolePointsRule: "extra_hole_points",
    });
    assert.equal(result.handicapDifference, 11);
    assert.equal(result.holes[0].pointPool, 2);
    assert.equal(result.holes[1].pointPool, 2);
    assert.equal(result.holes[2].pointPool, 1);
  });

  it("awards overall match point from lowest combined net", () => {
    const teamAGross = flatGross(8);
    const teamBGross = flatGross(9);
    const result = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [4, 4],
      teamBPlayingHandicaps: [4, 4],
      holes: NINE,
      teamAGross,
      teamBGross,
      extraHolePointsRule: "strokes_only",
    });
    assert.equal(result.overallPointsA, 1);
    assert.equal(result.overallPointsB, 0);
    assert.equal(result.totalPointsA, 10);
    assert.equal(result.totalPointsB, 0);
  });
});

describe("season standings aggregation", () => {
  it("ranks by total points and does not double-count when input is unique", () => {
    const standings = aggregateSeasonStandings(
      [
        { id: "t1", name: "Team 1", golferNames: ["A", "B"] },
        { id: "t2", name: "Team 2", golferNames: ["C", "D"] },
      ],
      [
        { teamAId: "t1", teamBId: "t2", pointsA: 6, pointsB: 4, weekNumber: 1 },
        { teamAId: "t1", teamBId: "t2", pointsA: 5, pointsB: 5, weekNumber: 2 },
      ],
      2
    );
    assert.equal(standings[0].teamId, "t1");
    assert.equal(standings[0].totalPoints, 11);
    assert.equal(standings[0].wins, 1);
    assert.equal(standings[0].ties, 1);
    assert.equal(standings[1].totalPoints, 9);
  });
});
