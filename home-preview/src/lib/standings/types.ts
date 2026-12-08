import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { TournamentMatchRow } from "@/lib/tournaments/matches";

export type StandingsTab = "leagues" | "tournaments";

export type ScoreBasisFilter = "gross" | "net" | "points" | "combined";

export type StandingsFreshness =
  | "live"
  | "provisional"
  | "awaiting_review"
  | "finalized";

export type StandingsSummary = {
  activeLeagues: number;
  activeTournaments: number;
  rankedGolfers: number;
  rankedTeams: number;
  generatedAt: string;
};

export type LeagueStandingsMeta = {
  id: string;
  name: string;
  seasonYear: number;
  scoringFormat: string;
  scoringBasis: string;
  status: string;
  currentWeek: number | null;
  totalWeeks: number;
  participantCount: number;
  /** Season-long points tables are not configured in FairCard yet. */
  seasonPointsSupported: false;
  seasonPointsLimitation: string;
  weeklyBoardSupported: boolean;
  matchPlayLimitation: string | null;
};

export type LeagueWeeklyRow = LeaderboardRow & {
  status: string;
  playingHandicap: number | null;
  scorecardId: string | null;
  reviewHref: string;
};

export type LeagueWeekBoard = {
  leagueId: string;
  eventId: string;
  weekNumber: number;
  eventDate: string;
  eventStatus: string;
  freshness: StandingsFreshness;
  basis: ScoreBasisFilter;
  rows: LeagueWeeklyRow[];
  limitation: string | null;
};

export type TournamentBoardMeta = {
  id: string;
  name: string;
  format: string;
  scoringBasis: string;
  status: string;
  startDate: string;
  endDate: string;
  currentRound: number | null;
  totalRounds: number;
  registeredGolfers: number;
  registeredTeams: number;
  finalized: boolean;
  netAvailable: boolean;
  netLimitation: string | null;
};

export type TournamentStandingsBoard = {
  meta: TournamentBoardMeta;
  basis: ScoreBasisFilter;
  freshness: StandingsFreshness;
  rows: LeaderboardRow[];
  matches: TournamentMatchRow[];
  divisionId: string | null;
  divisions: Array<{ id: string; name: string }>;
};

export type StandingsBundle = {
  summary: StandingsSummary;
  clubhouse: { id: string; name: string };
  leagues: Array<{
    id: string;
    name: string;
    seasonYear: number;
    status: string;
  }>;
  tournaments: Array<{
    id: string;
    name: string;
    status: string;
    format: string;
  }>;
  seasons: number[];
};
