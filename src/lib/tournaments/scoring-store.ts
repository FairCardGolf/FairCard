import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  formatCountsForIndividualHandicap,
  scoreStrokePlayRound,
  scoreStablefordRound,
  scoreScrambleRound,
  scoreAlternateShotRound,
  rankStrokePlay,
  rankStableford,
  type HoleSetup,
  type HoleScoreInput,
} from "@/lib/scoring/index";
import { getTournamentForManager } from "@/lib/tournaments/store";
import type { TournamentFormat } from "@/lib/tournaments/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export async function getTournamentHoleSetup(
  session: ManagerSession,
  tournamentId: string
): Promise<HoleSetup[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("tournament_holes")
    .select("hole_number, par, stroke_index")
    .eq("tournament_id", tournamentId)
    .order("hole_number", { ascending: true });
  if (error) {
    if (error.code === "42P01") return [];
    throw new Error("Could not load hole setup.");
  }
  return (data ?? []).map((h) => ({
    hole_number: Number(h.hole_number),
    par: Number(h.par),
    stroke_index: Number(h.stroke_index),
  }));
}

export async function saveTournamentHoleScores(
  session: ManagerSession,
  options: {
    tournamentId: string;
    roundId: string;
    golferId?: string | null;
    teamId?: string | null;
    scores: HoleScoreInput[];
    /** When true, requires a complete card and marks status submitted. */
    submit?: boolean;
  }
): Promise<{ scorecardId: string }> {
  const tournament = await getTournamentForManager(session, options.tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    throw new Error("Tournament is finalized. Corrections require an authorized audit flow.");
  }

  const format = tournament.tournament_format as TournamentFormat;
  const holeSetup = await getTournamentHoleSetup(session, options.tournamentId);
  if (holeSetup.length === 0) {
    throw new Error("Configure hole pars and stroke indexes before scoring.");
  }

  const supabase = requireSupabase();
  const scoringMode =
    format === "scramble_2" ||
    format === "scramble_3" ||
    format === "scramble_4" ||
    format === "alternate_shot"
      ? "team"
      : "individual";

  if (scoringMode === "individual" && !options.golferId) {
    throw new Error("Golfer is required for individual scorecards.");
  }
  if (scoringMode === "team" && !options.teamId) {
    throw new Error("Team is required for team scorecards.");
  }

  // Per-round playing handicap from frozen tournament index + round tee.
  // Falls back to registration lock for single-round / legacy rows.
  let playingHandicap: number | null = null;
  let netEnabled = false;
  if (options.golferId) {
    const { ensureTournamentRoundHandicapSnapshots, getRoundPlayingHandicap } =
      await import("@/lib/tournaments/round-handicaps");
    if (tournament.handicaps_locked_at) {
      try {
        await ensureTournamentRoundHandicapSnapshots(
          session,
          options.tournamentId,
          options.roundId
        );
      } catch (snapErr) {
        console.error("ensureTournamentRoundHandicapSnapshots:", snapErr);
      }
    }
    const roundPh = await getRoundPlayingHandicap({
      tournamentId: options.tournamentId,
      roundId: options.roundId,
      golferId: options.golferId,
    });
    playingHandicap = roundPh.playingHandicap;
    if (playingHandicap == null) {
      const { data: reg } = await supabase
        .from("tournament_registrations")
        .select("playing_handicap, tournament_handicap, handicap_locked")
        .eq("tournament_id", options.tournamentId)
        .eq("golfer_id", options.golferId)
        .maybeSingle();
      playingHandicap =
        reg?.playing_handicap != null
          ? Number(reg.playing_handicap)
          : reg?.tournament_handicap != null
            ? Number(reg.tournament_handicap)
            : null;
    }
    const round = tournament.rounds?.find((r) => r.id === options.roundId);
    const ratingsReady =
      (round?.course_rating != null && round?.slope_rating != null) ||
      (tournament.course_rating != null && tournament.slope_rating != null) ||
      (roundPh.courseRating != null && roundPh.slopeRating != null);
    netEnabled =
      (tournament.scoring_basis === "net" ||
        tournament.scoring_basis === "combined") &&
      playingHandicap != null &&
      ratingsReady;
  }

  let grossTotal: number | null = null;
  let netTotal: number | null = null;
  let pointsTotal: number | null = null;
  let holesCompleted = 0;
  let complete = false;

  if (format === "stroke_play" || format === "match_play") {
    const result = scoreStrokePlayRound({
      holeSetup,
      scores: options.scores,
      playingHandicap,
      netEnabled,
    });
    grossTotal = result.grossTotal;
    netTotal = result.netTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  } else if (format === "stableford") {
    const result = scoreStablefordRound({
      holeSetup,
      scores: options.scores,
      playingHandicap,
      netEnabled,
      basis: tournament.scoring_basis === "net" ? "net" : "gross",
    });
    grossTotal = result.grossTotal;
    netTotal = result.netTotal;
    pointsTotal = result.pointsTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  } else if (
    format === "scramble_2" ||
    format === "scramble_3" ||
    format === "scramble_4"
  ) {
    const result = scoreScrambleRound({
      format,
      holeSetup,
      teamScores: options.scores,
      teamPlayingHandicap: playingHandicap,
      netEnabled,
      memberCount: tournament.team_size,
    });
    grossTotal = result.teamGrossTotal;
    netTotal = result.teamNetTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  } else if (format === "alternate_shot") {
    const result = scoreAlternateShotRound({
      holeSetup,
      teamScores: options.scores,
      teamPlayingHandicap: playingHandicap,
      netEnabled,
      memberCount: 2,
    });
    grossTotal = result.teamGrossTotal;
    netTotal = result.teamNetTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  } else if (format === "best_ball_2") {
    // Best ball needs both players — store individual card; team calc on leaderboard
    const result = scoreStrokePlayRound({
      holeSetup,
      scores: options.scores,
      playingHandicap,
      netEnabled,
    });
    grossTotal = result.grossTotal;
    netTotal = result.netTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  }

  const countsForHandicap =
    formatCountsForIndividualHandicap(format) && scoringMode === "individual";

  if (options.submit && !complete) {
    throw new Error(
      "All holes must have scores before the scorecard can be submitted."
    );
  }
  const submitted = Boolean(options.submit && complete);

  // Find or create scorecard
  let scorecardId: string | null = null;
  if (options.golferId) {
    const { data: existing } = await supabase
      .from("tournament_scorecards")
      .select("id, revision")
      .eq("tournament_round_id", options.roundId)
      .eq("golfer_id", options.golferId)
      .maybeSingle();
    scorecardId = existing ? String(existing.id) : null;
  } else if (options.teamId) {
    const { data: existing } = await supabase
      .from("tournament_scorecards")
      .select("id, revision")
      .eq("tournament_round_id", options.roundId)
      .eq("team_id", options.teamId)
      .maybeSingle();
    scorecardId = existing ? String(existing.id) : null;
  }

  const cardPayload = {
    tournament_id: options.tournamentId,
    tournament_round_id: options.roundId,
    golfer_id: options.golferId ?? null,
    team_id: options.teamId ?? null,
    scoring_mode: scoringMode,
    status: submitted ? "submitted" : "in_progress",
    gross_total: grossTotal,
    net_total: netTotal,
    points_total: pointsTotal,
    holes_completed: holesCompleted,
    counts_for_handicap: countsForHandicap,
    handicap_process_status: countsForHandicap
      ? "pending"
      : "skipped_team_score",
    submitted_at: submitted ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };

  if (scorecardId) {
    const { error } = await supabase
      .from("tournament_scorecards")
      .update(cardPayload)
      .eq("id", scorecardId);
    if (error) throw new Error("Could not update scorecard.");
  } else {
    scorecardId = randomUUID();
    const { error } = await supabase.from("tournament_scorecards").insert({
      id: scorecardId,
      ...cardPayload,
    });
    if (error) {
      console.error("saveTournamentHoleScores insert:", error);
      throw new Error("Could not create scorecard.");
    }
  }

  // Replace hole scores
  await supabase
    .from("tournament_hole_scores")
    .delete()
    .eq("scorecard_id", scorecardId);

  const holeRows = options.scores.map((s) => ({
    id: randomUUID(),
    scorecard_id: scorecardId,
    hole_number: s.hole_number,
    gross: s.gross,
    picked_up: Boolean(s.picked_up),
    conceded: Boolean(s.conceded),
  }));
  if (holeRows.length > 0) {
    const { error } = await supabase
      .from("tournament_hole_scores")
      .insert(holeRows);
    if (error) {
      console.error("save hole scores:", error);
      throw new Error("Could not save hole scores.");
    }
  }

  return { scorecardId };
}

