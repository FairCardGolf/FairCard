import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { formatMatchStatus, scoreMatchPlay } from "@/lib/scoring/index";
import type { HoleScoreInput } from "@/lib/scoring/types";
import { getTournamentHoleSetup } from "@/lib/tournaments/scoring-store";
import { getTournamentForManager } from "@/lib/tournaments/store";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type TournamentMatchRow = {
  id: string;
  roundId: string;
  playerAId: string | null;
  playerBId: string | null;
  playerAName: string;
  playerBName: string;
  status: string;
  resultLabel: string | null;
  winnerGolferId: string | null;
  holesUp: number | null;
  holesRemaining: number | null;
};

export async function listTournamentMatches(
  session: ManagerSession,
  tournamentId: string,
  roundId?: string
): Promise<TournamentMatchRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.tournament_format !== "match_play") return [];

  const supabase = requireSupabase();
  let query = supabase
    .from("tournament_matches")
    .select(
      "id, tournament_round_id, player_a_golfer_id, player_b_golfer_id, status, result_label, winner_golfer_id, holes_up, holes_remaining"
    )
    .eq("tournament_id", tournamentId)
    .order("created_at", { ascending: true });
  if (roundId) query = query.eq("tournament_round_id", roundId);

  const { data, error } = await query;
  if (error) {
    if (error.code === "42P01") return [];
    throw new Error("Could not load matches.");
  }

  const golferIds = new Set<string>();
  for (const m of data ?? []) {
    if (m.player_a_golfer_id) golferIds.add(String(m.player_a_golfer_id));
    if (m.player_b_golfer_id) golferIds.add(String(m.player_b_golfer_id));
  }
  const nameById = new Map<string, string>();
  if (golferIds.size > 0) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", [...golferIds]);
    for (const g of golfers ?? []) {
      nameById.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
      );
    }
  }

  return (data ?? []).map((m) => ({
    id: String(m.id),
    roundId: String(m.tournament_round_id),
    playerAId: m.player_a_golfer_id ? String(m.player_a_golfer_id) : null,
    playerBId: m.player_b_golfer_id ? String(m.player_b_golfer_id) : null,
    playerAName: m.player_a_golfer_id
      ? nameById.get(String(m.player_a_golfer_id)) ?? "Player A"
      : "TBD",
    playerBName: m.player_b_golfer_id
      ? nameById.get(String(m.player_b_golfer_id)) ?? "Player B"
      : "TBD",
    status: String(m.status),
    resultLabel: m.result_label ? String(m.result_label) : null,
    winnerGolferId: m.winner_golfer_id ? String(m.winner_golfer_id) : null,
    holesUp: m.holes_up == null ? null : Number(m.holes_up),
    holesRemaining:
      m.holes_remaining == null ? null : Number(m.holes_remaining),
  }));
}

export async function createTournamentMatch(
  session: ManagerSession,
  tournamentId: string,
  roundId: string,
  playerAId: string,
  playerBId: string
): Promise<TournamentMatchRow> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.tournament_format !== "match_play") {
    throw new Error("Matches are only used for match play tournaments.");
  }
  if (playerAId === playerBId) {
    throw new Error("A match requires two different golfers.");
  }
  const round = tournament.rounds?.find((r) => r.id === roundId);
  if (!round) throw new Error("Round not found.");

  const supabase = requireSupabase();
  const id = randomUUID();
  const { error } = await supabase.from("tournament_matches").insert({
    id,
    tournament_id: tournamentId,
    tournament_round_id: roundId,
    player_a_golfer_id: playerAId,
    player_b_golfer_id: playerBId,
    status: "scheduled",
  });
  if (error) {
    console.error("createTournamentMatch:", error);
    throw new Error("Could not create match.");
  }

  const rows = await listTournamentMatches(session, tournamentId, roundId);
  const created = rows.find((r) => r.id === id);
  if (!created) throw new Error("Match created but could not be reloaded.");
  return created;
}

export async function scoreTournamentMatch(
  session: ManagerSession,
  tournamentId: string,
  matchId: string,
  input: {
    playerAScores: HoleScoreInput[];
    playerBScores: HoleScoreInput[];
    matchConcededBy?: "a" | "b" | null;
  }
): Promise<{ resultLabel: string }> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    throw new Error("Cannot change match results after finalization.");
  }

  const supabase = requireSupabase();
  const { data: match, error } = await supabase
    .from("tournament_matches")
    .select("*")
    .eq("id", matchId)
    .eq("tournament_id", tournamentId)
    .maybeSingle();
  if (error || !match) throw new Error("Match not found.");
  if (!match.player_a_golfer_id || !match.player_b_golfer_id) {
    throw new Error("Both players must be assigned before scoring.");
  }

  const holeSetup = await getTournamentHoleSetup(session, tournamentId);
  if (holeSetup.length === 0) {
    throw new Error("Configure hole setup before scoring matches.");
  }

  const { data: regs } = await supabase
    .from("tournament_registrations")
    .select("golfer_id, playing_handicap, tournament_handicap")
    .eq("tournament_id", tournamentId)
    .in("golfer_id", [match.player_a_golfer_id, match.player_b_golfer_id]);

  const phByGolfer = new Map<string, number>();
  for (const r of regs ?? []) {
    const ph =
      r.playing_handicap != null
        ? Number(r.playing_handicap)
        : r.tournament_handicap != null
          ? Number(r.tournament_handicap)
          : 0;
    phByGolfer.set(String(r.golfer_id), ph);
  }

  const basis =
    tournament.scoring_basis === "net" || tournament.scoring_basis === "combined"
      ? "net"
      : "gross";

  const result = scoreMatchPlay({
    holeSetup,
    playerA: {
      scores: input.playerAScores,
      playingHandicap: phByGolfer.get(String(match.player_a_golfer_id)) ?? 0,
    },
    playerB: {
      scores: input.playerBScores,
      playingHandicap: phByGolfer.get(String(match.player_b_golfer_id)) ?? 0,
    },
    basis,
    allowTieAfterRegulation: tournament.match_allow_ties ?? true,
    matchConcededBy: input.matchConcededBy ?? null,
  });

  const label = formatMatchStatus(result.status);
  let winner: string | null = null;
  if (result.status.kind === "decided") {
    winner =
      result.status.winner === "a"
        ? String(match.player_a_golfer_id)
        : String(match.player_b_golfer_id);
  }

  const { error: updError } = await supabase
    .from("tournament_matches")
    .update({
      status: result.decided
        ? input.matchConcededBy
          ? "conceded"
          : "completed"
        : "in_progress",
      result_label: label,
      winner_golfer_id: winner,
      holes_up:
        result.status.kind === "decided"
          ? result.status.up
          : result.status.kind === "up"
            ? result.status.holes
            : null,
      holes_remaining: result.holesRemaining,
      conceded_by: input.matchConcededBy ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", matchId);
  if (updError) throw new Error("Could not save match result.");

  return { resultLabel: label };
}
