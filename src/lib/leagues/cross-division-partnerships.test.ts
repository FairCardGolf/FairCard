import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findCrossDivisionPartnershipConflicts,
  partnershipEligibleForDivision,
} from "@/lib/leagues/cross-division-partnerships";

describe("cross-division partnership conflicts", () => {
  it("detects members assigned to different divisions", () => {
    const conflicts = findCrossDivisionPartnershipConflicts({
      partnerships: [
        {
          partnershipId: "p1",
          partnershipName: "Smith / Jones",
          memberGolferIds: ["g1", "g2"],
        },
      ],
      memberships: [
        { golferId: "g1", divisionId: "d1" },
        { golferId: "g2", divisionId: "d2" },
      ],
    });
    assert.equal(conflicts.length, 1);
    assert.match(conflicts[0].message, /different divisions/i);
  });

  it("does not flag same-division or unassigned partners", () => {
    const conflicts = findCrossDivisionPartnershipConflicts({
      partnerships: [
        {
          partnershipId: "p1",
          partnershipName: "A / B",
          memberGolferIds: ["g1", "g2"],
        },
        {
          partnershipId: "p2",
          partnershipName: "C / D",
          memberGolferIds: ["g3", "g4"],
        },
      ],
      memberships: [
        { golferId: "g1", divisionId: "d1" },
        { golferId: "g2", divisionId: "d1" },
        { golferId: "g3", divisionId: null },
        { golferId: "g4", divisionId: null },
      ],
    });
    assert.equal(conflicts.length, 0);
  });

  it("blocks scheduling a partnership into the wrong division", () => {
    const result = partnershipEligibleForDivision({
      memberGolferIds: ["g1", "g2"],
      memberships: [
        { golferId: "g1", divisionId: "d1" },
        { golferId: "g2", divisionId: "d2" },
      ],
      divisionId: "d1",
    });
    assert.equal(result.ok, false);
  });

  it("allows scheduling when all assigned members match the division", () => {
    const result = partnershipEligibleForDivision({
      memberGolferIds: ["g1", "g2"],
      memberships: [
        { golferId: "g1", divisionId: "d1" },
        { golferId: "g2", divisionId: null },
      ],
      divisionId: "d1",
    });
    assert.equal(result.ok, true);
  });
});
