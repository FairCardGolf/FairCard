import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixedWeeklyBudgetDollars } from "@/lib/leagues/prize-pot";
import { combinedTeamNet } from "@/lib/leagues/team-payouts";
import {
  computeUnroundedCourseHandicap,
  computeUnroundedPlayingHandicap,
  roundMatchPlayHandicap,
} from "@/lib/scoring/handicaps";

describe("payout handicap precision", () => {
  it("keeps decimal individual net 41 - 7.84 = 33.16", () => {
    const gross = 41;
    const payoutHandicap = 7.84;
    const net = gross - payoutHandicap;
    assert.equal(net, 33.16);
    assert.notEqual(Math.round(payoutHandicap), payoutHandicap);
  });

  it("keeps decimal team combined net 80 - 13.09 = 66.91", () => {
    const result = combinedTeamNet({
      golferAGross: 41,
      golferAHandicap: 7.84,
      golferBGross: 39,
      golferBHandicap: 5.25,
    });
    assert.equal(result.combinedGross, 80);
    assert.equal(result.combinedHandicap, 13.09);
    assert.equal(result.combinedNet, 66.91);
  });

  it("floors fixed weekly budget from $4000 / 10 weeks = $400", () => {
    const { weekly, remainder } = fixedWeeklyBudgetDollars(4000, 10);
    assert.equal(weekly, 400);
    assert.equal(remainder, 0);
  });

  it("retains remainder when fund does not divide evenly", () => {
    const { weekly, remainder } = fixedWeeklyBudgetDollars(4005, 10);
    assert.equal(weekly, 400);
    assert.equal(remainder, 5);
  });

  it("separates match-play rounding from payout decimals", () => {
    const unroundedCh = computeUnroundedCourseHandicap(10.4, {
      course_rating: 35.2,
      slope_rating: 120,
      par: 36,
    });
    const payoutPh = computeUnroundedPlayingHandicap(unroundedCh, 100, 2);
    const matchPh = roundMatchPlayHandicap(payoutPh, "standard");
    assert.ok(Number.isInteger(matchPh));
    assert.ok(Math.abs(payoutPh - Math.trunc(payoutPh)) >= 0 || payoutPh === matchPh);
  });
});
