import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assignHandicapFlights,
  calculateFlightPayouts,
  splitTiedPrize,
  wholeDollarsFloor,
} from "@/lib/leagues/payouts-engine";

describe("whole-dollar payouts", () => {
  it("always floors to whole dollars", () => {
    assert.equal(wholeDollarsFloor(12.65), 12);
    assert.equal(wholeDollarsFloor(27.99), 27);
    assert.equal(wholeDollarsFloor(50), 50);
  });

  it("splits ties by flooring each share and retaining remainder", () => {
    const { each, remainder } = splitTiedPrize(50, 3);
    assert.equal(each, 16);
    assert.equal(remainder, 2);
  });

  it("builds approximately equal handicap flights", () => {
    const flights = assignHandicapFlights(
      [
        { id: "a", frozenHandicap: 2 },
        { id: "b", frozenHandicap: 4 },
        { id: "c", frozenHandicap: 8 },
        { id: "d", frozenHandicap: 10 },
        { id: "e", frozenHandicap: 14 },
      ],
      2
    );
    assert.equal(flights[0].golferIds.length, 3);
    assert.equal(flights[1].golferIds.length, 2);
    assert.deepEqual(flights[0].golferIds, ["a", "b", "c"]);
  });

  it("does not exceed weekly budget or remaining pot; keeps leftovers", () => {
    const flights = assignHandicapFlights(
      [
        { id: "a", frozenHandicap: 1 },
        { id: "b", frozenHandicap: 2 },
        { id: "c", frozenHandicap: 10 },
        { id: "d", frozenHandicap: 12 },
      ],
      2
    );
    const result = calculateFlightPayouts({
      seasonPotDollars: 4000,
      alreadyAwardedDollars: 0,
      weeklyBudgetDollars: 400,
      flights,
      placePrizes: [100, 50],
      flightResults: [
        { flightIndex: 0, orderedGroups: [["a"], ["b"]] },
        { flightIndex: 1, orderedGroups: [["c", "d"]] }, // tie for 1st of 100+50
      ],
    });
    // Flight0: 100 + 50; Flight1 tie on 100+50=150 → 75 each
    assert.equal(result.awardedDollars, 100 + 50 + 75 + 75);
    assert.equal(result.unallocatedDollars, 400 - result.awardedDollars);
    assert.equal(result.remainingPotDollars, 4000 - result.awardedDollars);
  });
});
