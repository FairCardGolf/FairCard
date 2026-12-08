import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampFairCardHandicap,
  computeAlternateShotTeamCourseHandicap,
  computeCourseHandicap,
  computeFairCardDifferential,
  computeFairCardHandicapFromDifferentials,
  computePlayingHandicap,
  computeScrambleTeamCourseHandicap,
  DEFAULT_STABLEFORD_POINTS,
  defaultHoleSetup,
  ENGINE_SUPPORTED_FORMATS,
  formatCountsForIndividualHandicap,
  formatMatchStatus,
  getFormatCompetitionDefaults,
  netStrokesForHole,
  rankStableford,
  rankStrokePlay,
  scoreAlternateShotRound,
  scoreBestBallRound,
  scoreMatchPlay,
  scoreScrambleRound,
  scoreStablefordRound,
  scoreStrokePlayRound,
  stablefordPointsForScore,
  strokesReceivedOnHole,
} from "@/lib/scoring/index";

const eighteen = defaultHoleSetup(18);
const nine = defaultHoleSetup(9);

function fillScores(
  setup: typeof eighteen,
  grossByHole: number[] | number
): Array<{ hole_number: number; gross: number }> {
  return setup.map((h, i) => ({
    hole_number: h.hole_number,
    gross: Array.isArray(grossByHole) ? grossByHole[i] : grossByHole,
  }));
}

describe("format competition defaults", () => {
  it("sets individual formats correctly", () => {
    assert.equal(getFormatCompetitionDefaults("stroke_play").competition_type, "individual");
    assert.equal(getFormatCompetitionDefaults("match_play").team_size, 1);
    assert.equal(getFormatCompetitionDefaults("stableford").competition_type, "individual");
  });

  it("sets team sizes for team formats", () => {
    assert.equal(getFormatCompetitionDefaults("best_ball_2").team_size, 2);
    assert.equal(getFormatCompetitionDefaults("scramble_2").team_size, 2);
    assert.equal(getFormatCompetitionDefaults("scramble_3").team_size, 3);
    assert.equal(getFormatCompetitionDefaults("scramble_4").team_size, 4);
    assert.equal(getFormatCompetitionDefaults("alternate_shot").team_size, 2);
  });

  it("marks scramble and alternate shot as non-handicap rounds", () => {
    assert.equal(
      getFormatCompetitionDefaults("scramble_2").scores_count_for_individual_handicap,
      false
    );
    assert.equal(
      getFormatCompetitionDefaults("alternate_shot").scores_count_for_individual_handicap,
      false
    );
    assert.equal(
      getFormatCompetitionDefaults("stroke_play").scores_count_for_individual_handicap,
      true
    );
  });
});

describe("handicap calculations", () => {
  it("computes course handicap with ratings", () => {
    const result = computeCourseHandicap(12.4, {
      course_rating: 72.1,
      slope_rating: 130,
      par: 72,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      // 12.4 * 130/113 + (72.1-72) ≈ 14.26 + 0.1 ≈ 14.36 → 14
      assert.equal(result.courseHandicap, 14);
    }
  });

  it("blocks course handicap without ratings", () => {
    const result = computeCourseHandicap(12.4, null);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "missing_course_ratings");
  });

  it("blocks missing FairCard handicap", () => {
    const result = computeCourseHandicap(null, {
      course_rating: 72,
      slope_rating: 113,
      par: 72,
    });
    assert.equal(result.ok, false);
  });

  it("applies allowance to playing handicap", () => {
    const ph = computePlayingHandicap(20, 95);
    assert.equal(ph.ok, true);
    if (ph.ok) assert.equal(ph.playingHandicap, 19);
  });

  it("allocates strokes by stroke index", () => {
    assert.equal(strokesReceivedOnHole(3, 1, 18), 1);
    assert.equal(strokesReceivedOnHole(3, 2, 18), 1);
    assert.equal(strokesReceivedOnHole(3, 3, 18), 1);
    assert.equal(strokesReceivedOnHole(3, 4, 18), 0);
    assert.equal(strokesReceivedOnHole(21, 1, 18), 2);
    assert.equal(strokesReceivedOnHole(21, 4, 18), 1);
  });

  it("computes net hole score", () => {
    assert.equal(netStrokesForHole(5, 3, 1, 18), 4);
  });

  it("computes scramble team course handicap 35/15", () => {
    const result = computeScrambleTeamCourseHandicap("scramble_2", [10, 20]);
    assert.equal(result.ok, true);
    if (result.ok) {
      // low 10*0.35 + high 20*0.15 = 3.5 + 3 = 6.5 → 7
      assert.equal(result.courseHandicap, 7);
    }
  });

  it("computes alternate shot combined 50%", () => {
    const result = computeAlternateShotTeamCourseHandicap([10, 14], 50);
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.courseHandicap, 12);
  });
});

