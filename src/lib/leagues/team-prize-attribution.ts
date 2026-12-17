/**
 * Fixed team prize attribution rule (not configurable):
 * The original permanent partnership / Team ID always owns the team prize.
 * Substitutes never receive a share. Display splits the team prize equally
 * among original partnership members (whole-dollar floor; remainder stays
 * with the team prize ledger entry — never double-counted as individual awards).
 */
import { splitTiedPrize, wholeDollarsFloor } from "@/lib/leagues/payouts-engine";

export type OriginalPartnershipMember = {
  golferId: string;
  displayName: string;
};

export type TeamPrizeMemberShare = {
  golferId: string;
  displayName: string;
  amountDollars: number;
};

export type TeamPrizeAttribution = {
  leagueTeamId: string;
  partnershipId: string | null;
  teamPrizeDollars: number;
  /** Display-only equal split among original members. Does not create extra pot deductions. */
  memberShares: TeamPrizeMemberShare[];
  /** Remainder after floor-split among members (stays in the single team prize amount). */
  memberSplitRemainderDollars: number;
  substituteNotes: string[];
};

/**
 * Attribute a team prize to the original partnership members only.
 * Substitutes are listed in notes for the results report but get $0.
 */
export function attributeTeamPrizeToOriginalPartnership(options: {
  leagueTeamId: string;
  partnershipId: string | null;
  teamPrizeDollars: number;
  originalMembers: OriginalPartnershipMember[];
  substituteLabels?: string[];
}): TeamPrizeAttribution {
  const teamPrize = wholeDollarsFloor(options.teamPrizeDollars);
  const members = options.originalMembers.filter((m) => m.golferId);
  const { each, remainder } = splitTiedPrize(
    teamPrize,
    Math.max(1, members.length)
  );
  const memberShares: TeamPrizeMemberShare[] =
    members.length === 0
      ? []
      : members.map((m) => ({
          golferId: m.golferId,
          displayName: m.displayName,
          amountDollars: each,
        }));

  return {
    leagueTeamId: options.leagueTeamId,
    partnershipId: options.partnershipId,
    teamPrizeDollars: teamPrize,
    memberShares,
    memberSplitRemainderDollars: members.length === 0 ? teamPrize : remainder,
    substituteNotes: (options.substituteLabels ?? []).filter(Boolean),
  };
}

/**
 * $40 team prize for Nick+Tony with Frank subbing → Nick $20, Tony $20, Frank $0.
 */
export function exampleNickTonyFrankAttribution(): TeamPrizeAttribution {
  return attributeTeamPrizeToOriginalPartnership({
    leagueTeamId: "team-nick-tony",
    partnershipId: "partnership-nick-tony",
    teamPrizeDollars: 40,
    originalMembers: [
      { golferId: "golfer-nick", displayName: "Nick" },
      { golferId: "golfer-tony", displayName: "Tony" },
    ],
    substituteLabels: ["Frank substituted for Tony"],
  });
}
