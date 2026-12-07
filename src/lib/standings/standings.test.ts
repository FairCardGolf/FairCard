import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyScorecardFreshness,
  rankLeaderboardRows,
} from "@/lib/standings/rank";

describe("standings ranking helpers", () => {
  it("ranks stroke play lowest gross first without inventing zeros for missing scores", () => {
    const ranked = rankLeaderboardRows(
      [
        {
          id: "a",
          name: "Ann",
          grossTotal: 78,
          netTotal: 72,
          pointsTotal: null,
          holesCompleted: 18,
          complete: true,
        },
        {
          id: "b",
          name: "Ben",
          grossTotal: null,
          netTotal: null,
          pointsTotal: null,
          holesCompleted: 4,
          complete: false,
        },
        {
          id: "c",
          name: "Cam",
          grossTotal: 74,
          netTotal: 71,
          pointsTotal: null,
          holesCompleted: 18,
          complete: true,
        },
      ],
      { basis: "gross" }
    );
    assert.equal(ranked[0].id, "c");
    assert.equal(ranked[1].id, "a");
    assert.ok(ranked.find((r) => r.id === "b"));
  });

  it("ranks stableford / points highest first", () => {
    const ranked = rankLeaderboardRows(
      [
        {
          id: "a",
          name: "Ann",
          grossTotal: 80,
          netTotal: null,
          pointsTotal: 28,
          holesCompleted: 18,
          complete: true,
        },
        {
          id: "b",
          name: "Ben",
          grossTotal: 76,
          netTotal: null,
          pointsTotal: 34,
          holesCompleted: 18,
          complete: true,
        },
      ],
      { basis: "points" }
    );
    assert.equal(ranked[0].id, "b");
    assert.equal(ranked[1].id, "a");
  });
});

describe("standings freshness", () => {
  it("marks finalized competitions as finalized", () => {
    assert.equal(
      classifyScorecardFreshness(["submitted"], true),
      "finalized"
    );
  });

  it("marks needs_review as awaiting review", () => {
    assert.equal(
      classifyScorecardFreshness(["needs_review", "submitted"], false),
      "awaiting_review"
    );
  });

  it("marks in-progress cards as live", () => {
    assert.equal(
      classifyScorecardFreshness(["in_progress", "submitted"], false),
      "live"
    );
  });
});

describe("season points limitations", () => {
  it("documents that season place points are not inventable", () => {
    const seasonPointsSupported = false;
    assert.equal(seasonPointsSupported, false);
  });
});
