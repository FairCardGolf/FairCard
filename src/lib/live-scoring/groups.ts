import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { listTournamentPairings } from "@/lib/tournaments/pairings-store";
import { listPairingsForEvent } from "@/lib/leagues/pairings";
import {
  getTournamentHoleSetup,
  loadTournamentScorecard,
  buildTournamentLeaderboard,
} from "@/lib/tournaments/scoring-store";
import type {
  GroupScoreStatus,
  LivePlayingGroup,
  LiveScorecardDetail,
} from "@/lib/live-scoring/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

function deriveGroupStatus(options: {
  finalized: boolean;
  scorecardStatuses: string[];
  holesCompleted: number;
  holesExpected: number;
}): GroupScoreStatus {
  if (options.finalized) return "finalized";
  if (options.scorecardStatuses.length === 0) return "not_started";
  if (options.scorecardStatuses.every((s) => s === "approved" || s === "locked")) {
    return "approved";
  }
  if (options.scorecardStatuses.some((s) => s === "needs_review")) {
    return "needs_review";
  }
  if (options.scorecardStatuses.every((s) =>
    ["submitted", "reviewed", "approved", "locked"].includes(s)
  )) {
    return "submitted";
  }
  if (
    options.holesCompleted > 0 &&
    options.holesCompleted < options.holesExpected
  ) {
    return "incomplete";
  }
  if (options.holesCompleted > 0) return "playing";
  return "not_started";
}

/**
 * Progress for shotgun: count holes with scores entered, not assuming start at 1.
 * Missing scores never count as completed.
 */
export function countCompletedHoles(
  scores: Array<{ hole_number: number; gross: number | null }>,
  expectedHoles: number
): number {
  const filled = scores.filter((s) => s.gross != null).length;
  return Math.min(filled, expectedHoles);
}

export async function listTournamentPlayingGroups(
  session: ManagerSession,
  tournamentId: string,
  roundId: string
): Promise<LivePlayingGroup[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const pairings = await listTournamentPairings(session, tournamentId, roundId);
  const published = pairings.filter((p) => p.status === "published");
  const supabase = requireSupabase();

  const allGolferIds = [...new Set(published.flatMap((p) => p.golferIds))];
  const nameById = new Map<string, string>();
  if (allGolferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", allGolferIds);
    for (const g of golfers ?? []) {
      nameById.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
      );
    }
  }

  const { data: cards } = await supabase
    .from("tournament_scorecards")
    .select(
      "id, pairing_id, golfer_id, status, holes_completed, updated_at, submitted_at"
    )
    .eq("tournament_round_id", roundId);

  const cardsByPairing = new Map<string, typeof cards>();
  for (const c of cards ?? []) {
    const key = c.pairing_id ? String(c.pairing_id) : "";
    if (!key) continue;
    const list = cardsByPairing.get(key) ?? [];
    list.push(c);
    cardsByPairing.set(key, list);
  }

  return published.map((p) => {
    const groupCards = cardsByPairing.get(p.id) ?? [];
    const holesCompleted = groupCards.reduce(
      (max, c) => Math.max(max, Number(c.holes_completed ?? 0)),
      0
    );
    const lastUpdate =
      groupCards
        .map((c) => String(c.updated_at ?? c.submitted_at ?? ""))
        .filter(Boolean)
        .sort()
        .at(-1) ?? null;

    return {
      id: p.id,
      groupNumber: p.groupNumber,
      teeTime: p.teeTime,
      startingHole: p.startingHole,
      golferNames: p.golferIds.map((id) => nameById.get(id) ?? "Golfer"),
      golferIds: p.golferIds,
      teamNames: [],
      holesCompleted,
      holesExpected: tournament.holes,
      status: deriveGroupStatus({
        finalized: Boolean(tournament.finalized_at),
        scorecardStatuses: groupCards.map((c) => String(c.status)),
        holesCompleted,
        holesExpected: tournament.holes,
      }),
      lastScoreUpdate: lastUpdate,
      scorecardIds: groupCards.map((c) => String(c.id)),
    };
  });
}

