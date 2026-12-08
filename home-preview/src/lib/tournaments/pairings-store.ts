import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildTeeTimeSchedule } from "@/lib/leagues/tee-times";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { listTournamentPlayers } from "@/lib/tournaments/players";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type TournamentPairingRow = {
  id: string;
  roundId: string;
  groupNumber: number;
  teeTime: string | null;
  startingHole: number | null;
  label: string | null;
  status: "draft" | "published";
  golferIds: string[];
};

export async function listTournamentPairings(
  session: ManagerSession,
  tournamentId: string,
  roundId: string
): Promise<TournamentPairingRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();

  const { data: pairings, error } = await supabase
    .from("tournament_pairings")
    .select("id, tournament_round_id, group_number, tee_time, starting_hole, label, status")
    .eq("tournament_id", tournamentId)
    .eq("tournament_round_id", roundId)
    .order("group_number", { ascending: true });

  if (error) {
    if (error.code === "42P01") return [];
    console.error("listTournamentPairings:", error);
    throw new Error("Could not load pairings.");
  }

  const ids = (pairings ?? []).map((p) => String(p.id));
  const members = new Map<string, string[]>();
  if (ids.length > 0) {
    const { data: rows } = await supabase
      .from("tournament_pairing_players")
      .select("pairing_id, golfer_id")
      .in("pairing_id", ids);
    for (const row of rows ?? []) {
      const pid = String(row.pairing_id);
      const list = members.get(pid) ?? [];
      if (row.golfer_id) list.push(String(row.golfer_id));
      members.set(pid, list);
    }
  }

  return (pairings ?? []).map((p) => ({
    id: String(p.id),
    roundId: String(p.tournament_round_id),
    groupNumber: Number(p.group_number),
    teeTime: p.tee_time ? String(p.tee_time) : null,
    startingHole: p.starting_hole == null ? null : Number(p.starting_hole),
    label: p.label ? String(p.label) : null,
    status: String(p.status) as "draft" | "published",
    golferIds: members.get(String(p.id)) ?? [],
  }));
}

export async function generateAutomaticPairings(
  session: ManagerSession,
  tournamentId: string,
  roundId: string
): Promise<TournamentPairingRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const round = tournament.rounds?.find((r) => r.id === roundId);
  if (!round) throw new Error("Round not found.");

  const players = (await listTournamentPlayers(session, tournamentId)).filter(
    (p) => p.status === "registered"
  );
  const groupSize = Math.max(1, tournament.default_group_size);
  const groupCount = Math.max(1, Math.ceil(players.length / groupSize));
  const slots = buildTeeTimeSchedule({
    firstTeeTime: round.first_tee_time || round.start_time || tournament.first_tee_time,
    intervalMinutes:
      round.tee_interval_minutes ?? tournament.tee_interval_minutes,
    groupCount,
    competitionType: tournament.competition_type,
    playersPerTeam: tournament.team_size,
    defaultGroupSize: groupSize,
    startStyle: round.start_style ?? tournament.start_style,
    startingHole: round.starting_hole ?? tournament.starting_hole,
  });

  const supabase = requireSupabase();
  // Replace draft pairings for this round
  await supabase
    .from("tournament_pairings")
    .delete()
    .eq("tournament_round_id", roundId)
    .eq("status", "draft");

  const shuffled = [...players].sort(() => Math.random() - 0.5);
  const pairingRows = slots.map((slot, index) => ({
    id: randomUUID(),
    tournament_id: tournamentId,
    tournament_round_id: roundId,
    group_number: slot.groupNumber,
    tee_time: slot.teeTime,
    starting_hole:
      (round.start_style ?? tournament.start_style) === "shotgun"
        ? ((tournament.starting_hole - 1 + index) % 18) + 1
        : round.starting_hole ?? tournament.starting_hole,
    label: slot.label,
    status: "draft" as const,
  }));

  const { error } = await supabase.from("tournament_pairings").insert(pairingRows);
  if (error) {
    console.error("generateAutomaticPairings:", error);
    throw new Error("Could not generate pairings.");
  }

  const playerRows: Array<{
    id: string;
    pairing_id: string;
    tournament_round_id: string;
    golfer_id: string;
    display_name: string;
  }> = [];
  for (let i = 0; i < pairingRows.length; i += 1) {
    const groupPlayers = shuffled.slice(i * groupSize, (i + 1) * groupSize);
    for (const player of groupPlayers) {
      playerRows.push({
        id: randomUUID(),
        pairing_id: pairingRows[i].id,
        tournament_round_id: roundId,
        golfer_id: player.golferId,
        display_name: player.displayName,
      });
    }
  }
  if (playerRows.length > 0) {
    const { error: playerError } = await supabase
      .from("tournament_pairing_players")
      .insert(playerRows);
    if (playerError) {
      console.error("generateAutomaticPairings players:", playerError);
      throw new Error("Could not assign golfers to groups.");
    }
  }

  return listTournamentPairings(session, tournamentId, roundId);
}

export async function publishTournamentPairings(
  session: ManagerSession,
  tournamentId: string,
  roundId: string
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("tournament_pairings")
    .update({
      status: "published",
      published_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("tournament_id", tournamentId)
    .eq("tournament_round_id", roundId);
  if (error) {
    console.error("publishTournamentPairings:", error);
    throw new Error("Could not publish pairings.");
  }
}

export async function updatePairingTeeTime(
  session: ManagerSession,
  tournamentId: string,
  pairingId: string,
  teeTime: string,
  startingHole?: number | null
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();
  const patch: Record<string, unknown> = {
    tee_time: teeTime,
    updated_at: new Date().toISOString(),
  };
  if (startingHole != null) patch.starting_hole = startingHole;
  const { error } = await supabase
    .from("tournament_pairings")
    .update(patch)
    .eq("id", pairingId)
    .eq("tournament_id", tournamentId);
  if (error) throw new Error("Could not update tee time.");
}

/** Backend gate: golfer may only score for members of their published group. */
export async function assertGolferCanScoreGroupMate(options: {
  tournamentId: string;
  roundId: string;
  actorGolferId: string;
  targetGolferId: string;
}): Promise<void> {
  const supabase = requireSupabase();
  const { data: actorRows } = await supabase
    .from("tournament_pairing_players")
    .select("pairing_id")
    .eq("tournament_round_id", options.roundId)
    .eq("golfer_id", options.actorGolferId);
  const pairingIds = (actorRows ?? []).map((r) => String(r.pairing_id));
  if (pairingIds.length === 0) {
    throw new Error("You are not assigned to a group for this round.");
  }
  const { data: pairings } = await supabase
    .from("tournament_pairings")
    .select("id, status")
    .in("id", pairingIds)
    .eq("status", "published");
  const publishedIds = (pairings ?? []).map((p) => String(p.id));
  if (publishedIds.length === 0) {
    throw new Error("Pairings are not published for scoring yet.");
  }
  const { data: mates } = await supabase
    .from("tournament_pairing_players")
    .select("golfer_id")
    .in("pairing_id", publishedIds)
    .eq("golfer_id", options.targetGolferId);
  if (!mates?.length) {
    throw new Error(
      "Scores may only be entered for golfers in your assigned group."
    );
  }
}
