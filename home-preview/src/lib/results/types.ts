import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { TournamentMatchRow } from "@/lib/tournaments/matches";
import type { LeagueWeeklyRow } from "@/lib/standings/types";

export type ResultsTab = "all" | "leagues" | "tournaments" | "seasons";

export type ResultsSummary = {
  completedLeagueRounds: number;
  completedTournaments: number;
  recordedScorecards: number;
  completedLeagueSeasons: number;
  generatedAt: string;
};

export type ResultCompetitionKind = "league_week" | "tournament" | "season";

export type ResultListItem = {
  id: string;
  kind: ResultCompetitionKind;
  name: string;
  designation: "League" | "Tournament" | "Season";
  completedDate: string | null;
  formatLabel: string;
  participantCount: number;
  participantLabel: string;
  weekOrRoundsLabel: string | null;
  winnerName: string | null;
  winningScoreLabel: string | null;
  finalizationStatus: string;
  leagueId?: string;
  eventId?: string;
  tournamentId?: string;
  seasonYear?: number;
  competitionType: "individual" | "team" | "mixed" | "unknown";
  scoringBasis: string;
  formatKey: string;
};

export type ResultsFilterOptions = {
  years: number[];
  leagues: Array<{ id: string; name: string; seasonYear: number }>;
  tournaments: Array<{ id: string; name: string; year: string }>;
  formats: Array<{ value: string; label: string }>;
};

export type ResultsBundle = {
  clubhouse: { id: string; name: string; logoUrl: string | null };
  summary: ResultsSummary;
  filters: ResultsFilterOptions;
  items: ResultListItem[];
  limitations: string[];
};

export type LeagueWeekResultDetail = {
  kind: "league_week";
  leagueId: string;
  leagueName: string;
  seasonYear: number;
  eventId: string;
  weekNumber: number;
  eventDate: string;
  eventStatus: string;
  formatLabel: string;
  scoringBasis: string;
  rows: LeagueWeeklyRow[];
  limitation: string | null;
  seasonPointsSupported: false;
  seasonPointsLimitation: string;
  skinsAvailable: false;
  skinsLimitation: string;
  payoutsAvailable: false;
  payoutsLimitation: string;
  correctionsBlocked: true;
  correctionsLimitation: string;
  versionNumber: number | null;
  scorecardCount: number;
};

export type TournamentResultDetail = {
  kind: "tournament";
  tournamentId: string;
  name: string;
  formatLabel: string;
  formatKey: string;
  scoringBasis: string;
  startDate: string;
  endDate: string;
  finalizedAt: string | null;
  currentRound: number | null;
  totalRounds: number;
  rows: LeaderboardRow[];
  matches: TournamentMatchRow[];
  divisions: Array<{ id: string; name: string }>;
  netAvailable: boolean;
  netLimitation: string | null;
  skinsAvailable: false;
  skinsLimitation: string;
  payoutsAvailable: false;
  payoutsLimitation: string;
  correctionsBlocked: true;
  correctionsLimitation: string;
  versionNumber: number | null;
  scorecardCount: number;
};

export type SeasonResultDetail = {
  kind: "season";
  leagueId: string;
  leagueName: string;
  seasonYear: number;
  startDate: string;
  endDate: string | null;
  completedWeeks: number;
  totalWeeks: number;
  participatingGolfers: number;
  weeks: Array<{
    id: string;
    weekNumber: number;
    eventDate: string;
    status: string;
    scorecardCount: number;
  }>;
  seasonPointsSupported: false;
  seasonPointsLimitation: string;
  championName: null;
  championLimitation: string;
};

export type ResultDetail =
  | LeagueWeekResultDetail
  | TournamentResultDetail
  | SeasonResultDetail;