export type LoadedScorecard = {
  id: string | null;
  golferId: string | null;
  teamId: string | null;
  status: string;
  grossTotal: number | null;
  netTotal: number | null;
  pointsTotal: number | null;
  holesCompleted: number;
  scores: HoleScoreInput[];
};

export async function loadTournamentScorecard(
  session: ManagerSession,
  options: {
    tournamentId: string;
    roundId: string;
    golferId?: string | null;
    teamId?: string | null;
  }
): Promise<LoadedScorecard> {
  await getTournamentForManager(session, options.tournamentId);
  const supabase = requireSupabase();
  let query = supabase
    .from("tournament_scorecards")
    .select(
      "id, golfer_id, team_id, status, gross_total, net_total, points_total, holes_completed"
    )
    .eq("tournament_round_id", options.roundId);
  if (options.golferId) query = query.eq("golfer_id", options.golferId);
  if (options.teamId) query = query.eq("team_id", options.teamId);
  const { data: card } = await query.maybeSingle();
  if (!card) {
    return {
      id: null,
      golferId: options.golferId ?? null,
      teamId: options.teamId ?? null,
      status: "new",
      grossTotal: null,
      netTotal: null,
      pointsTotal: null,
      holesCompleted: 0,
      scores: [],
    };
  }
  const { data: holes } = await supabase
    .from("tournament_hole_scores")
    .select("hole_number, gross, picked_up, conceded")
    .eq("scorecard_id", card.id)
    .order("hole_number", { ascending: true });
  return {
    id: String(card.id),
    golferId: card.golfer_id ? String(card.golfer_id) : null,
    teamId: card.team_id ? String(card.team_id) : null,
    status: String(card.status),
    grossTotal: card.gross_total == null ? null : Number(card.gross_total),
    netTotal: card.net_total == null ? null : Number(card.net_total),
    pointsTotal:
      card.points_total == null ? null : Number(card.points_total),
    holesCompleted: Number(card.holes_completed ?? 0),
    scores: (holes ?? []).map((h) => ({
      hole_number: Number(h.hole_number),
      gross: h.gross == null ? null : Number(h.gross),
      picked_up: Boolean(h.picked_up),
      conceded: Boolean(h.conceded),
    })),
  };
}

