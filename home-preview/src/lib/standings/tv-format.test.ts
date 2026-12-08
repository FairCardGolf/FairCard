import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  approximateToPar,
  formatThru,
  formatTiedPosition,
  formatToPar,
  resolveTvDisplayBadge,
  toParTone,
} from "@/lib/standings/tv-format";

describe("TV leaderboard formatting", () => {
  it("formats tied positions", () => {
    assert.equal(formatTiedPosition(2, true), "T2");
    assert.equal(formatTiedPosition(1, false), "1");
  });

  it("formats thru as F when complete", () => {
    assert.equal(formatThru(18, true), "F");
    assert.equal(formatThru(18, false), "F");
    assert.equal(formatThru(7, false), "7");
    assert.equal(formatThru(0, false), "—");
  });

  it("formats to-par without inventing zero for missing scores", () => {
    assert.equal(formatToPar(null), "—");
    assert.equal(formatToPar(0), "E");
    assert.equal(formatToPar(-3), "-3");
    assert.equal(formatToPar(2), "+2");
    assert.equal(toParTone(-1), "under");
  });

  it("approximates to-par from course par", () => {
    assert.equal(approximateToPar(36, 9, 72, 18), 0);
    assert.equal(approximateToPar(null, 9, 72, 18), null);
  });
});

describe("TV LIVE badge rules", () => {
  it("does not show LIVE merely because a league season is active", () => {
    assert.equal(
      resolveTvDisplayBadge({
        competitionFinalized: false,
        competitionStatus: "active",
        roundInProgress: false,
        hasInProgressScorecards: false,
        hasAnyScores: false,
        eventStatus: "scheduled",
      }),
      "UPCOMING"
    );
  });

  it("shows LIVE only when scoring is in progress", () => {
    assert.equal(
      resolveTvDisplayBadge({
        competitionFinalized: false,
        competitionStatus: "active",
        roundInProgress: true,
        hasInProgressScorecards: false,
        hasAnyScores: true,
      }),
      "LIVE"
    );
    assert.equal(
      resolveTvDisplayBadge({
        competitionFinalized: false,
        competitionStatus: "active",
        roundInProgress: false,
        hasInProgressScorecards: true,
        hasAnyScores: true,
      }),
      "LIVE"
    );
  });

  it("shows FINAL RESULTS for completed competitions", () => {
    assert.equal(
      resolveTvDisplayBadge({
        competitionFinalized: true,
        competitionStatus: "completed",
        roundInProgress: false,
        hasInProgressScorecards: false,
        hasAnyScores: true,
      }),
      "FINAL RESULTS"
    );
  });
});