export async function listLeaguePlayingGroups(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<LivePlayingGroup[]> {
  const { findSchedulePairingsInconsistency } = await import(
    "@/lib/schedule/sync-pairings"
  );
  const consistency = await findSchedulePairingsInconsistency(eventId);
  if (!consistency.consistent) {
    throw new Error(
      consistency.message ||
        "Schedule and published Pairings are inconsistent. Republish after saving the Schedule."
    );
  }

  const { league, pairings } = await listPairingsForEvent(
    session,
    leagueId,
    eventId
  );
  const published = pairings.filter((p) => p.status === "published");
  const supabase = requireSupabase();
  const { data: cards } = await supabase
    .from("league_scorecards")
    .select("id, pairing_id, golfer_id, status, holes_completed, updated_at")
    .eq("league_event_id", eventId);

  const cardsByPairing = new Map<string, NonNullable<typeof cards>>();
  for (const c of cards ?? []) {
    if (!c.pairing_id) continue;
    const key = String(c.pairing_id);
    const list = cardsByPairing.get(key) ?? [];
    list.push(c);
    cardsByPairing.set(key, list);
  }

  return published.map((p) => {
    const groupCards = cardsByPairing.get(p.id) ?? [];
    const holesCompleted = groupCards.reduce(
      (max, c) => Math.max(max, Number(c.holes_completed ?? 0)),
      0
    );
    return {
      id: p.id,
      groupNumber: p.group_number,
      teeTime: p.tee_time,
      startingHole: p.starting_hole,
      golferNames: p.players.map(
        (pl) => pl.display_name ?? "Golfer"
      ),
      golferIds: p.players
        .map((pl) => pl.player_id)
        .filter((id): id is string => Boolean(id)),
      teamNames: [],
      holesCompleted,
      holesExpected: league.holes,
      status: deriveGroupStatus({
        finalized: false,
        scorecardStatuses: groupCards.map((c) => String(c.status)),
        holesCompleted,
        holesExpected: league.holes,
      }),
      lastScoreUpdate:
        groupCards
          .map((c) => String(c.updated_at ?? ""))
          .filter(Boolean)
          .sort()
          .at(-1) ?? null,
      scorecardIds: groupCards.map((c) => String(c.id)),
    };
  });
}

export async function loadLiveTournamentScorecard(
  session: ManagerSession,
  tournamentId: string,
  roundId: string,
  options: { golferId?: string | null; teamId?: string | null; scorecardId?: string | null }
): Promise<LiveScorecardDetail | null> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) return null;
  const holeSetup = await getTournamentHoleSetup(session, tournamentId);
  const supabase = requireSupabase();

  let golferId = options.golferId ?? null;
  let teamId = options.teamId ?? null;
  let scorecardId = options.scorecardId ?? null;

  let revision = 1;
  let pairingId: string | null = null;
  if (scorecardId && !golferId && !teamId) {
    const { data: card } = await supabase
      .from("tournament_scorecards")
      .select("golfer_id, team_id, revision, pairing_id")
      .eq("id", scorecardId)
      .maybeSingle();
    golferId = card?.golfer_id ? String(card.golfer_id) : null;
    teamId = card?.team_id ? String(card.team_id) : null;
    revision = Number(card?.revision ?? 1);
    pairingId = card?.pairing_id ? String(card.pairing_id) : null;
  }

  const loaded = await loadTournamentScorecard(session, {
    tournamentId,
    roundId,
    golferId,
    teamId,
  });

  if (loaded.id) {
    const { data: cardMeta } = await supabase
      .from("tournament_scorecards")
      .select("revision, pairing_id")
      .eq("id", loaded.id)
      .maybeSingle();
    revision = Number(cardMeta?.revision ?? revision);
    pairingId = cardMeta?.pairing_id
      ? String(cardMeta.pairing_id)
      : pairingId;
  }

  let displayName = "Scorecard";
  let playerCode: string | null = null;
  let playingHandicap: number | null = null;
  if (golferId) {
    const [{ data: golfer }, { data: reg }] = await Promise.all([
      supabase
        .from("golfers")
        .select("first_name, last_name, player_code, faircard_player_id")
        .eq("id", golferId)
        .maybeSingle(),
      supabase
        .from("tournament_registrations")
        .select("playing_handicap, tournament_handicap")
        .eq("tournament_id", tournamentId)
        .eq("golfer_id", golferId)
        .maybeSingle(),
    ]);
    displayName = `${golfer?.first_name ?? ""} ${golfer?.last_name ?? ""}`.trim();
    playerCode =
      (golfer?.player_code as string | null) ??
      (golfer?.faircard_player_id as string | null) ??
      null;
    playingHandicap =
      reg?.playing_handicap != null
        ? Number(reg.playing_handicap)
        : reg?.tournament_handicap != null
          ? Number(reg.tournament_handicap)
          : null;
  }

  const scoreByHole = new Map(
    loaded.scores.map((s) => [s.hole_number, s])
  );

  return {
    id: loaded.id ?? "new",
    kind: "tournament",
    competitionId: tournamentId,
    roundOrEventId: roundId,
    pairingId,
    golferId,
    teamId,
    displayName,
    playerCode,
    playingHandicap,
    status: loaded.status,
    revision,
    format: tournament.tournament_format,
    scoringBasis: tournament.scoring_basis,
    grossTotal: loaded.grossTotal,
    netTotal: loaded.netTotal,
    pointsTotal: loaded.pointsTotal,
    holesCompleted: loaded.holesCompleted,
    holes: holeSetup.map((h) => {
      const s = scoreByHole.get(h.hole_number);
      return {
        hole_number: h.hole_number,
        par: h.par,
        stroke_index: h.stroke_index,
        gross: s?.gross ?? null,
        net: null,
        points: null,
        strokes_received: 0,
        picked_up: Boolean(s?.picked_up),
        conceded: Boolean(s?.conceded),
      };
    }),
    finalized: Boolean(tournament.finalized_at),
  };
}

export async function getLiveLeaderboardPreview(
  session: ManagerSession,
  tournamentId: string
) {
  return buildTournamentLeaderboard(session, tournamentId);
}
