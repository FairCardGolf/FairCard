/**
 * Division / league team standings from finalized match point results.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import {
  aggregateSeasonStandings,
  type SeasonStandingRow,
} from "@/lib/leagues/points-engine";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export async function loadDivisionStandings(
  session: ManagerSession,
  leagueId: string,
  divisionId?: string | null
): Promise<SeasonStandingRow[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();

  let teamsQuery = supabase
    .from("league_teams")
    .select("id, display_name, partnership_id, division_id")
    .eq("league_id", leagueId)
    .is("archived_at", null);
  if (divisionId) teamsQuery = teamsQuery.eq("division_id", divisionId);
  const { data: teams } = await teamsQuery;

  let resultsQuery = supabase
    .from("league_match_point_results")
    .select(
      "team_a_id, team_b_id, points_a, points_b, league_event_id, division_id"
    )
    .eq("league_id", leagueId)
    .not("finalized_at", "is", null);
  if (divisionId) resultsQuery = resultsQuery.eq("division_id", divisionId);
  const { data: results } = await resultsQuery;

  const weekByEvent = new Map(
    (league.events ?? []).map((e) => [e.id, e.week_number])
  );
  const weekCount = Math.max(
    1,
    ...(league.events ?? []).map((e) => e.week_number),
    league.scheduled_weeks
  );

  const matches = (results ?? [])
    .filter((r) => r.team_a_id && r.team_b_id)
    .map((r) => ({
      teamAId: String(r.team_a_id),
      teamBId: String(r.team_b_id),
      pointsA: Number(r.points_a),
      pointsB: Number(r.points_b),
      weekNumber: weekByEvent.get(String(r.league_event_id)) ?? 1,
    }));

  return aggregateSeasonStandings(
    (teams ?? []).map((t) => ({
      id: String(t.id),
      name: String(t.display_name || "Team"),
      golferNames: [],
    })),
    matches,
    weekCount
  );
}

export type WeeklyMatchPointRow = {
  matchupId: string;
  teamAId: string | null;
  teamBId: string | null;
  teamAName: string;
  teamBName: string;
  pointsA: number | null;
  pointsB: number | null;
  finalized: boolean;
  calculation: unknown;
};

export async function loadWeeklyMatchPoints(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  divisionId?: string | null
): Promise<{
  event: {
    id: string;
    week_number: number;
    event_date: string;
    course_side: string | null;
    status: string;
    competition_phase: string | null;
  };
  rows: WeeklyMatchPointRow[];
}> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("League week not found.");
  const supabase = requireSupabase();

  let teamsQuery = supabase
    .from("league_teams")
    .select("id, display_name, division_id")
    .eq("league_id", leagueId)
    .is("archived_at", null);
  if (divisionId) teamsQuery = teamsQuery.eq("division_id", divisionId);
  const { data: teams } = await teamsQuery;
  const teamName = new Map(
    (teams ?? []).map((t) => [String(t.id), String(t.display_name || "Team")])
  );

  let matchupsQuery = supabase
    .from("league_event_matchups")
    .select(
      "id, team_a_id, team_b_id, partnership_a_id, partnership_b_id, division_id, is_bye, slot_index"
    )
    .eq("league_event_id", eventId)
    .order("slot_index", { ascending: true });
  if (divisionId) matchupsQuery = matchupsQuery.eq("division_id", divisionId);
  const { data: matchups } = await matchupsQuery;

  let resultsQuery = supabase
    .from("league_match_point_results")
    .select(
      "matchup_id, team_a_id, team_b_id, points_a, points_b, finalized_at, calculation, division_id"
    )
    .eq("league_id", leagueId)
    .eq("league_event_id", eventId);
  if (divisionId) resultsQuery = resultsQuery.eq("division_id", divisionId);
  const { data: results } = await resultsQuery;
  const byMatchup = new Map(
    (results ?? []).map((r) => [String(r.matchup_id), r])
  );

  const rows: WeeklyMatchPointRow[] = (matchups ?? []).map((m) => {
    const result = byMatchup.get(String(m.id));
    const teamAId = m.team_a_id ? String(m.team_a_id) : null;
    const teamBId = m.team_b_id ? String(m.team_b_id) : null;
    return {
      matchupId: String(m.id),
      teamAId,
      teamBId,
      teamAName: teamAId
        ? teamName.get(teamAId) ?? "Team A"
        : m.is_bye
          ? "BYE"
          : "Unassigned",
      teamBName: teamBId
        ? teamName.get(teamBId) ?? "Team B"
        : m.is_bye
          ? "BYE"
          : "Unassigned",
      pointsA: result ? Number(result.points_a) : null,
      pointsB: result ? Number(result.points_b) : null,
      finalized: Boolean(result?.finalized_at),
      calculation: result?.calculation ?? null,
    };
  });

  return {
    event: {
      id: event.id,
      week_number: event.week_number,
      event_date: event.event_date,
      course_side: event.course_side ?? null,
      status: event.status,
      competition_phase: event.competition_phase ?? null,
    },
    rows,
  };
}
