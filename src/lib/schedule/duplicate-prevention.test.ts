import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findOverlappingPartnershipGolfers,
  validateWeekSchedule,
  type ScheduleMatchupInput,
} from "@/lib/schedule/duplicate-prevention";

function matchup(
  partial: Partial<ScheduleMatchupInput> & { id: string; teeTime: string }
): ScheduleMatchupInput {
  return {
    partnershipAId: "pa",
    partnershipBId: "pb",
    participants: [],
    capacity: 4,
    ...partial,
  };
}

describe("duplicate golfer prevention", () => {
  it("rejects a golfer in two tee times", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        participants: [
          { golferId: "g1", partnershipId: "pa", side: "a" },
          { golferId: "g2", partnershipId: "pa", side: "a" },
          { golferId: "g3", partnershipId: "pb", side: "b" },
          { golferId: "g4", partnershipId: "pb", side: "b" },
        ],
      }),
      matchup({
        id: "m2",
        teeTime: "17:07",
        partnershipAId: "pc",
        partnershipBId: "pd",
        participants: [
          { golferId: "g1", partnershipId: "pc", side: "a" },
          { golferId: "g5", partnershipId: "pc", side: "a" },
          { golferId: "g6", partnershipId: "pd", side: "b" },
          { golferId: "g7", partnershipId: "pd", side: "b" },
        ],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "duplicate_golfer"));
  });

  it("rejects partnership scheduled twice", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        partnershipAId: "pa",
        partnershipBId: "pb",
        participants: [],
      }),
      matchup({
        id: "m2",
        teeTime: "17:07",
        partnershipAId: "pa",
        partnershipBId: "pc",
        participants: [],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "duplicate_partnership"));
  });

  it("rejects partnership vs itself", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        partnershipAId: "pa",
        partnershipBId: "pa",
        participants: [],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "self_matchup"));
  });

  it("rejects second substitute in same partnership/week", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        participants: [
          {
            golferId: "sub1",
            partnershipId: "pa",
            side: "a",
            isSubstitute: true,
            replacesGolferId: "orig1",
          },
          {
            golferId: "sub2",
            partnershipId: "pa",
            side: "a",
            isSubstitute: true,
            replacesGolferId: "orig2",
          },
        ],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "second_substitute"));
  });

  it("rejects self-substitute", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        participants: [
          {
            golferId: "g1",
            partnershipId: "pa",
            side: "a",
            isSubstitute: true,
            replacesGolferId: "g1",
          },
        ],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "self_substitute"));
  });

  it("rejects capacity overflow", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        capacity: 4,
        participants: [
          { golferId: "g1", side: "a" },
          { golferId: "g2", side: "a" },
          { golferId: "g3", side: "b" },
          { golferId: "g4", side: "b" },
          { golferId: "g5", side: "b" },
        ],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "capacity_exceeded"));
  });

  it("rejects duplicate guests", () => {
    const conflicts = validateWeekSchedule([
      matchup({
        id: "m1",
        teeTime: "17:00",
        participants: [{ guestId: "guest1", side: "a", isSubstitute: true }],
      }),
      matchup({
        id: "m2",
        teeTime: "17:07",
        partnershipAId: "pc",
        partnershipBId: "pd",
        participants: [{ guestId: "guest1", side: "a", isSubstitute: true }],
      }),
    ]);
    assert.ok(conflicts.some((c) => c.code === "duplicate_guest"));
  });

  it("detects overlapping partnership membership", () => {
    const overlaps = findOverlappingPartnershipGolfers(
      new Map([
        ["p1", ["g1", "g2"]],
        ["p2", ["g1", "g3"]],
      ])
    );
    assert.equal(overlaps.length, 1);
    assert.equal(overlaps[0].golferId, "g1");
  });
});
