import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { buildTournamentLeaderboard } from "@/lib/tournaments/scoring-store";
import { listTournamentMatches } from "@/lib/tournaments/matches";
import { FORMAT_LABELS } from "@/lib/tournaments/types";
import { classifyScorecardFreshness } from "@/lib/standings/rank";
import type {
  ScoreBasisFilter,
  TournamentStandingsBoard,
} from "@/lib/standings/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

/**
 * Tournament leaderboard via the existing centralized scoring-store builder.
 * Does not create a parallel calculation path.
 */
export async function buildTournamentStandingsBoard(
  session: ManagerSession,
  options: {
    tournamentId: string;
    basis?: ScoreBasisFilter;
    divisionId?: string | null;
    roundId?: string | null;
  }
): Promise<TournamentStandingsBoard | null> {
  const tournament = await getTournamentForManager(
    session,
    options.tournamentId
  );
  if (!tournament) return null;

  const supabase = requireSupabase();
  const [{ count: golferCount }, { count: teamCount }, { data: divisions }] =
    await Promise.all([
      supabase
        .from("tournament_registrations")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", tournament.id)
        .neq("status", "withdrawn"),
      supabase
        .from("tournament_teams")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", tournament.id),
      supabase
        .from("tournament_divisions")
        .select("id, name")
        .eq("tournament_id", tournament.id)
        .order("sort_order", { ascending: true }),
    ]);

  const netAvailable =
    tournament.course_rating != null &&
    tournament.slope_rating != null &&
    tournament.tee_par != null;

  const requested = options.basis ?? "gross";
  const rankBasis: "gross" | "net" | "points" =
    tournament.tournament_format === "stableford" || requested === "points"
      ? "points"
      : requested === "net"
        ? "net"
        : "gross";

  let rows = await buildTournamentLeaderboard(
    session,
    tournament.id,
    rankBasis
  );

  // Optional flight filter via registration division assignment
  if (options.divisionId) {
    const { data: regs } = await supabase
      .from("tournament_registrations")
      .select("golfer_id, team_id, division_id")
      .eq("tournament_id", tournament.id)
      .eq("division_id", options.divisionId);
    const allowed = new Set<string>();
    for (const r of regs ?? []) {
      if (r.golfer_id) allowed.add(String(r.golfer_id));
      if (r.team_id) allowed.add(String(r.team_id));
    }
    rows = rows.filter((row) => allowed.has(row.id));
    // Re-number ranks within the flight
    let lastScore: number | null = null;
    let lastRank = 0;
    rows = rows.map((row, index) => {
      const score =
        rankBasis === "points"
          ? row.pointsTotal
          : rankBasis === "net"
            ? row.netTotal
            : row.grossTotal;
      const tied = score != null && score === lastScore;
      const rank = tied ? lastRank : index + 1;
      lastScore = score;
      lastRank = rank;
      return { ...row, rank, tied };
    });
  }

  const matches =
    tournament.tournament_format === "match_play"
      ? await listTournamentMatches(
          session,
          tournament.id,
          options.roundId ?? undefined
        )
      : [];

  const { data: statusCards } = await supabase
    .from("tournament_scorecards")
    .select("status")
    .eq("tournament_id", tournament.id);

  const freshness = classifyScorecardFreshness(
    (statusCards ?? []).map((c) => String(c.status)),
    Boolean(tournament.finalized_at)
  );

  const currentRound =
    tournament.rounds?.find((r) => r.status === "in_progress")?.round_number ??
    tournament.rounds?.find((r) => r.status === "completed")?.round_number ??
    null;

  return {
    meta: {
      id: tournament.id,
      name: tournament.name,
      format: FORMAT_LABELS[tournament.tournament_format],
      scoringBasis: tournament.scoring_basis,
      status: tournament.status,
      startDate: tournament.start_date,
      endDate: tournament.end_date ?? tournament.start_date,
      currentRound,
      totalRounds: tournament.rounds_count,
      registeredGolfers: golferCount ?? 0,
      registeredTeams: teamCount ?? 0,
      finalized: Boolean(tournament.finalized_at),
      netAvailable,
      netLimitation: netAvailable
        ? null
        : "Net leaderboards need course rating, slope, and tee par on the tournament. Gross rankings remain available.",
    },
    basis: requested,
    freshness,
    rows,
    matches,
    divisionId: options.divisionId ?? null,
    divisions: (divisions ?? []).map((d) => ({
      id: String(d.id),
      name: String(d.name),
    })),
  };
}
