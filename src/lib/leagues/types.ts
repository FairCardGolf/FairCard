export const LEAGUE_STATUSES = [
  "draft",
  "upcoming",
  "active",
  "completed",
  "archived",
] as const;

export type LeagueStatus = (typeof LEAGUE_STATUSES)[number];

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export const COURSE_SIDES = ["front_nine", "back_nine", "full_course"] as const;
export type CourseSide = (typeof COURSE_SIDES)[number];

/** How the season assigns Front/Back/18 — see course-sides.ts. */
export const COURSE_SIDE_MODES = ["static", "alternate"] as const;
export type CourseSideMode = (typeof COURSE_SIDE_MODES)[number];

export const COMPETITION_TYPES = ["individual", "team"] as const;
export type CompetitionType = (typeof COMPETITION_TYPES)[number];

export const SCORING_FORMATS = [
  "stroke_play",
  "match_play",
  "points",
] as const;
export type ScoringFormat = (typeof SCORING_FORMATS)[number];

export const SCORING_BASES = ["gross", "net"] as const;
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

export const EVENT_STATUSES = [
  "scheduled",
  "postponed",
  "cancelled",
  "completed",
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export type LeagueEvent = {
  id: string;
  league_id: string;
  week_number: number;
  event_date: string;
  start_time: string;
  holes: number;
  /** Played side for this week (may override league alternate pattern). */
  course_side: CourseSide;
  status: EventStatus;
  participating_golfers: number;
  notes: string;
  first_tee_time: string | null;
  tee_interval_minutes: number | null;
  groups_count_override: number | null;
  /** Competition lifecycle when present (from handicap engine columns). */
  competition_phase?: string | null;
  started_at?: string | null;
  finalized_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type PairingStatus = "draft" | "published";

export type LeaguePairingPlayer = {
  id: string;
  pairing_id: string;
  league_event_id: string;
  player_id: string | null;
  team_slot: number | null;
  display_name: string | null;
  partnership_id?: string | null;
  partnership_snapshot_id?: string | null;
};

export type LeaguePairing = {
  id: string;
  league_event_id: string;
  group_number: number;
  starting_hole: number | null;
  tee_time: string | null;
  published_at: string | null;
  status: PairingStatus;
  label: string | null;
  updated_at: string;
  created_at: string;
  players: LeaguePairingPlayer[];
};

export type League = {
  id: string;
  created_at: string;
  updated_at: string;
  manager_id: string;
  course_name: string;
  name: string;
  description: string;
  season_year: number;
  status: LeagueStatus;
  start_date: string;
  end_date: string | null;
  scheduled_weeks: number;
  recurring_day: Weekday;
  default_start_time: string;
  holes: number;
  course_side: CourseSide;
  course_side_mode: CourseSideMode;
  alternate_start_side: "front_nine" | "back_nine" | null;
  tee_selection: TeeSelection;
  competition_type: CompetitionType;
  scoring_format: ScoringFormat;
  scoring_basis: ScoringBasis;
  handicap_allowance_pct: number;
  skins_enabled: boolean;
  start_style: StartStyle;
  pairing_mode: PairingMode;
  default_group_size: number;
  join_code: string;
  tee_interval_minutes: number;
  players_per_team: number;
  groups_count_override: number | null;
  starting_hole: number;
  archived_at: string | null;
  registered_players: number;
  /** Permanent clubhouse UUID — used for authorization, never course name. */
  clubhouse_id: string | null;
  /** Optional notes/rules printed on the full-season schedule. */
  schedule_notes: string;
  /** When true, optional divisions are available under this parent league. */
  divisions_enabled: boolean;
  events?: LeagueEvent[];
};

export type LeagueInput = {
  name: string;
  description: string;
  season_year: number;
  status: Extract<LeagueStatus, "draft" | "upcoming" | "active">;
  start_date: string;
  end_date: string | null;
  scheduled_weeks: number;
  recurring_day: Weekday;
  default_start_time: string;
  holes: 9 | 18;
  course_side: CourseSide;
  course_side_mode?: CourseSideMode;
  alternate_start_side?: "front_nine" | "back_nine" | null;
  tee_selection: TeeSelection;
  competition_type: CompetitionType;
  scoring_format: ScoringFormat;
  scoring_basis: ScoringBasis;
  handicap_allowance_pct: number;
  skins_enabled: boolean;
  start_style: StartStyle;
  pairing_mode: PairingMode;
  default_group_size: number;
  tee_interval_minutes: number;
  players_per_team: number;
  groups_count_override: number | null;
  starting_hole: number;
  /** Optional per-event overrides keyed by week number when creating/updating */
  schedule_overrides?: Array<{
    week_number: number;
    event_date: string;
    start_time: string;
    holes: number;
    course_side?: CourseSide;
    status?: EventStatus;
    notes?: string;
  }>;
};

export type LeagueListFilters = {
  query?: string;
  season?: number | "all";
  status?: LeagueStatus | "all";
};

export type LeagueStats = {
  total: number;
  active: number;
  upcoming: number;
  uniquePlayers: number;
};

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

export const STATUS_LABELS: Record<LeagueStatus, string> = {
  draft: "Draft",
  upcoming: "Upcoming",
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

export const COURSE_SIDE_LABELS: Record<CourseSide, string> = {
  front_nine: "Front nine",
  back_nine: "Back nine",
  full_course: "Full course",
};

export const SCORING_FORMAT_LABELS: Record<ScoringFormat, string> = {
  stroke_play: "Stroke play",
  match_play: "Match play",
  points: "Points-based",
};

/** Competition settings that are stored but not yet calculated live. */
export const NON_OPERATIONAL_COMPETITION_NOTES = [
  "Stroke / match / points standings are not calculated yet.",
  "Gross vs net and handicap allowance are saved for later scoring rules.",
  "Skins competition is a setting only — payouts are not automated yet.",
] as const;
