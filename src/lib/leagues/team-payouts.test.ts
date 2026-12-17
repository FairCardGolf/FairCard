import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateTeamPayouts,
  combinedTeamNet,
  rankTeamsByCombinedNet,
} from "@/lib/leagues/team-payouts";

describe("team payouts", () => {
  it("uses decimal combined net (66.91 example)", () => {
    const result = combinedTeamNet({
      golferAGross: 41,
      golferAHandicap: 7.84,
      golferBGross: 39,
      golferBHandicap: 5.25,
    });
    assert.equal(result.combinedGross, 80);
    assert.equal(result.combinedHandicap, 13.09);
    assert.equal(Number(result.combinedNet.toFixed(2)), 66.91);
  });

  it("ranks by combined net and splits ties with floor", () => {
    const ranked = rankTeamsByCombinedNet([
      {
        leagueTeamId: "t1",
        label: "A",
        combinedGross: 80,
        combinedHandicap: 13,
        combinedNet: 67,
      },
      {
        leagueTeamId: "t2",
        label: "B",
        combinedGross: 78,
        combinedHandicap: 11,
        combinedNet: 67,
      },
      {
        leagueTeamId: "t3",
        label: "C",
        combinedGross: 82,
        combinedHandicap: 10,
        combinedNet: 72,
      },
    ]);
    assert.equal(ranked[0].teams.length, 2);
    assert.equal(ranked[0].position, 1);

    const payout = calculateTeamPayouts({
      teams: ranked.flatMap((g) => g.teams),
      placePrizes: [100, 50, 25],
      weeklyBudgetDollars: 400,
      remainingPotDollars: 4000,
    });
    // Two-way tie for 1st: split 100+50 = 150 → $75 each
    assert.equal(payout.lines.length, 3);
    assert.equal(payout.lines[0].amountDollars, 75);
    assert.equal(payout.lines[1].amountDollars, 75);
  });
});
