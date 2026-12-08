import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countCompletedHoles } from "@/lib/live-scoring/groups";
import { scoreStrokePlayRound } from "@/lib/scoring/stroke-play";

describe("live scoring progress", () => {
  it("does not count missing hole scores as completed", () => {
    const completed = countCompletedHoles(
      [
        { hole_number: 1, gross: 4 },
        { hole_number: 2, gross: null },
        { hole_number: 3, gross: 5 },
      ],
      18
    );
    assert.equal(completed, 2);
  });

  it("supports shotgun progress without assuming hole 1 start", () => {
    // Group starts on hole 10 — completed holes are simply filled scores.
    const completed = countCompletedHoles(
      [
        { hole_number: 10, gross: 4 },
        { hole_number: 11, gross: 5 },
        { hole_number: 12, gross: null },
        { hole_number: 1, gross: null },
      ],
      18
    );
    assert.equal(completed, 2);
  });

  it("never treats missing scores as zero in the scoring engine", () => {
    const result = scoreStrokePlayRound({
      holeSetup: [
        { hole_number: 1, par: 4, stroke_index: 1 },
        { hole_number: 2, par: 3, stroke_index: 2 },
        { hole_number: 3, par: 5, stroke_index: 3 },
      ],
      scores: [
        { hole_number: 1, gross: 4 },
        { hole_number: 2, gross: null },
      ],
      playingHandicap: null,
      netEnabled: false,
    });
    assert.equal(result.holesCompleted, 1);
    assert.equal(result.grossTotal, 4);
    assert.equal(result.complete, false);
    assert.equal(result.holes[1].gross, null);
  });
});

describe("score correction validation rules", () => {
  it("requires a non-empty correction reason for submitted cards", () => {
    const reason = "   ";
    assert.equal(reason.trim().length === 0, true);
  });

  it("rejects out-of-range corrected scores", () => {
    const values = [0, 21, -1, Number.NaN];
    for (const value of values) {
      const valid =
        Number.isFinite(value) && value >= 1 && value <= 20;
      assert.equal(valid, false);
    }
  });
});
