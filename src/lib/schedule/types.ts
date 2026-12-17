export type MatchupSide = "a" | "b";

export type ScheduleParticipant = {
  id: string;
  matchup_id: string;
  league_event_id: string;
  side: MatchupSide;
  partnership_id: string | null;
  original_golfer_id: string | null;
  actual_golfer_id: string | null;
  guest_golfer_id: string | null;
  is_substitute: boolean;
  replaced_golfer_id: string | null;
  handicap_snapshot: number | null;
  first_name: string;
  last_name: string;
};

export type ScheduleMatchup = {
  id: string;
  league_id: string;
  league_event_id: string;
  pairing_id: string | null;
  session_index: number;
  slot_index: number;
  tee_time: string | null;
  partnership_a_id: string | null;
  partnership_b_id: string | null;
  /** Optional division scope when parent league uses divisions. */
  division_id: string | null;
  team_a_id: string | null;
  team_b_id: string | null;
  is_bye: boolean;
  label: string | null;
  participants: ScheduleParticipant[];
};

export type LeagueTeamNumber = {
  partnership_id: string;
  /** Permanent league team identity when present. */
  league_team_id: string | null;
  team_number: number;
  partnership_name: string;
  members: Array<{ id: string; first_name: string; last_name: string }>;
  /** Division assignment when parent league uses divisions. */
  division_id: string | null;
};

export type SeasonGenerationPreview = {
  ok: true;
  eligibleWeeks: number;
  weeksToGenerate: number;
  teams: number;
  matchupCount: number;
  skippedProtectedWeeks: number;
  warnings: string[];
  sampleLabels: string[];
  conflicts: string[];
  teamRows: LeagueTeamNumber[];
} | {
  ok: false;
  message: string;
  conflicts?: string[];
};

export type WeekScheduleView = {
  event_id: string;
  week_number: number;
  event_date: string;
  start_time: string;
  holes: number;
  course_side: "front_nine" | "back_nine" | "full_course";
  status: string;
  competition_phase?: string | null;
  started_at?: string | null;
  finalized_at?: string | null;
  scorecard_count?: number;
  /** Optimistic concurrency token for atomic Schedule saves. */
  schedule_revision: number;
  matchups: ScheduleMatchup[];
};

export type FullSeasonGridCell = {
  event_id: string;
  matchup_id: string | null;
  tee_time: string;
  label: string; // e.g. "1-10" or "3-BYE"
  /** Present when the league uses divisions; used to filter the season grid. */
  division_id?: string | null;
};

export type WeekSettingsApplyScope = "this" | "following" | "all";

export type FullSeasonScheduleView = {
  clubhouse_name: string;
  league_name: string;
  season_year: number;
  schedule_notes: string;
  tee_times: string[];
  weeks: Array<{
    event_id: string;
    week_number: number;
    event_date: string;
    cells: FullSeasonGridCell[];
  }>;
  teams: LeagueTeamNumber[];
};

export type BulkApplyScope = "this" | "following" | "all";
