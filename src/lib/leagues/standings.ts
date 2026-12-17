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
