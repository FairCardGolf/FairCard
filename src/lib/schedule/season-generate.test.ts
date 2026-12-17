import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateSeasonMatchups } from "@/lib/schedule/round-robin";

describe("season generation expectations", () => {
  it("produces 48 matchups for 6 teams across 16 weeks", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const { matchups, warnings } = generateSeasonMatchups({
      partnershipIds: ids,
      weekCount: 16,
      groupCapacity: 4,
      playersPerPartnership: 2,
    });
    assert.equal(warnings.length, 0);
    assert.equal(matchups.length, 48);
    for (let week = 0; week < 16; week += 1) {
      const weekRows = matchups.filter((m) => m.weekIndex === week);
      assert.equal(weekRows.length, 3);
    }
  });

  it("produces 54 matchups for 6 teams across 18 weeks", () => {
    const { matchups } = generateSeasonMatchups({
      partnershipIds: ["a", "b", "c", "d", "e", "f"],
      weekCount: 18,
      groupCapacity: 4,
      playersPerPartnership: 2,
    });
    assert.equal(matchups.length, 54);
  });
});