describe("stroke play", () => {
  it("totals gross for 18 even pars", () => {
    const scores = fillScores(eighteen, 4);
    const result = scoreStrokePlayRound({
      holeSetup: eighteen,
      scores,
      playingHandicap: null,
      netEnabled: false,
    });
    assert.equal(result.complete, true);
    assert.equal(result.grossTotal, 72);
    assert.equal(result.netTotal, null);
  });

  it("applies net strokes on hardest holes", () => {
    const scores = fillScores(eighteen, 5);
    const result = scoreStrokePlayRound({
      holeSetup: eighteen,
      scores,
      playingHandicap: 2,
      netEnabled: true,
    });
    assert.equal(result.complete, true);
    assert.equal(result.grossTotal, 90);
    // 2 strokes received total
    assert.equal(result.netTotal, 88);
  });

  it("supports 9-hole rounds", () => {
    const scores = fillScores(nine, 4);
    const result = scoreStrokePlayRound({
      holeSetup: nine,
      scores,
      playingHandicap: null,
      netEnabled: false,
    });
    assert.equal(result.holesInRound, 9);
    assert.equal(result.grossTotal, 36);
  });

  it("ranks lowest score first with ties", () => {
    const ranks = rankStrokePlay([
      { id: "b", grossTotal: 74, netTotal: null, basis: "gross" },
      { id: "a", grossTotal: 72, netTotal: null, basis: "gross" },
      { id: "c", grossTotal: 72, netTotal: null, basis: "gross" },
    ]);
    const byId = Object.fromEntries(ranks.map((r) => [r.id, r]));
    assert.equal(byId.a.rank, 1);
    assert.equal(byId.c.rank, 1);
    assert.equal(byId.a.tied, true);
    assert.equal(byId.b.rank, 3);
  });

  it("marks incomplete cards", () => {
    const scores = fillScores(eighteen, 4).slice(0, 10);
    const result = scoreStrokePlayRound({
      holeSetup: eighteen,
      scores,
      playingHandicap: null,
      netEnabled: false,
    });
    assert.equal(result.complete, false);
    assert.equal(result.holesCompleted, 10);
  });
});

describe("best ball", () => {
  it("takes lower gross per hole and preserves individuals", () => {
    const aScores = fillScores(nine, 5);
    const bScores = fillScores(nine, 4);
    const result = scoreBestBallRound({
      holeSetup: nine,
      players: [
        { golferId: "a", scores: aScores, playingHandicap: null },
        { golferId: "b", scores: bScores, playingHandicap: null },
      ],
      netEnabled: false,
      holeBasis: "gross",
    });
    assert.equal(result.teamGrossTotal, 36);
    assert.equal(result.individual.a.grossTotal, 45);
    assert.equal(result.individual.b.grossTotal, 36);
    assert.ok(result.holes.every((h) =>
      h.playerScores.some((p) => p.golferId === "b" && p.used)
    ));
  });
});

describe("scramble", () => {
  it("scores shared team card and rejects wrong team size", () => {
    const scores = fillScores(nine, 4);
    const result = scoreScrambleRound({
      format: "scramble_2",
      holeSetup: nine,
      teamScores: scores,
      teamPlayingHandicap: 4,
      netEnabled: true,
      memberCount: 2,
    });
    assert.equal(result.teamGrossTotal, 36);
    assert.equal(result.countsForIndividualHandicap, false);
    assert.equal(result.complete, true);

    assert.throws(() =>
      scoreScrambleRound({
        format: "scramble_3",
        holeSetup: nine,
        teamScores: scores,
        teamPlayingHandicap: null,
        netEnabled: false,
        memberCount: 2,
      })
    );
  });
});

describe("stableford", () => {
  it("awards default points relative to par", () => {
    assert.equal(stablefordPointsForScore(0), DEFAULT_STABLEFORD_POINTS.par);
    assert.equal(stablefordPointsForScore(-1), DEFAULT_STABLEFORD_POINTS.birdie);
    assert.equal(stablefordPointsForScore(2), DEFAULT_STABLEFORD_POINTS.double_bogey_or_worse);
  });

  it("totals points and supports picked-up holes", () => {
    const scores = nine.map((h) =>
      h.hole_number === 9
        ? { hole_number: 9, gross: null, picked_up: true }
        : { hole_number: h.hole_number, gross: h.par }
    );
    const result = scoreStablefordRound({
      holeSetup: nine,
      scores,
      playingHandicap: null,
      netEnabled: false,
      basis: "gross",
    });
    // 8 pars = 16 points, 1 pickup = 0
    assert.equal(result.pointsTotal, 16);
    assert.equal(result.complete, true);
    assert.equal(result.grossTotal, nine.slice(0, 8).reduce((s, h) => s + h.par, 0));
  });

  it("ranks highest points first", () => {
    const ranks = rankStableford([
      { id: "a", pointsTotal: 30 },
      { id: "b", pointsTotal: 36 },
    ]);
    assert.equal(ranks[0].id, "b");
    assert.equal(ranks[0].rank, 1);
  });
});

