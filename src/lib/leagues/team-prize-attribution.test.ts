import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  attributeTeamPrizeToOriginalPartnership,
  exampleNickTonyFrankAttribution,
} from "@/lib/leagues/team-prize-attribution";

describe("team prize attribution", () => {
  it("gives $40 to Nick/Tony partnership; Frank (sub) gets nothing; $20/$20 display split", () => {
    const result = exampleNickTonyFrankAttribution();
    assert.equal(result.teamPrizeDollars, 40);
    assert.equal(result.memberShares.length, 2);
    assert.equal(result.memberShares[0].amountDollars, 20);
    assert.equal(result.memberShares[1].amountDollars, 20);
    assert.ok(result.substituteNotes.some((n) => /Frank/i.test(n)));
    const ids = result.memberShares.map((s) => s.golferId);
    assert.ok(ids.includes("golfer-nick"));
    assert.ok(ids.includes("golfer-tony"));
    assert.ok(!ids.includes("golfer-frank"));
  });

  it("never awards display shares to substitutes", () => {
    const result = attributeTeamPrizeToOriginalPartnership({
      leagueTeamId: "t1",
      partnershipId: "p1",
      teamPrizeDollars: 40,
      originalMembers: [
        { golferId: "a", displayName: "A" },
        { golferId: "b", displayName: "B" },
      ],
      substituteLabels: ["Guest X substituted for B"],
    });
    assert.equal(
      result.memberShares.reduce((s, m) => s + m.amountDollars, 0) +
        result.memberSplitRemainderDollars,
      40
    );
    assert.equal(result.memberShares.every((m) => m.golferId !== "guest-x"), true);
  });

  it("does not double-count: member shares sum to at most the single team prize", () => {
    const result = attributeTeamPrizeToOriginalPartnership({
      leagueTeamId: "t1",
      partnershipId: "p1",
      teamPrizeDollars: 25,
      originalMembers: [
        { golferId: "a", displayName: "A" },
        { golferId: "b", displayName: "B" },
      ],
    });
    const shareSum = result.memberShares.reduce(
      (s, m) => s + m.amountDollars,
      0
    );
    assert.equal(shareSum + result.memberSplitRemainderDollars, 25);
    assert.ok(shareSum <= 25);
  });
});
