/**
 * League points configuration persistence + per-week freeze.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import type { ExtraHolePointsRule } from "@/lib/leagues/points-engine";
import type { FlightEligibilitySettings } from "@/lib/leagues/flight-eligibility";
import { DEFAULT_FLIGHT_ELIGIBILITY } from "@/lib/leagues/flight-eligibility";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type MatchPlayHandicapRounding = "standard" | "floor" | "ceil";

export type LeaguePointsSettings = {
  id: string;
  league_id: string;
  division_id: string | null;
  format: "combined_team_match_play" | "custom";
  extra_hole_points_rule: ExtraHolePointsRule;
  overall_match_point_enabled: boolean;
  include_unenrolled_registered_subs: boolean;
  include_guest_subs: boolean;
  match_play_handicap_rounding: MatchPlayHandicapRounding;
  notes: string;
};

export type PointsSettingsSnapshot = {
  format: string;
  extra_hole_points_rule: ExtraHolePointsRule;
  overall_match_point_enabled: boolean;
  match_play_handicap_rounding?: MatchPlayHandicapRounding;
  flight_eligibility: FlightEligibilitySettings;
  frozen_at: string;
};

export function defaultPointsSettings(
  leagueId: string,
  divisionId: string | null = null
): Omit<LeaguePointsSettings, "id"> {
  return {
    league_id: leagueId,
    division_id: divisionId,
    format: "combined_team_match_play",
    extra_hole_points_rule: "strokes_only",
    overall_match_point_enabled: true,
    include_unenrolled_registered_subs: false,
    include_guest_subs: false,
    match_play_handicap_rounding: "standard",
    notes: "",
  };
}

function mapRow(row: Record<string, unknown>): LeaguePointsSettings {
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    division_id: row.division_id ? String(row.division_id) : null,
    format:
      row.format === "custom" ? "custom" : "combined_team_match_play",
    extra_hole_points_rule:
      row.extra_hole_points_rule === "extra_hole_points"
        ? "extra_hole_points"
        : "strokes_only",
    overall_match_point_enabled: row.overall_match_point_enabled !== false,
    include_unenrolled_registered_subs:
      row.include_unenrolled_registered_subs === true,
    include_guest_subs: row.include_guest_subs === true,
    match_play_handicap_rounding:
      row.match_play_handicap_rounding === "floor" ||
      row.match_play_handicap_rounding === "ceil"
        ? row.match_play_handicap_rounding
        : "standard",
    notes: String(row.notes ?? ""),
  };
}

export async function getLeaguePointsSettings(
  session: ManagerSession,
  leagueId: string,
  divisionId?: string | null
): Promise<LeaguePointsSettings> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  let q = supabase
    .from("league_points_settings")
    .select("*")
    .eq("league_id", leagueId);
  if (divisionId) q = q.eq("division_id", divisionId);
  else q = q.is("division_id", null);
  const { data, error } = await q.maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.error("getLeaguePointsSettings:", error);
  }
  if (!data) {
    return { id: "", ...defaultPointsSettings(leagueId, divisionId ?? null) };
  }
  return mapRow(data as Record<string, unknown>);
}

export async function saveLeaguePointsSettings(
  session: ManagerSession,
  leagueId: string,
  input: {
    division_id?: string | null;
    extra_hole_points_rule: ExtraHolePointsRule;
    overall_match_point_enabled?: boolean;
    include_unenrolled_registered_subs?: boolean;
    include_guest_subs?: boolean;
    match_play_handicap_rounding?: MatchPlayHandicapRounding;
    notes?: string;
  }
): Promise<LeaguePointsSettings> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const divisionId = input.division_id ?? null;
  const existing = await getLeaguePointsSettings(session, leagueId, divisionId);
  const body = {
    league_id: leagueId,
    division_id: divisionId,
    format: "combined_team_match_play" as const,
    extra_hole_points_rule: input.extra_hole_points_rule,
    overall_match_point_enabled: input.overall_match_point_enabled ?? true,
    include_unenrolled_registered_subs:
      input.include_unenrolled_registered_subs ?? false,
    include_guest_subs: input.include_guest_subs ?? false,
    match_play_handicap_rounding:
      input.match_play_handicap_rounding ??
      existing.match_play_handicap_rounding ??
      "standard",
    notes: (input.notes ?? "").trim(),
    updated_at: new Date().toISOString(),
  };

  if (existing.id) {
    const { data, error } = await supabase
      .from("league_points_settings")
      .update(body)
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error || !data) throw new Error("Could not save points settings.");
    return mapRow(data as Record<string, unknown>);
  }

  const { data, error } = await supabase
    .from("league_points_settings")
    .insert(body)
    .select("*")
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      // Race: reload
      return getLeaguePointsSettings(session, leagueId, divisionId);
    }
    throw new Error("Could not save points settings.");
  }
  return mapRow(data as Record<string, unknown>);
}

export function snapshotFromSettings(
  settings: LeaguePointsSettings
): PointsSettingsSnapshot {
  return {
    format: settings.format,
    extra_hole_points_rule: settings.extra_hole_points_rule,
    overall_match_point_enabled: settings.overall_match_point_enabled,
    match_play_handicap_rounding: settings.match_play_handicap_rounding,
    flight_eligibility: {
      include_unenrolled_registered_subs:
        settings.include_unenrolled_registered_subs,
      include_guest_subs: settings.include_guest_subs,
    },
    frozen_at: new Date().toISOString(),
  };
}

export async function freezePointsSettingsForEvent(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<PointsSettingsSnapshot> {
  const settings = await getLeaguePointsSettings(session, leagueId, null);
  const snapshot = snapshotFromSettings(settings);
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_events")
    .update({ points_settings_snapshot: snapshot })
    .eq("id", eventId)
    .eq("league_id", leagueId)
    .is("points_settings_snapshot", null);
  if (error) {
    console.error("freezePointsSettingsForEvent:", error);
    throw new Error("Could not freeze points settings for the week.");
  }
  // If already frozen, return existing
  const { data } = await supabase
    .from("league_events")
    .select("points_settings_snapshot")
    .eq("id", eventId)
    .maybeSingle();
  const frozen = data?.points_settings_snapshot as PointsSettingsSnapshot | null;
  return frozen ?? snapshot;
}

export async function loadFrozenPointsSettings(
  eventId: string
): Promise<PointsSettingsSnapshot | null> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("league_events")
    .select("points_settings_snapshot")
    .eq("id", eventId)
    .maybeSingle();
  return (data?.points_settings_snapshot as PointsSettingsSnapshot | null) ?? null;
}

export function eligibilityFromSnapshot(
  snapshot: PointsSettingsSnapshot | null
): FlightEligibilitySettings {
  return {
    ...DEFAULT_FLIGHT_ELIGIBILITY,
    ...(snapshot?.flight_eligibility ?? {}),
  };
}
