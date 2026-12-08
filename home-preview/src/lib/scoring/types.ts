export type HoleSetup = {
  hole_number: number;
  par: number;
  stroke_index: number;
};

export type HoleScoreInput = {
  hole_number: number;
  /** Gross strokes; null when picked up / not recorded for Stableford etc. */
  gross: number | null;
  /** Explicit concede for match play */
  conceded?: boolean;
  /** Picked up — no stroke total for handicap; Stableford may still award 0 */
  picked_up?: boolean;
};

export type StablefordPointsTable = {
  /** Relative to target (par by default): strokes_vs_target → points */
  double_bogey_or_worse: number;
  bogey: number;
  par: number;
  birdie: number;
  eagle: number;
  albatross: number;
  four_under: number;
};

export const DEFAULT_STABLEFORD_POINTS: StablefordPointsTable = {
  double_bogey_or_worse: 0,
  bogey: 1,
  par: 2,
  birdie: 3,
  eagle: 4,
  albatross: 5,
  four_under: 6,
};

export type MatchHoleResult = "win" | "loss" | "halve" | "conceded_win" | "conceded_loss" | "not_played";

export type MatchStatus =
  | { kind: "all_square" }
  | { kind: "up"; holes: number; leader: "a" | "b" }
  | { kind: "dormie"; leader: "a" | "b" }
  | {
      kind: "decided";
      winner: "a" | "b";
      /** e.g. 3 for "3 & 2" */
      up: number;
      /** holes remaining when decided */
      remaining: number;
      label: string;
    }
  | { kind: "tied_after_regulation" };

export type LeaderboardEntry = {
  id: string;
  name: string;
  teamId?: string | null;
  grossTotal: number | null;
  netTotal: number | null;
  pointsTotal: number | null;
  toPar: number | null;
  holesCompleted: number;
  holesInRound: number;
  thru: string;
  rank: number | null;
  tied: boolean;
  complete: boolean;
  matchLabel?: string | null;
};
