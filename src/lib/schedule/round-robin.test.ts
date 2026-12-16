import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildRoundRobinWeeks,
  generateSeasonMatchups,
} from "@/lib/schedule/round-robin";

describe("round robin generation", () => {
  it("builds a complete opponent rotation", () => {
    const weeks = buildRoundRobinWeeks(["1", "2", "3", "4"]);
    assert.equal(weeks.length, 3);
    for (const week of weeks) {
      const ids = week.flatMap(([a, b]) => (b ? [a, b] : [a]));
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(ids.length, 4);
    }
  });

  it("handles odd partnership counts with BYE", () => {
    const weeks = buildRoundRobinWeeks(["1", "2", "3"]);
    assert.ok(weeks.length >= 1);
    assert.ok(weeks.some((w) => w.some(([, b]) => b === null)));
  });

  it("generates a multi-cycle season and rotates tee slots", () => {
    const { matchups, warnings } = generateSeasonMatchups({
      partnershipIds: ["a", "b", "c", "d"],
      weekCount: 8,
      groupCapacity: 4,
    });
    assert.equal(warnings.length, 0);
    assert.ok(matchups.length > 0);
    const week0First = matchups.find(
      (m) => m.weekIndex === 0 && m.teeSlotIndex === 0
    );
    const week1First = matchups.find(
      (m) => m.weekIndex === 1 && m.teeSlotIndex === 0
    );
    assert.ok(week0First && week1First);
    // Tee-time rotation should change which matchup is first across weeks
    assert.notEqual(
      `${week0First.partnershipAId}-${week0First.partnershipBId}`,
      `${week1First.partnershipAId}-${week1First.partnershipBId}`
    );
  });

  it("requires at least two partnerships", () => {
    const { matchups, warnings } = generateSeasonMatchups({
      partnershipIds: ["only"],
      weekCount: 4,
      groupCapacity: 4,
    });
    assert.equal(matchups.length, 0);
    assert.ok(warnings.length > 0);
  });
});