export type LeaderboardRow = {
  id: string;
  name: string;
  grossTotal: number | null;
  netTotal: number | null;
  pointsTotal: number | null;
  holesCompleted: number;
  complete: boolean;
  rank: number;
  tied: boolean;
};

export async function buildTournamentLeaderboard(
  session: ManagerSession,
  tournamentId: string,
  basis: "gross" | "net" | "points" = "gross"
): Promise<LeaderboardRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();

  const { data: cards, error } = await supabase
    .from("tournament_scorecards")
    .select(
      "id, golfer_id, team_id, gross_total, net_total, points_total, holes_completed, status"
    )
    .eq("tournament_id", tournamentId);
  if (error) {
    if (error.code === "42P01") return [];
    throw new Error("Could not load scorecards.");
  }

  const golferIds = (cards ?? [])
    .map((c) => c.golfer_id)
    .filter(Boolean)
    .map(String);
  const teamIds = (cards ?? [])
    .map((c) => c.team_id)
    .filter(Boolean)
    .map(String);

  const nameById = new Map<string, string>();
  if (golferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", golferIds);
    for (const g of golfers ?? []) {
      nameById.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
      );
    }
  }
  if (teamIds.length) {
    const { data: teams } = await supabase
      .from("tournament_teams")
      .select("id, name")
      .in("id", teamIds);
    for (const t of teams ?? []) {
      nameById.set(String(t.id), String(t.name));
    }
  }

  // Aggregate multi-round by subject
  const totals = new Map<
    string,
    {
      name: string;
      gross: number;
      net: number;
      points: number;
      holes: number;
      cards: number;
      completeCards: number;
    }
  >();

  for (const card of cards ?? []) {
    const subjectId = String(card.golfer_id ?? card.team_id);
    const entry = totals.get(subjectId) ?? {
      name: nameById.get(subjectId) ?? "Competitor",
      gross: 0,
      net: 0,
      points: 0,
      holes: 0,
      cards: 0,
      completeCards: 0,
    };
    entry.cards += 1;
    if (card.gross_total != null) entry.gross += Number(card.gross_total);
    if (card.net_total != null) entry.net += Number(card.net_total);
    if (card.points_total != null) entry.points += Number(card.points_total);
    entry.holes += Number(card.holes_completed ?? 0);
    if (card.status === "submitted" || card.status === "reviewed" || card.status === "locked") {
      entry.completeCards += 1;
    }
    totals.set(subjectId, entry);
  }

  const rows = [...totals.entries()].map(([id, t]) => ({
    id,
    name: t.name,
    grossTotal: t.cards ? t.gross : null,
    netTotal: t.cards ? t.net : null,
    pointsTotal: t.cards ? t.points : null,
    holesCompleted: t.holes,
    complete: t.completeCards === tournament.rounds_count && t.cards > 0,
  }));

  if (tournament.tournament_format === "stableford" || basis === "points") {
    const ranked = rankStableford(
      rows.map((r) => ({ id: r.id, pointsTotal: r.pointsTotal }))
    );
    return rows
      .map((r) => {
        const rank = ranked.find((x) => x.id === r.id)!;
        return { ...r, rank: rank.rank, tied: rank.tied };
      })
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  }

  const useNet = basis === "net" || tournament.scoring_basis === "net";
  const ranked = rankStrokePlay(
    rows.map((r) => ({
      id: r.id,
      grossTotal: r.grossTotal,
      netTotal: r.netTotal,
      basis: useNet ? "net" : "gross",
    }))
  );
  return rows
    .map((r) => {
      const rank = ranked.find((x) => x.id === r.id)!;
      return { ...r, rank: rank.rank, tied: rank.tied };
    })
    .sort((a, b) => (a.rank || 999) - (b.rank || 999) || a.name.localeCompare(b.name));
}
