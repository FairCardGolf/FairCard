import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectEligibleFlightGolfers } from "@/lib/leagues/flight-eligibility";

describe("flight eligibility", () => {
  const enrolled = new Set(["g1", "g2", "g3"]);

  it("includes enrolled golfers once across divisions", () => {
    const eligible = selectEligibleFlightGolfers({
      enrolledGolferIds: enrolled,
      participants: [
        {
          actualGolferId: "g1",
          guestGolferId: null,
          isSubstitute: false,
          replacedGolferId: null,
          divisionId: "d1",
          frozenHandicap: 8,
        },
        {
          actualGolferId: "g1",
          guestGolferId: null,
          isSubstitute: false,
          replacedGolferId: null,
          divisionId: "d2",
          frozenHandicap: 8,
        },
      ],
    });
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].golferId, "g1");
  });

  it("includes enrolled registered substitutes once", () => {
    const eligible = selectEligibleFlightGolfers({
      enrolledGolferIds: enrolled,
      participants: [
        {
          actualGolferId: "g3",
          guestGolferId: null,
          isSubstitute: true,
          replacedGolferId: "g2",
          divisionId: "d1",
          frozenHandicap: 12,
        },
      ],
    });
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].golferId, "g3");
    assert.equal(eligible[0].isSubstitute, true);
  });

  it("excludes unenrolled registered subs and guests by default", () => {
    const eligible = selectEligibleFlightGolfers({
      enrolledGolferIds: enrolled,
      participants: [
        {
          actualGolferId: "outsider",
          guestGolferId: null,
          isSubstitute: true,
          replacedGolferId: "g1",
          divisionId: "d1",
          frozenHandicap: 5,
        },
        {
          actualGolferId: null,
          guestGolferId: "guest1",
          isSubstitute: true,
          replacedGolferId: "g2",
          divisionId: "d1",
          frozenHandicap: 10,
        },
      ],
    });
    assert.equal(eligible.length, 0);
  });

  it("can include unenrolled registered subs when configured", () => {
    const eligible = selectEligibleFlightGolfers({
      enrolledGolferIds: enrolled,
      settings: { include_unenrolled_registered_subs: true },
      participants: [
        {
          actualGolferId: "outsider",
          guestGolferId: null,
          isSubstitute: true,
          replacedGolferId: "g1",
          divisionId: "d1",
          frozenHandicap: 5,
        },
      ],
    });
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].golferId, "outsider");
  });
});
