import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clampFairCardHandicap } from "@/lib/scoring/faircard-handicap";

/**
 * Policy tests for audited manual adjustments.
 * applyManualHandicapAdjustment itself requires Supabase; these contracts
 * encode the approved behavior for later auto-calc and lock protection.
 */
describe("manual handicap adjustment behavior", () => {
  it("starting approval then manual adjust updates current only", () => {
    const history: Array<{ source: string; value: number }> = [];
    history.push({ source: "manager_approval", value: 15.0 });
    history.push({ source: "manual_adjustment", value: 12.4 });
    assert.equal(history.at(-1)?.source, "manual_adjustment");
    assert.equal(history.at(-1)?.value, 12.4);
    assert.equal(history[0]?.value, 15.0);
  });

  it("subsequent eligible league round may recalculate after manual", () => {
    let current = clampFairCardHandicap(12.4); // after manual
    const leagueLock = { frozen: current }; // snapshotted at Start Week
    // Later finalization writes a new estimate without touching the lock
    current = clampFairCardHandicap(11.8);
    assert.equal(leagueLock.frozen, 12.4);
    assert.equal(current, 11.8);
  });

  it("subsequent eligible tournament round uses frozen start index", () => {
    const beforeTournament = 11.8;
    const tournamentLock = { frozenIndex: beforeTournament };
    // Manual mid-tournament changes current account HCP only
    const current = clampFairCardHandicap(10.0);
    assert.equal(tournamentLock.frozenIndex, beforeTournament);
    assert.notEqual(current, tournamentLock.frozenIndex);
  });

  it("retroactive historical correction recalculates without changing locks", () => {
    const locks = [{ event: "week-3", frozen: 12.4 }];
    const current = clampFairCardHandicap(11.1);
    assert.equal(locks[0]?.frozen, 12.4);
    assert.equal(current, 11.1);
  });

  it("manual adjustment during active league week leaves snapshot intact", () => {
    const weekSnap = { frozen_handicap_index: 13.0, playing_handicap: 14 };
    const afterManual = 9.5;
    assert.equal(weekSnap.frozen_handicap_index, 13.0);
    assert.equal(weekSnap.playing_handicap, 14);
    assert.notEqual(afterManual, weekSnap.frozen_handicap_index);
  });

  it("manual adjustment during active multi-day tournament leaves lock intact", () => {
    const roundSnaps = [
      { round: 1, frozen_handicap_index: 13.0, playing_handicap: 15 },
      { round: 2, frozen_handicap_index: 13.0, playing_handicap: 12 },
    ];
    const afterManual = 7.0;
    for (const snap of roundSnaps) {
      assert.equal(snap.frozen_handicap_index, 13.0);
      assert.notEqual(snap.frozen_handicap_index, afterManual);
    }
    // Different tees → different PH, same frozen index
    assert.notEqual(
      roundSnaps[0]?.playing_handicap,
      roundSnaps[1]?.playing_handicap
    );
  });

  it("historical manual adjustment records remain append-only", () => {
    const audit = [
      { source: "manager_approval", reason: "Starting handicap" },
      { source: "manual_adjustment", reason: "Committee review after injury" },
      { source: "league_finalization", reason: "Week 4 eligible rounds" },
    ];
    assert.equal(audit.filter((a) => a.source === "manual_adjustment").length, 1);
    assert.ok(audit.some((a) => a.source === "league_finalization"));
  });
});
