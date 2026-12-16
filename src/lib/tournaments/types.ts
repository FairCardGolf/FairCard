export const TOURNAMENT_STATUSES = [
  "draft",
  "upcoming",
  "active",
  "completed",
  "archived",
] as const;

export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export const TOURNAMENT_FORMATS = [
  "stroke_play",
  "match_play",
  "best_ball_2",
  "scramble_2",
  "scramble_3",
  "scramble_4",
  "stableford",
  "alternate_shot",
] as const;

export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];

/**
 * Formats with a verified calculation engine and automated tests.
 * Keep in sync with ENGINE_SUPPORTED_FORMATS in src/lib/scoring/index.ts.
 */
export const SUPPORTED_TOURNAMENT_FORMATS: TournamentFormat[] = [
  "stroke_play",
  "match_play",
  "best_ball_2",
  "scramble_2",
  "scramble_3",
  "scramble_4",
  "stableford",
  "alternate_shot",
];

export const FORMAT_LABELS: Record<TournamentFormat, string> = {
  stroke_play: "Individual stroke play",
  match_play: "Match play",
  best_ball_2: "Two-person best ball",
  scramble_2: "Two-person scramble",
  scramble_3: "Three-person scramble",
  scramble_4: "Four-person scramble",
  stableford: "Stableford",
  alternate_shot: "Alternate shot",
};

export const STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: "Draft",
  upcoming: "Upcoming",
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

export const COURSE_SIDES = ["front_nine", "back_nine", "full_course"] as const;
export type CourseSide = (typeof COURSE_SIDES)[number];

export const COMPETITION_TYPES = ["individual", "team"] as const;
export type CompetitionType = (typeof COMPETITION_TYPES)[number];

export const SCORING_BASES = ["gross", "net", "combined"] as const;
export type ScoringBasis = (typeof SCORING_BASES)[number];

export const START_STYLES = ["tee_times", "shotgun"] as const;
export type StartStyle = (typeof START_STYLES)[number];

export const PAIRING_MODES = ["manual", "automatic"] as const;
export type PairingMode = (typeof PAIRING_MODES)[number];

export const TEE_OPTIONS = [
  "championship",
  "blue",
  "white",
  "gold",
  "red",
  "forward",
] as const;
/** Built-in fallbacks plus clubhouse-configured tee names. */
export type TeeSelection = (typeof TEE_OPTIONS)[number] | (string & {});

export const ROUND_STATUSES = [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number];

export type TournamentRoundInput = {
  round_number: number;
  round_date: string;
  start_time: string;
  first_tee_time: string | null;
  tee_selection: TeeSelection | null;
  start_style: StartStyle | null;
  tee_interval_minutes: number | null;
  starting_hole: number | null;
  holes: 9 | 18 | null;
  /** Optional per-round ratings; null inherits tournament-level tee ratings */
  course_rating?: number | null;
  slope_rating?: number | null;
  tee_par?: number | null;
};

export type TournamentRound = TournamentRoundInput & {
  id: string;
  tournament_id: string;
  status: RoundStatus;
  groups_count_override: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type Tournament = {
  id: string;
  created_at: string;
  updated_at: string;
  manager_id: string;
  clubhouse_id: string | null;
  course_name: string;
  name: string;
  description: string;
  status: TournamentStatus;
  start_date: string;
  end_date: string | null;
  rounds_count: number;
  max_golfers: number;
  holes: 9 | 18;
  course_side: CourseSide;
  tee_selection: TeeSelection;
  competition_type: CompetitionType;
  team_size: number;
  tournament_format: TournamentFormat;
  scoring_basis: ScoringBasis;
  handicap_allowance_pct: number;
  start_style: StartStyle;
  first_tee_time: string;
  tee_interval_minutes: number;
  default_group_size: number;
  starting_hole: number;
  pairing_mode: PairingMode;
  skins_enabled: boolean;
  closest_to_pin_enabled: boolean;
  longest_drive_enabled: boolean;
  flights_enabled: boolean;
  payouts_enabled: boolean;
  join_code: string;
  handicaps_locked_at: string | null;
  started_at: string | null;
  finalized_at: string | null;
  archived_at: string | null;
  registered_golfers: number;
  scheduled_groups: number;
  course_rating?: number | null;
  slope_rating?: number | null;
  tee_par?: number | null;
  match_allow_ties?: boolean;
  rounds?: TournamentRound[];
};

export type TournamentInput = {
  name: string;
  description: string;
  status: Extract<TournamentStatus, "draft" | "upcoming" | "active">;
  start_date: string;
  end_date: string | null;
  rounds_count: number;
  max_golfers: number;
  holes: 9 | 18;
  course_side: CourseSide;
  tee_selection: TeeSelection;
  competition_type: CompetitionType;
  team_size: number;
  tournament_format: TournamentFormat;
  scoring_basis: ScoringBasis;
  handicap_allowance_pct: number;
  start_style: StartStyle;
  first_tee_time: string;
  tee_interval_minutes: number;
  default_group_size: number;
  starting_hole: number;
  pairing_mode: PairingMode;
  skins_enabled: boolean;
  closest_to_pin_enabled: boolean;
  longest_drive_enabled: boolean;
  flights_enabled: boolean;
  payouts_enabled: boolean;
  rounds: TournamentRoundInput[];
};

export type TournamentStats = {
  total: number;
  active: number;
  upcoming: number;
  completed: number;
};

export type TournamentListFilters = {
  query?: string;
  status?: TournamentStatus | "all";
  year?: number | "all";
  format?: TournamentFormat | "all";
};

export function isFormatSupported(format: TournamentFormat): boolean {
  return SUPPORTED_TOURNAMENT_FORMATS.includes(format);
}
