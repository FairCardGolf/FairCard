import {
  countScheduledOccurrences,
  MAX_SCHEDULED_WEEKS,
} from "@/lib/leagues/schedule";
import {
  COMPETITION_TYPES,
  COURSE_SIDE_MODES,
  COURSE_SIDES,
  PAIRING_MODES,
  SCORING_BASES,
  SCORING_FORMATS,
  START_STYLES,
  WEEKDAYS,
  type CourseSideMode,
  type LeagueInput,
} from "@/lib/leagues/types";

export type FieldErrors = Partial<Record<keyof LeagueInput | "form", string>>;

export function validateLeagueInput(
  raw: Partial<LeagueInput>,
  options?: {
    requireActiveFields?: boolean;
    /** Create always requires end date; edit requires it when season dates change. */
    requireEndDate?: boolean;
  }
): { ok: true; data: LeagueInput } | { ok: false; fieldErrors: FieldErrors } {
  const fieldErrors: FieldErrors = {};
  const requireActive = options?.requireActiveFields ?? raw.status !== "draft";
  const requireEndDate = options?.requireEndDate ?? true;

  const name = (raw.name ?? "").trim();
  if (!name) fieldErrors.name = "League name is required.";
  else if (name.length > 80) fieldErrors.name = "Keep the name under 80 characters.";

  const description = (raw.description ?? "").trim();
  if (description.length > 500) {
    fieldErrors.description = "Keep the description under 500 characters.";
  }

  const season_year = Number(raw.season_year);
  if (!Number.isInteger(season_year) || season_year < 2020 || season_year > 2100) {
    fieldErrors.season_year = "Enter a valid season year.";
  }

  const start_date = (raw.start_date ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date)) {
    fieldErrors.start_date = "Start date is required.";
  }

  let end_date: string | null =
    raw.end_date && String(raw.end_date).trim()
      ? String(raw.end_date).trim()
      : null;
  if (requireEndDate && !end_date) {
    fieldErrors.end_date = "End date is required.";
  }
  if (end_date && !/^\d{4}-\d{2}-\d{2}$/.test(end_date)) {
    fieldErrors.end_date = "End date must be a valid date.";
  }
  if (end_date && start_date && end_date < start_date) {
    fieldErrors.end_date = "End date must be on or after the start date.";
  }

  const recurring_day = raw.recurring_day;
  if (!recurring_day || !WEEKDAYS.includes(recurring_day)) {
    fieldErrors.recurring_day = "Choose a day of the week.";
  }

  let scheduled_weeks = Number(raw.scheduled_weeks);
  if (
    end_date &&
    start_date &&
    /^\d{4}-\d{2}-\d{2}$/.test(start_date) &&
    /^\d{4}-\d{2}-\d{2}$/.test(end_date) &&
    recurring_day &&
    WEEKDAYS.includes(recurring_day)
  ) {
    scheduled_weeks = countScheduledOccurrences({
      startDate: start_date,
      endDate: end_date,
      recurringDay: recurring_day,
      maxWeeks: MAX_SCHEDULED_WEEKS,
    });
    if (scheduled_weeks < 1) {
      fieldErrors.scheduled_weeks =
        "No scheduled nights fall on the selected day between these dates.";
    } else if (scheduled_weeks > MAX_SCHEDULED_WEEKS) {
      fieldErrors.scheduled_weeks = `Scheduled weeks cannot exceed ${MAX_SCHEDULED_WEEKS}.`;
    }
  } else if (
    !Number.isInteger(scheduled_weeks) ||
    scheduled_weeks < 1 ||
    scheduled_weeks > MAX_SCHEDULED_WEEKS
  ) {
    fieldErrors.scheduled_weeks = `Scheduled weeks must be between 1 and ${MAX_SCHEDULED_WEEKS}.`;
  }

  const default_start_time = (raw.default_start_time ?? "").trim();
  if (!/^\d{2}:\d{2}$/.test(default_start_time)) {
    fieldErrors.default_start_time = "Starting time is required.";
  }

  const holes = Number(raw.holes);
  if (holes !== 9 && holes !== 18) {
    fieldErrors.holes = "Choose 9 or 18 holes.";
  }

  if (!raw.course_side || !COURSE_SIDES.includes(raw.course_side)) {
    fieldErrors.course_side = "Choose front nine, back nine, or full course.";
  }

  const course_side_mode: CourseSideMode =
    raw.course_side_mode && COURSE_SIDE_MODES.includes(raw.course_side_mode)
      ? raw.course_side_mode
      : "static";
  let alternate_start_side: "front_nine" | "back_nine" | null =
    raw.alternate_start_side === "back_nine"
      ? "back_nine"
      : raw.alternate_start_side === "front_nine"
        ? "front_nine"
        : null;
  if (course_side_mode === "alternate") {
    if (!alternate_start_side) {
      fieldErrors.alternate_start_side =
        "Choose whether Week 1 starts on the Front 9 or Back 9.";
    }
  } else {
    alternate_start_side = null;
  }

  if (
    !raw.tee_selection ||
    typeof raw.tee_selection !== "string" ||
    !raw.tee_selection.trim() ||
    raw.tee_selection.trim().length > 40
  ) {
    fieldErrors.tee_selection = "Choose a tee.";
  }

  if (!raw.competition_type || !COMPETITION_TYPES.includes(raw.competition_type)) {
    fieldErrors.competition_type = "Choose individual or team.";
  }

  if (!raw.scoring_format || !SCORING_FORMATS.includes(raw.scoring_format)) {
    fieldErrors.scoring_format = "Choose a scoring format.";
  }

  if (!raw.scoring_basis || !SCORING_BASES.includes(raw.scoring_basis)) {
    fieldErrors.scoring_basis = "Choose gross or net scoring.";
  }

  const handicap_allowance_pct = Number(raw.handicap_allowance_pct ?? 100);
  if (
    !Number.isInteger(handicap_allowance_pct) ||
    handicap_allowance_pct < 0 ||
    handicap_allowance_pct > 100
  ) {
    fieldErrors.handicap_allowance_pct =
      "Handicap allowance must be between 0 and 100.";
  }

  if (!raw.start_style || !START_STYLES.includes(raw.start_style)) {
    fieldErrors.start_style = "Choose tee times or shotgun start.";
  }

  if (!raw.pairing_mode || !PAIRING_MODES.includes(raw.pairing_mode)) {
    fieldErrors.pairing_mode = "Choose manual or automatic pairings.";
  }

  const default_group_size = Number(raw.default_group_size ?? 4);
  if (
    !Number.isInteger(default_group_size) ||
    default_group_size < 1 ||
    default_group_size > 6
  ) {
    fieldErrors.default_group_size = "Group size must be between 1 and 6.";
  }

  const tee_interval_minutes = Number(raw.tee_interval_minutes ?? 7);
  if (
    !Number.isInteger(tee_interval_minutes) ||
    tee_interval_minutes < 1 ||
    tee_interval_minutes > 60
  ) {
    fieldErrors.tee_interval_minutes =
      "Tee time interval must be between 1 and 60 minutes.";
  }

  const players_per_team = Number(raw.players_per_team ?? 2);
  if (
    !Number.isInteger(players_per_team) ||
    players_per_team < 1 ||
    players_per_team > 4
  ) {
    fieldErrors.players_per_team = "Players per team must be between 1 and 4.";
  }

  let groups_count_override: number | null = null;
  if (
    raw.groups_count_override !== null &&
    raw.groups_count_override !== undefined &&
    String(raw.groups_count_override).trim() !== ""
  ) {
    groups_count_override = Number(raw.groups_count_override);
    if (
      !Number.isInteger(groups_count_override) ||
      groups_count_override < 1 ||
      groups_count_override > 200
    ) {
      fieldErrors.groups_count_override =
        "Number of groups must be between 1 and 200.";
    }
  }

  const starting_hole = Number(raw.starting_hole ?? 1);
  if (
    !Number.isInteger(starting_hole) ||
    starting_hole < 1 ||
    starting_hole > 18
  ) {
    fieldErrors.starting_hole = "Starting hole must be between 1 and 18.";
  }

  const status = raw.status ?? "draft";
  if (status !== "draft" && status !== "upcoming" && status !== "active") {
    fieldErrors.status = "Invalid save status.";
  }

  if (requireActive && Object.keys(fieldErrors).length === 0) {
    // Already validated required fields above for all statuses except soft drafts.
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    data: {
      name,
      description,
      season_year,
      status: status as LeagueInput["status"],
      start_date,
      end_date,
      scheduled_weeks,
      recurring_day: recurring_day!,
      default_start_time,
      holes: holes as 9 | 18,
      course_side: raw.course_side!,
      course_side_mode,
      alternate_start_side,
      tee_selection: raw.tee_selection!,
      competition_type: raw.competition_type!,
      scoring_format: raw.scoring_format!,
      scoring_basis: raw.scoring_basis!,
      handicap_allowance_pct,
      skins_enabled: Boolean(raw.skins_enabled),
      start_style: raw.start_style!,
      pairing_mode: raw.pairing_mode!,
      default_group_size,
      tee_interval_minutes,
      players_per_team,
      groups_count_override,
      starting_hole,
      schedule_overrides: raw.schedule_overrides,
    },
  };
}