describe("alternate shot", () => {
  it("requires two players and scores team card", () => {
    const scores = fillScores(nine, 5);
    const result = scoreAlternateShotRound({
      holeSetup: nine,
      teamScores: scores,
      teamPlayingHandicap: null,
      netEnabled: false,
      memberCount: 2,
    });
    assert.equal(result.teamGrossTotal, 45);
    assert.equal(result.countsForIndividualHandicap, false);
  });
});

describe("match play", () => {
  it("tracks All Square and hole wins without stroke ranking", () => {
    // A wins holes 1-3, B wins 4-6, rest halved with equal pars
    const aScores = nine.map((h) => ({
      hole_number: h.hole_number,
      gross: h.hole_number <= 3 ? h.par - 1 : h.par,
    }));
    const bScores = nine.map((h) => ({
      hole_number: h.hole_number,
      gross: h.hole_number >= 4 && h.hole_number <= 6 ? h.par - 1 : h.par,
    }));
    const midMatch = scoreMatchPlay({
      holeSetup: nine,
      playerA: { scores: aScores.slice(0, 6), playingHandicap: 0 },
      playerB: { scores: bScores.slice(0, 6), playingHandicap: 0 },
      basis: "gross",
    });
    assert.equal(midMatch.aHolesWon, 3);
    assert.equal(midMatch.bHolesWon, 3);
    assert.equal(midMatch.status.kind, "all_square");
    assert.equal(formatMatchStatus(midMatch.status), "All Square");

    const afterRegulation = scoreMatchPlay({
      holeSetup: nine,
      playerA: { scores: aScores, playingHandicap: 0 },
      playerB: { scores: bScores, playingHandicap: 0 },
      basis: "gross",
      allowTieAfterRegulation: true,
    });
    assert.equal(afterRegulation.status.kind, "tied_after_regulation");
    assert.equal(formatMatchStatus(afterRegulation.status), "Tied");
  });

  it("decides match early with N & M result", () => {
    // A birdies every hole — after enough holes match is closed
    const aScores = eighteen.map((h) => ({
      hole_number: h.hole_number,
      gross: h.par - 1,
    }));
    const bScores = eighteen.map((h) => ({
      hole_number: h.hole_number,
      gross: h.par + 1,
    }));
    const result = scoreMatchPlay({
      holeSetup: eighteen,
      playerA: { scores: aScores, playingHandicap: 0 },
      playerB: { scores: bScores, playingHandicap: 0 },
      basis: "gross",
    });
    assert.equal(result.decided, true);
    assert.equal(result.status.kind, "decided");
    if (result.status.kind === "decided") {
      assert.equal(result.status.winner, "a");
      assert.match(result.status.label, /&/);
    }
  });

  it("supports conceded holes", () => {
    const aScores = [
      { hole_number: 1, gross: 4 },
      { hole_number: 2, gross: null, conceded: true },
    ];
    const bScores = [
      { hole_number: 1, gross: 5 },
      { hole_number: 2, gross: 4 },
    ];
    const result = scoreMatchPlay({
      holeSetup: nine.slice(0, 2),
      playerA: { scores: aScores, playingHandicap: 0 },
      playerB: { scores: bScores, playingHandicap: 0 },
      basis: "gross",
    });
    assert.equal(result.holes[0].result, "win");
    assert.equal(result.holes[1].result, "conceded_loss");
  });

  it("applies net stroke difference on hardest holes", () => {
    // A gets 1 stroke (PH 10 vs 9). On SI 1 hole both shoot 5 → A nets 4 and wins
    const setup = [
      { hole_number: 1, par: 4, stroke_index: 1 },
      { hole_number: 2, par: 4, stroke_index: 2 },
    ];
    const result = scoreMatchPlay({
      holeSetup: setup,
      playerA: {
        scores: [
          { hole_number: 1, gross: 5 },
          { hole_number: 2, gross: 4 },
        ],
        playingHandicap: 10,
      },
      playerB: {
        scores: [
          { hole_number: 1, gross: 5 },
          { hole_number: 2, gross: 4 },
        ],
        playingHandicap: 9,
      },
      basis: "net",
    });
    assert.equal(result.holes[0].aStrokesReceived, 1);
    assert.equal(result.holes[0].result, "win");
  });
});

