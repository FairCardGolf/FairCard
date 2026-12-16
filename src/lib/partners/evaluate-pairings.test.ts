import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePartnerPairings } from "@/lib/partners/evaluate-pairings";
import type { Partnership } from "@/lib/partners/types";

function p(
  id: string,
  name: string,
  golfers: Array<[string, string, string]>
): Partnership {
  return {
    id,
    clubhouse_id: "club",
    name,
    status: "active",
    member_key: golfers.map((g) => g[0]).sort().join(","),
    created_at: "",
    updated_at: "",
    archived_at: null,
    archived_reason: null,
    golfers: golfers.map(([id, first, last]) => ({
      id,
      first_name: first,
      last_name: last,
    })),
  };
}

test("overlapping partnerships block scheduling with a clear conflict message", () => {
  const a = p("p1", "A / B", [
    ["g1", "Ann", "Adams"],
    ["g2", "Bob", "Baker"],
  ]);
  const b = p("p2", "B / C", [
    ["g2", "Bob", "Baker"],
    ["g3", "Cara", "Clark"],
  ]);
  const result = evaluatePartnerPairings({
    partnerships: [a, b],
    enrolledGolferIds: ["g1", "g2", "g3"],
    maxGroupSize: 4,
  });
  assert.equal(result.ok, false);
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].golferId, "g2");
  assert.match(result.message ?? "", /Overlapping partnerships/i);
  assert.equal(result.groups.length, 0);
});

test("partnerships larger than playing-group capacity warn clearly", () => {
  const big = p("p5", "Five players", [
    ["g1", "A", "One"],
    ["g2", "B", "Two"],
    ["g3", "C", "Three"],
    ["g4", "D", "Four"],
    ["g5", "E", "Five"],
  ]);
  const result = evaluatePartnerPairings({
    partnerships: [big],
    enrolledGolferIds: ["g1", "g2", "g3", "g4", "g5"],
    maxGroupSize: 4,
  });
  assert.equal(result.ok, false);
  assert.equal(result.capacityIssues.length, 1);
  assert.equal(result.capacityIssues[0].memberCount, 5);
  assert.equal(result.capacityIssues[0].maxGroupSize, 4);
  assert.match(result.message ?? "", /playing-group size/i);
});

test("unenrolled partnership golfers are not scheduled", () => {
  const duo = p("p1", "A / B", [
    ["g1", "Ann", "Adams"],
    ["g2", "Bob", "Baker"],
    ["g9", "Zoe", "Outside"],
  ]);
  const result = evaluatePartnerPairings({
    partnerships: [duo],
    enrolledGolferIds: ["g1", "g2", "g3"],
    maxGroupSize: 4,
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.groups[0].golferIds, ["g1", "g2"]);
  assert.ok(!result.groups[0].golferIds.includes("g9"));
  assert.ok(result.unassignedGolferIds.includes("g3"));
});

test("partnership with fewer than two enrolled members is skipped", () => {
  const duo = p("p1", "A / Out", [
    ["g1", "Ann", "Adams"],
    ["g9", "Zoe", "Outside"],
  ]);
  const result = evaluatePartnerPairings({
    partnerships: [duo],
    enrolledGolferIds: ["g1", "g2"],
    maxGroupSize: 4,
  });
  assert.equal(result.ok, true);
  assert.equal(result.groups.length, 0);
  assert.deepEqual(result.unassignedGolferIds.sort(), ["g1", "g2"]);
});

test("no duplicate golfer ids across successful groups", () => {
  const a = p("p1", "A / B", [
    ["g1", "Ann", "Adams"],
    ["g2", "Bob", "Baker"],
  ]);
  const b = p("p2", "C / D", [
    ["g3", "Cara", "Clark"],
    ["g4", "Dan", "Davis"],
  ]);
  const result = evaluatePartnerPairings({
    partnerships: [a, b],
    enrolledGolferIds: ["g1", "g2", "g3", "g4", "g5"],
    maxGroupSize: 4,
  });
  assert.equal(result.ok, true);
  const ids = result.groups.flatMap((g) => g.golferIds);
  assert.equal(ids.length, new Set(ids).size);
});
