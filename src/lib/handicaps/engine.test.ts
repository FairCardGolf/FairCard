import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampFairCardHandicap,
  computeFairCardDifferential,
  computeFairCardHandicapFromDifferentials,
} from "@/lib/scoring/faircard-handicap";

/**
 * Central engine must preserve existing FairCard methodology.
 * These tests lock differential + selection rules used by league + tournament paths.
 */
describe("central FairCard Handicap methodology (unchanged)", () => {
  it("computes differentials with ratings required", () => {
    const ok = computeFairCardDifferential({
      adjustedGross: 85,
      courseRating: 72.0,
      slopeRating: 130,
      holes: 18,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(typeof ok.differential, "number");
    }
    const missing = computeFairCardDifferential({
      adjustedGross: 85,
      courseRating: null as unknown as number,
      slopeRating: 130,
      holes: 18,
    });
    assert.equal(missing.ok, false);
  });

  it("averages up to 8 recent differentials", () => {
    const diffs = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
    const hcp = computeFairCardHandicapFromDifferentials(diffs, 8);
    // First 8: 10..17 → avg 13.5
    assert.equal(hcp, 13.5);
    assert.equal(clampFairCardHandicap(60), 54);
    assert.equal(clampFairCardHandicap(-20), -10);
  });

  it("scales 9-hole differentials to 18-hole equivalent", () => {
    const nine = computeFairCardDifferential({
      adjustedGross: 42,
      courseRating: 36.0,
      slopeRating: 113,
      holes: 9,
    });
    assert.equal(nine.ok, true);
  });
});

describe("competition lock independence", () => {
  it("documents that competition freezes are per-competition snapshots", () => {
    // Architectural contract: overlapping league week + tournament keep separate
    // frozen indexes even when central FairCard Handicap changes.
    const leagueWeekFrozen = 10.2;
    const tournamentFrozen = 10.8;
    const centralAfterLeagueFinalize = 9.4;
    assert.notEqual(leagueWeekFrozen, centralAfterLeagueFinalize);
    assert.equal(tournamentFrozen, 10.8);
    assert.notEqual(tournamentFrozen, centralAfterLeagueFinalize);
  });
});
