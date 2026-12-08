import type {
  CompetitionType,
  TournamentFormat,
} from "@/lib/tournaments/types";

/**
 * USGA Rules of Handicapping Appendix C — recommended allowances (percent).
 * Managers may override before a tournament begins.
 * Scramble team handicaps use multi-player percentage splits (see scrambleHandicapPercents).
 */
export const DEFAULT_ALLOWANCE_PCT: Record<TournamentFormat, number> = {
  stroke_play: 95,
  match_play: 100,
  best_ball_2: 85,
  scramble_2: 100, // team CH built from 35/15 split, then this allowance (usually 100)
  scramble_3: 100,
  scramble_4: 100,
  stableford: 95,
  alternate_shot: 50, // of combined course handicaps
};

/** Low-to-high course-handicap percentages for scramble team handicaps (Appendix C). */
export const SCRAMBLE_HANDICAP_PERCENTS: Record<
  "scramble_2" | "scramble_3" | "scramble_4",
  number[]
> = {
  scramble_2: [35, 15],
  scramble_3: [20, 15, 10],
  scramble_4: [20, 15, 10, 5],
};

export type FormatCompetitionDefaults = {
  competition_type: CompetitionType;
  team_size: number;
  handicap_allowance_pct: number;
  ranking: "lowest_score" | "highest_points" | "match_result";
  scores_count_for_individual_handicap: boolean;
  requires_teams: boolean;
};

export function getFormatCompetitionDefaults(
  format: TournamentFormat
): FormatCompetitionDefaults {
  switch (format) {
    case "stroke_play":
      return {
        competition_type: "individual",
        team_size: 1,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.stroke_play,
        ranking: "lowest_score",
        scores_count_for_individual_handicap: true,
        requires_teams: false,
      };
    case "match_play":
      return {
        competition_type: "individual",
        team_size: 1,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.match_play,
        ranking: "match_result",
        scores_count_for_individual_handicap: true,
        requires_teams: false,
      };
    case "best_ball_2":
      return {
        competition_type: "team",
        team_size: 2,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.best_ball_2,
        ranking: "lowest_score",
        scores_count_for_individual_handicap: true,
        requires_teams: true,
      };
    case "scramble_2":
      return {
        competition_type: "team",
        team_size: 2,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.scramble_2,
        ranking: "lowest_score",
        scores_count_for_individual_handicap: false,
        requires_teams: true,
      };
    case "scramble_3":
      return {
        competition_type: "team",
        team_size: 3,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.scramble_3,
        ranking: "lowest_score",
        scores_count_for_individual_handicap: false,
        requires_teams: true,
      };
    case "scramble_4":
      return {
        competition_type: "team",
        team_size: 4,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.scramble_4,
        ranking: "lowest_score",
        scores_count_for_individual_handicap: false,
        requires_teams: true,
      };
    case "stableford":
      return {
        competition_type: "individual",
        team_size: 1,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.stableford,
        ranking: "highest_points",
        scores_count_for_individual_handicap: true,
        requires_teams: false,
      };
    case "alternate_shot":
      return {
        competition_type: "team",
        team_size: 2,
        handicap_allowance_pct: DEFAULT_ALLOWANCE_PCT.alternate_shot,
        ranking: "lowest_score",
        scores_count_for_individual_handicap: false,
        requires_teams: true,
      };
  }
}

export function isTeamFormat(format: TournamentFormat): boolean {
  return getFormatCompetitionDefaults(format).requires_teams;
}

export function requiredTeamSize(format: TournamentFormat): number {
  return getFormatCompetitionDefaults(format).team_size;
}
