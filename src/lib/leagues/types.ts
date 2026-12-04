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
export type TeeSelection = (typeof TEE_OPTIONS)[number];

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
  status: EventStatus;
  participating_golfers: number;
  notes: string;
  created_at: string;
  updated_at: string;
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
  tee_selection: TeeSelection;
  competition_type: CompetitionType;
  scoring_format: ScoringFormat;
  scoring_basis: ScoringBasis;
  handicap_allowance_pct: number;
  skins_enabled: boolean;
  start_style: StartStyle;
  pairing_mode: PairingMode;
  default_group_size: number;
  archived_at: string | null;
  registered_players: number;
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
  tee_selection: TeeSelection;
  competition_type: CompetitionType;
  scoring_format: ScoringFormat;
  scoring_basis: ScoringBasis;
  handicap_allowance_pct: number;
  skins_enabled: boolean;
  start_style: StartStyle;
  pairing_mode: PairingMode;
  default_group_size: number;
  /** Optional per-event overrides keyed by week number when creating/updating */
  schedule_overrides?: Array<{
    week_number: number;
    event_date: string;
    start_time: string;
    holes: number;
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
