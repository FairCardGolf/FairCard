import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveRoundTeeRatings } from "@/lib/tournaments/round-handicaps";
import { computeCourseHandicap, computePlayingHandicap } from "@/lib/scoring/handicaps";
import type { Tournament, TournamentRound } from "@/lib/tournaments/types";

function baseTournament(over: Partial<Tournament> = {}): Tournament {
  return {
    id: "t1",
    created_at: "",
    updated_at: "",
    manager_id: "m1",
    clubhouse_id: "c1",
    course_name: "Test",
    name: "Two-Day Classic",
    description: "",
    status: "active",
    start_date: "2026-07-01",
    end_date: "2026-07-02",
    rounds_count: 2,
    max_golfers: 64,
    holes: 18,
    course_side: "full",
    tee_selection: "white",
    competition_type: "individual",
    team_size: 1,
    tournament_format: "stroke_play",
    scoring_basis: "net",
    handicap_allowance_pct: 95,
    start_style: "tee_times",
    first_tee_time: "08:00",
    tee_interval_minutes: 10,
    default_group_size: 4,
    starting_hole: 1,
    pairing_mode: "manual",
    skins_enabled: false,
    closest_to_pin_enabled: false,
    longest_drive_enabled: false,
    flights_enabled: false,
    payouts_enabled: false,
    join_code: "TEST",
    registered_golfers: 0,
    scheduled_groups: 0,
    started_at: "2026-07-01T12:00:00Z",
    handicaps_locked_at: "2026-07-01T12:00:00Z",
    finalized_at: null,
    course_rating: 71.2,
    slope_rating: 128,
    tee_par: 72,
    ...over,
  } as Tournament;
}

function baseRound(over: Partial<TournamentRound> = {}): TournamentRound {
  return {
    id: "r1",
    tournament_id: "t1",
    round_number: 1,
    round_date: "2026-07-01",
    start_time: "08:00",
    first_tee_time: "08:00",
    tee_selection: "white",
    start_style: "tee_times",
    tee_interval_minutes: 10,
    starting_hole: 1,
    holes: 18,
    course_rating: null,
    slope_rating: null,
    tee_par: null,
    status: "scheduled",
    groups_count_override: null,
    notes: "",
    created_at: "",
    updated_at: "",
    ...over,
  };
}

describe("multi-day / multi-tee tournament round handicaps", () => {
  it("inherits tournament tee ratings when round ratings are null", () => {
    const tee = resolveRoundTeeRatings(baseTournament(), baseRound());
    assert.deepEqual(tee, {
      course_rating: 71.2,
      slope_rating: 128,
      par: 72,
    });
  });

  it("uses different tees across rounds for a 36-hole example", () => {
    const tournament = baseTournament({
      name: "Two-Day 36-Hole",
      rounds_count: 2,
    });
    const day1 = baseRound({
      id: "r-day1",
      round_number: 1,
      round_date: "2026-07-01",
      tee_selection: "blue",
      course_rating: 72.4,
      slope_rating: 135,
      tee_par: 72,
      holes: 18,
    });
    const day2 = baseRound({
      id: "r-day2",
      round_number: 2,
      round_date: "2026-07-02",
      start_time: "07:30",
      tee_selection: "white",
      course_rating: 70.1,
      slope_rating: 122,
      tee_par: 72,
      holes: 18,
    });

    const frozenIndex = 12.3;
    const tee1 = resolveRoundTeeRatings(tournament, day1)!;
    const tee2 = resolveRoundTeeRatings(tournament, day2)!;
    assert.notEqual(tee1.slope_rating, tee2.slope_rating);

    const ch1 = computeCourseHandicap(frozenIndex, tee1);
    const ch2 = computeCourseHandicap(frozenIndex, tee2);
    assert.equal(ch1.ok, true);
    assert.equal(ch2.ok, true);
    if (ch1.ok && ch2.ok) {
      assert.notEqual(ch1.courseHandicap, ch2.courseHandicap);
      const ph1 = computePlayingHandicap(ch1.courseHandicap, 95);
      const ph2 = computePlayingHandicap(ch2.courseHandicap, 95);
      assert.equal(ph1.ok && ph2.ok, true);
      if (ph1.ok && ph2.ok) {
        assert.notEqual(ph1.playingHandicap, ph2.playingHandicap);
      }
    }
  });

  it("supports two rounds on the same day with different start times", () => {
    const am = baseRound({
      round_number: 1,
      round_date: "2026-07-01",
      start_time: "07:00",
    });
    const pm = baseRound({
      round_number: 2,
      round_date: "2026-07-01",
      start_time: "13:30",
      tee_selection: "gold",
      course_rating: 68.5,
      slope_rating: 118,
      tee_par: 71,
    });
    assert.equal(am.round_date, pm.round_date);
    assert.notEqual(am.start_time, pm.start_time);
    const teePm = resolveRoundTeeRatings(baseTournament(), pm)!;
    assert.equal(teePm.slope_rating, 118);
  });

  it("keeps frozen index constant while PH varies by tee", () => {
    const frozen = 8.4;
    const roundA = baseRound({
      course_rating: 72.0,
      slope_rating: 130,
      tee_par: 72,
    });
    const roundB = baseRound({
      course_rating: 69.5,
      slope_rating: 115,
      tee_par: 71,
    });
    const a = computeCourseHandicap(
      frozen,
      resolveRoundTeeRatings(baseTournament(), roundA)!
    );
    const b = computeCourseHandicap(
      frozen,
      resolveRoundTeeRatings(baseTournament(), roundB)!
    );
    assert.equal(a.ok && b.ok, true);
    // Same index input — different CH demonstrates per-round PH path
    if (a.ok && b.ok) assert.notEqual(a.courseHandicap, b.courseHandicap);
  });
});
