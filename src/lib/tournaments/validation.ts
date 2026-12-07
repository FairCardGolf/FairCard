import { getFormatCompetitionDefaults } from "@/lib/scoring/format-defaults";
import {
  COMPETITION_TYPES,
  COURSE_SIDES,
  isFormatSupported,
  PAIRING_MODES,
  SCORING_BASES,
  START_STYLES,
  TOURNAMENT_FORMATS,
  type TournamentInput,
  type TournamentRoundInput,
} from "@/lib/tournaments/types";

function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isTime(value: string) {
  return /^\d{2}:\d{2}$/.test(value);
}

export function validateTournamentInput(
  input: Partial<TournamentInput>
):
  | { ok: true; data: TournamentInput }
  | { ok: false; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};

  const name = (input.name ?? "").trim();
  if (!name) fieldErrors.name = "Tournament name is required.";
  else if (name.length > 120) fieldErrors.name = "Name is too long.";

  const description = (input.description ?? "").trim();
  if (description.length > 2000) {
    fieldErrors.description = "Description is too long.";
  }

  const status = input.status ?? "draft";
  if (status !== "draft" && status !== "upcoming" && status !== "active") {
    fieldErrors.status = "Choose Draft, Upcoming, or Active.";
  }

  const start_date = input.start_date ?? "";
  if (!isDate(start_date)) fieldErrors.start_date = "Enter a valid start date.";

  const end_date = input.end_date?.trim() ? input.end_date.trim() : null;
  if (end_date && !isDate(end_date)) {
    fieldErrors.end_date = "Enter a valid end date.";
  }
  if (end_date && isDate(start_date) && end_date < start_date) {
    fieldErrors.end_date = "End date must be on or after the start date.";
  }

  const rounds_count = Number(input.rounds_count ?? 1);
  if (!Number.isInteger(rounds_count) || rounds_count < 1 || rounds_count > 8) {
    fieldErrors.rounds_count = "Rounds must be between 1 and 8.";
  }

  const max_golfers = Number(input.max_golfers ?? 144);
  if (!Number.isInteger(max_golfers) || max_golfers < 1 || max_golfers > 500) {
    fieldErrors.max_golfers = "Max golfers must be between 1 and 500.";
  }

  const holes = Number(input.holes ?? 18);
  if (holes !== 9 && holes !== 18) fieldErrors.holes = "Choose 9 or 18 holes.";

  const course_side = input.course_side ?? "full_course";
  if (!COURSE_SIDES.includes(course_side)) {
    fieldErrors.course_side = "Choose a course configuration.";
  }

  const tee_selection = String(input.tee_selection ?? "white").trim();
  if (!tee_selection || tee_selection.length > 40) {
    fieldErrors.tee_selection = "Choose a tee.";
  }

  const tournament_format = input.tournament_format ?? "stroke_play";
  if (!TOURNAMENT_FORMATS.includes(tournament_format)) {
    fieldErrors.tournament_format = "Choose a tournament format.";
  } else if (!isFormatSupported(tournament_format) && status !== "draft") {
    fieldErrors.tournament_format =
      "That format is coming soon. Save as Draft, or choose a supported format.";
  }

  const formatDefaults = TOURNAMENT_FORMATS.includes(tournament_format)
    ? getFormatCompetitionDefaults(tournament_format)
    : null;

  const team_size = Number(
    input.team_size ?? formatDefaults?.team_size ?? 2
  );
  if (!Number.isInteger(team_size) || team_size < 1 || team_size > 4) {
    fieldErrors.team_size = "Team size must be between 1 and 4.";
  } else if (formatDefaults && team_size !== formatDefaults.team_size) {
    fieldErrors.team_size = `${tournament_format} requires team size ${formatDefaults.team_size}.`;
  }

  const competition_type =
    input.competition_type ?? formatDefaults?.competition_type ?? "individual";
  if (!COMPETITION_TYPES.includes(competition_type)) {
    fieldErrors.competition_type = "Choose individual or team.";
  } else if (
    formatDefaults &&
    competition_type !== formatDefaults.competition_type
  ) {
    fieldErrors.competition_type = `This format requires ${formatDefaults.competition_type} competition.`;
  }

  const scoring_basis = input.scoring_basis ?? "gross";
  if (!SCORING_BASES.includes(scoring_basis)) {
    fieldErrors.scoring_basis = "Choose gross, net, or combined.";
  }

  const handicap_allowance_pct = Number(input.handicap_allowance_pct ?? 100);
  if (
    !Number.isInteger(handicap_allowance_pct) ||
    handicap_allowance_pct < 0 ||
    handicap_allowance_pct > 100
  ) {
    fieldErrors.handicap_allowance_pct = "Allowance must be 0–100%.";
  }

  const start_style = input.start_style ?? "tee_times";
  if (!START_STYLES.includes(start_style)) {
    fieldErrors.start_style = "Choose tee times or shotgun.";
  }

  const first_tee_time = input.first_tee_time ?? "08:00";
  if (!isTime(first_tee_time)) {
    fieldErrors.first_tee_time = "Enter a valid first tee time (HH:MM).";
  }

  const tee_interval_minutes = Number(input.tee_interval_minutes ?? 7);
  if (
    !Number.isInteger(tee_interval_minutes) ||
    tee_interval_minutes < 1 ||
    tee_interval_minutes > 60
  ) {
    fieldErrors.tee_interval_minutes = "Interval must be 1–60 minutes.";
  }

  const default_group_size = Number(input.default_group_size ?? 4);
  if (
    !Number.isInteger(default_group_size) ||
    default_group_size < 1 ||
    default_group_size > 6
  ) {
    fieldErrors.default_group_size = "Group size must be 1–6.";
  }

  const starting_hole = Number(input.starting_hole ?? 1);
  if (!Number.isInteger(starting_hole) || starting_hole < 1 || starting_hole > 18) {
    fieldErrors.starting_hole = "Starting hole must be 1–18.";
  }

  const pairing_mode = input.pairing_mode ?? "manual";
  if (!PAIRING_MODES.includes(pairing_mode)) {
    fieldErrors.pairing_mode = "Choose manual or automatic pairings.";
  }

  const roundsIn = Array.isArray(input.rounds) ? input.rounds : [];
  const rounds: TournamentRoundInput[] = [];
  if (Number.isInteger(rounds_count) && rounds_count >= 1) {
    for (let i = 1; i <= rounds_count; i += 1) {
      const raw = roundsIn.find((r) => Number(r.round_number) === i) ?? {
        round_number: i,
        round_date: start_date,
        start_time: first_tee_time,
        first_tee_time,
        tee_selection,
        start_style,
        tee_interval_minutes,
        starting_hole,
        holes: holes as 9 | 18,
      };
      const round_date = String(raw.round_date || start_date);
      const start_time = String(raw.start_time || first_tee_time);
      if (!isDate(round_date)) {
        fieldErrors[`round_${i}_date`] = `Round ${i} needs a valid date.`;
      }
      if (!isTime(start_time)) {
        fieldErrors[`round_${i}_time`] = `Round ${i} needs a valid start time.`;
      }
      rounds.push({
        round_number: i,
        round_date,
        start_time,
        first_tee_time: raw.first_tee_time || start_time,
        tee_selection: (raw.tee_selection as typeof tee_selection) || tee_selection,
        start_style: (raw.start_style as typeof start_style) || start_style,
        tee_interval_minutes:
          raw.tee_interval_minutes == null
            ? tee_interval_minutes
            : Number(raw.tee_interval_minutes),
        starting_hole:
          raw.starting_hole == null ? starting_hole : Number(raw.starting_hole),
        holes: (raw.holes as 9 | 18 | null) || (holes as 9 | 18),
      });
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors };
  }

  return {
    ok: true,
    data: {
      name,
      description,
      status: status as TournamentInput["status"],
      start_date,
      end_date,
      rounds_count,
      max_golfers,
      holes: holes as 9 | 18,
      course_side,
      tee_selection,
      competition_type,
      team_size,
      tournament_format,
      scoring_basis,
      handicap_allowance_pct,
      start_style,
      first_tee_time,
      tee_interval_minutes,
      default_group_size,
      starting_hole,
      pairing_mode,
      skins_enabled: Boolean(input.skins_enabled),
      closest_to_pin_enabled: Boolean(input.closest_to_pin_enabled),
      longest_drive_enabled: Boolean(input.longest_drive_enabled),
      flights_enabled: Boolean(input.flights_enabled),
      payouts_enabled: Boolean(input.payouts_enabled),
      rounds,
    },
  };
}
