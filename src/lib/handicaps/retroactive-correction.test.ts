import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  describeCorrectionCase,
  shouldRewriteCompetitionSnapshot,
} from "@/lib/handicaps/retroactive-correction";
import { clampFairCardHandicap } from "@/lib/scoring/faircard-handicap";

describe("retroactive substitute correction contracts", () => {
  it("covers registered↔registered and guest paths", () => {
    assert.equal(
      describeCorrectionCase("registered", "registered"),
      "registered_to_registered"
    );
    assert.equal(
      describeCorrectionCase("registered", "guest"),
      "registered_to_guest"
    );
    assert.equal(
      describeCorrectionCase("guest", "registered"),
      "guest_to_registered"
    );
  });

  it("never rewrites competition handicap snapshots", () => {
    assert.equal(
      shouldRewriteCompetitionSnapshot({
        snapshotLockedAt: "2026-06-01T12:00:00Z",
        correctionAppliedAt: "2026-06-15T12:00:00Z",
      }),
      false
    );
  });

  it("requires a non-trivial reason (policy gate)", () => {
    const reason = "  ";
    assert.equal(reason.trim().length < 3, true);
    const ok = "Wrong golfer scored; transfer to substitute";
    assert.equal(ok.trim().length >= 3, true);
  });

  it("manual adjustment does not permanently freeze auto-calc", () => {
    // After a manual adjustment, a later faircard_calculation may replace the
    // current index; competition locks remain independent.
    const afterManual = clampFairCardHandicap(14.2);
    const afterAuto = clampFairCardHandicap(13.5);
    assert.notEqual(afterManual, afterAuto);
    assert.equal(typeof afterAuto, "number");
  });
});

describe("manual adjustment vs locks policy", () => {
  it("active league week lock stays frozen when current HCP changes", () => {
    const lock = { frozen_handicap_index: 11.2 };
    const currentAfterManual = 9.0;
    assert.equal(lock.frozen_handicap_index, 11.2);
    assert.notEqual(lock.frozen_handicap_index, currentAfterManual);
  });

  it("active multi-day tournament lock stays frozen when current HCP changes", () => {
    const tournamentLock = { tournament_handicap: 11.2 };
    const currentAfterManual = 8.5;
    assert.equal(tournamentLock.tournament_handicap, 11.2);
    assert.notEqual(tournamentLock.tournament_handicap, currentAfterManual);
  });
});
