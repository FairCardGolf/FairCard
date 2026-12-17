/**
 * Weekly team payouts by combined net score (not match-play points).
 * Uses decimal payout handicaps: combined net = combined gross − combined HCP.
 */
import { splitTiedPrize, wholeDollarsFloor } from "@/lib/leagues/payouts-engine";

export type TeamPayoutEntry = {
  leagueTeamId: string;
  label: string;
  combinedGross: number;
  combinedHandicap: number;
  combinedNet: number;
};

export type TeamPayoutLine = {
  leagueTeamId: string;
  amountDollars: number;
  position: number;
};

/**
 * Rank teams by combined net (lower is better). Ties share places.
 */
export function rankTeamsByCombinedNet(
  teams: TeamPayoutEntry[]
): Array<{ position: number; teams: TeamPayoutEntry[] }> {
  const sorted = [...teams].sort(
    (a, b) =>
      a.combinedNet - b.combinedNet ||
      a.leagueTeamId.localeCompare(b.leagueTeamId)
  );
  const groups: Array<{ position: number; teams: TeamPayoutEntry[] }> = [];
  for (const team of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.teams[0].combinedNet === team.combinedNet) {
      last.teams.push(team);
    } else {
      const position = last
        ? last.position + last.teams.length
        : 1;
      groups.push({ position, teams: [team] });
    }
  }
  return groups;
}

export function calculateTeamPayouts(options: {
  teams: TeamPayoutEntry[];
  placePrizes: number[];
  weeklyBudgetDollars: number;
  remainingPotDollars: number;
}): {
  awardedDollars: number;
  unallocatedDollars: number;
  lines: TeamPayoutLine[];
} {
  const spendCap = Math.min(
    wholeDollarsFloor(options.weeklyBudgetDollars),
    wholeDollarsFloor(options.remainingPotDollars)
  );
  const ranked = rankTeamsByCombinedNet(options.teams);
  const lines: TeamPayoutLine[] = [];
  let awarded = 0;

  for (const group of ranked) {
    const places = group.teams.length;
    let prizePool = 0;
    for (let i = 0; i < places; i += 1) {
      prizePool += wholeDollarsFloor(
        options.placePrizes[group.position - 1 + i] ?? 0
      );
    }
    const { each } = splitTiedPrize(prizePool, places);
    for (const team of group.teams) {
      if (each <= 0) continue;
      if (awarded + each > spendCap) continue;
      lines.push({
        leagueTeamId: team.leagueTeamId,
        amountDollars: each,
        position: group.position,
      });
      awarded += each;
    }
  }

  return {
    awardedDollars: awarded,
    unallocatedDollars: Math.max(0, spendCap - awarded),
    lines,
  };
}

export function combinedTeamNet(options: {
  golferAGross: number;
  golferAHandicap: number;
  golferBGross: number;
  golferBHandicap: number;
}): { combinedGross: number; combinedHandicap: number; combinedNet: number } {
  const combinedGross = options.golferAGross + options.golferBGross;
  const combinedHandicap = options.golferAHandicap + options.golferBHandicap;
  return {
    combinedGross,
    combinedHandicap,
    combinedNet: combinedGross - combinedHandicap,
  };
}