describe("FairCard handicap differentials", () => {
  it("computes an 18-hole differential from rating and slope", () => {
    const result = computeFairCardDifferential({
      adjustedGross: 85,
      courseRating: 72.1,
      slopeRating: 130,
      holes: 18,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.differential, 11.2);
    }
  });

  it("doubles 9-hole gross and rating before differential", () => {
    const result = computeFairCardDifferential({
      adjustedGross: 42,
      courseRating: 36.0,
      slopeRating: 113,
      holes: 9,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.differential, 12);
    }
  });

  it("refuses differentials when ratings are missing", () => {
    const result = computeFairCardDifferential({
      adjustedGross: 85,
      courseRating: Number.NaN,
      slopeRating: 130,
      holes: 18,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "missing_ratings");
    }
  });

  it("averages recent differentials into a FairCard estimate", () => {
    const hcp = computeFairCardHandicapFromDifferentials(
      [10.2, 11.4, 9.8, 12.0],
      8
    );
    assert.equal(hcp, 10.9);
    assert.equal(clampFairCardHandicap(60), 54);
    assert.equal(clampFairCardHandicap(-12), -10);
  });
});

describe("all eight formats are engine-supported", () => {
  it("lists eight formats and handicap eligibility rules", () => {
    assert.equal(ENGINE_SUPPORTED_FORMATS.length, 8);
    assert.equal(formatCountsForIndividualHandicap("stroke_play"), true);
    assert.equal(formatCountsForIndividualHandicap("match_play"), true);
    assert.equal(formatCountsForIndividualHandicap("best_ball_2"), true);
    assert.equal(formatCountsForIndividualHandicap("stableford"), true);
    assert.equal(formatCountsForIndividualHandicap("scramble_2"), false);
    assert.equal(formatCountsForIndividualHandicap("scramble_3"), false);
    assert.equal(formatCountsForIndividualHandicap("scramble_4"), false);
    assert.equal(formatCountsForIndividualHandicap("alternate_shot"), false);
  });

  it("scores a representative card for each stroke-based format", () => {
    const scores = fillScores(eighteen, 5);
    const stroke = scoreStrokePlayRound({
      holeSetup: eighteen,
      scores,
      playingHandicap: 12,
      netEnabled: true,
    });
    assert.equal(stroke.complete, true);
    assert.equal(stroke.grossTotal, 90);

    const stableford = scoreStablefordRound({
      holeSetup: eighteen,
      scores,
      playingHandicap: 12,
      netEnabled: true,
      basis: "net",
    });
    assert.ok((stableford.pointsTotal ?? 0) > 0);

    const scramble = scoreScrambleRound({
      format: "scramble_2",
      holeSetup: eighteen,
      teamScores: scores,
      teamPlayingHandicap: 6,
      netEnabled: true,
      memberCount: 2,
    });
    assert.equal(scramble.complete, true);

    const scramble3 = scoreScrambleRound({
      format: "scramble_3",
      holeSetup: eighteen,
      teamScores: scores,
      teamPlayingHandicap: 5,
      netEnabled: true,
      memberCount: 3,
    });
    assert.equal(scramble3.complete, true);

    const scramble4 = scoreScrambleRound({
      format: "scramble_4",
      holeSetup: eighteen,
      teamScores: scores,
      teamPlayingHandicap: 4,
      netEnabled: true,
      memberCount: 4,
    });
    assert.equal(scramble4.complete, true);

    const alt = scoreAlternateShotRound({
      holeSetup: eighteen,
      teamScores: scores,
      teamPlayingHandicap: 8,
      netEnabled: true,
      memberCount: 2,
    });
    assert.equal(alt.complete, true);

    const best = scoreBestBallRound({
      holeSetup: eighteen,
      players: [
        { golferId: "a", scores, playingHandicap: 10 },
        {
          golferId: "b",
          scores: fillScores(eighteen, 6),
          playingHandicap: 14,
        },
      ],
      netEnabled: true,
      holeBasis: "net",
    });
    assert.equal(best.complete, true);

    const match = scoreMatchPlay({
      holeSetup: eighteen,
      playerA: { scores, playingHandicap: 10 },
      playerB: { scores: fillScores(eighteen, 4), playingHandicap: 8 },
      basis: "gross",
    });
    assert.equal(match.decided || match.holesRemaining >= 0, true);
  });
});
