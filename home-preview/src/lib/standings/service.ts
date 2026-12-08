import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listLeaguesForManager } from "@/lib/leagues/store";
import { listTournamentsForManager } from "@/lib/tournaments/store";
import type { StandingsBundle, StandingsSummary } from "@/lib/standings/types";

export async function getStandingsSummary(
  session: ManagerSession
): Promise<StandingsSummary> {
  const [leagues, tournaments] = await Promise.all([
    listLeaguesForManager(session),
    listTournamentsForManager(session).catch(() => []),
  ]);

  const activeLeagues = leagues.filter((l) => l.status === "active").length;
  const activeTournaments = tournaments.filter(
    (t) => t.status === "active"
  ).length;

  const supabase = getSupabaseAdmin();
  let rankedGolfers = 0;
  let rankedTeams = 0;

  if (supabase) {
    const leagueIds = leagues.map((l) => l.id);
    const tournamentIds = tournaments.map((t) => t.id);
    const golferIds = new Set<string>();
    const teamIds = new Set<string>();

    if (leagueIds.length) {
      const { data } = await supabase
        .from("league_scorecards")
        .select("golfer_id")
        .in("league_id", leagueIds);
      for (const row of data ?? []) {
        if (row.golfer_id) golferIds.add(String(row.golfer_id));
      }
    }
    if (tournamentIds.length) {
      const { data } = await supabase
        .from("tournament_scorecards")
        .select("golfer_id, team_id")
        .in("tournament_id", tournamentIds);
      for (const row of data ?? []) {
        if (row.golfer_id) golferIds.add(String(row.golfer_id));
        if (row.team_id) teamIds.add(String(row.team_id));
      }
    }
    rankedGolfers = golferIds.size;
    rankedTeams = teamIds.size;
  }

  return {
    activeLeagues,
    activeTournaments,
    rankedGolfers,
    rankedTeams,
    generatedAt: new Date().toISOString(),
  };
}

export async function getStandingsBundle(
  session: ManagerSession
): Promise<StandingsBundle> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const [summary, leagues, tournaments] = await Promise.all([
    getStandingsSummary(session),
    listLeaguesForManager(session),
    listTournamentsForManager(session).catch(() => []),
  ]);

  const seasons = [
    ...new Set(leagues.map((l) => l.season_year).filter(Boolean)),
  ].sort((a, b) => b - a);

  return {
    summary,
    clubhouse: { id: clubhouse.id, name: clubhouse.name },
    leagues: leagues
      .filter((l) => l.status !== "archived")
      .map((l) => ({
        id: l.id,
        name: l.name,
        seasonYear: l.season_year,
        status: l.status,
      })),
    tournaments: tournaments
      .filter((t) => t.status !== "archived")
      .map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        format: t.tournament_format,
      })),
    seasons,
  };
}

export {
  getLeagueStandingsMeta,
  buildLeagueWeekBoard,
} from "@/lib/standings/league-board";
export { buildTournamentStandingsBoard } from "@/lib/standings/tournament-board";
