import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getPrimaryCourseLayout } from "@/lib/settings/store";
import {
  scoreStrokePlayRound,
  scoreStablefordRound,
  type HoleScoreInput,
  type HoleSetup,
} from "@/lib/scoring/index";
import type { League, LeagueEvent } from "@/lib/leagues/types";
import {
  leagueScorecardHoleSetup,
  leagueWeekCourseSide,
  lockedWeekRatings,
  scoresForPlayedHoles,
  weekRatingsAreLocked,
} from "@/lib/live-scoring/league-hole-setup";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

async function getLeagueHoleSetup(
  session: ManagerSession,
  league: League,
  event: LeagueEvent
): Promise<HoleSetup[]> {
  const bundle = await getPrimaryCourseLayout(session);
  if (!bundle || bundle.holes.length === 0) return [];
  const side = leagueWeekCourseSide(event, league.course_side);
  return leagueScorecardHoleSetup(bundle.holes, side);
}

function requireLeagueEvent(league: League, eventId: string): LeagueEvent {
  const event = league.events?.find((row) => row.id === eventId);
  if (!event) throw new Error("League week not found.");
  return event;
}

/**
 * League scorecard save — same scoring engine as tournaments.
 * Pairings remain the source of group assignment; this only stores scores.
 */
export async function saveLeagueHoleScores(
  session: ManagerSession,
  options: {
    leagueId: string;
    eventId: string;
    golferId: string | null;
    pairingId?: string | null;
    scores: HoleScoreInput[];
    submit?: boolean;
  }
): Promise<{ scorecardId: string }> {
  const league = await getLeagueForManager(session, options.leagueId);
  if (!league) throw new Error("League not found.");
  const event = requireLeagueEvent(league, options.eventId);
  if (!options.golferId) {
    throw new Error("Golfer is required for league scorecards.");
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const holeSetup = await getLeagueHoleSetup(session, league, event);
  if (holeSetup.length === 0) {
    throw new Error(
      "Configure clubhouse course holes (par and stroke index) before league scoring."
    );
  }
  const expectedHoles = event.holes === 9 ? 9 : 18;
  if (holeSetup.length !== expectedHoles) {
    throw new Error(
      `This league week needs ${expectedHoles} holes on the ${leagueWeekCourseSide(event, league.course_side).replace("_", " ")} card.`
    );
  }
  const playedScores = scoresForPlayedHoles(options.scores, holeSetup);

  const supabase = requireSupabase();

  // Competition lock: never use live FairCard Handicap after the week has started.
  const { ensureLeagueWeekStarted } = await import(
    "@/lib/handicaps/league-lifecycle"
  );
  await ensureLeagueWeekStarted({
    session,
    leagueId: options.leagueId,
    eventId: options.eventId,
  });

  const { data: snap } = await supabase
    .from("league_event_handicap_snapshots")
    .select(
      "playing_handicap, frozen_handicap_index, course_rating, slope_rating, holes, course_side"
    )
    .eq("league_event_id", options.eventId)
    .eq("golfer_id", options.golferId)
    .maybeSingle();

  if (snap?.holes != null && Number(snap.holes) !== expectedHoles) {
    throw new Error(
      "The locked week snapshot does not match this week’s hole count."
    );
  }
  const weekSide = leagueWeekCourseSide(event, league.course_side);
  if (snap?.course_side && String(snap.course_side) !== weekSide) {
    throw new Error(
      "The locked week snapshot does not match this week’s course side."
    );
  }

  let playingHandicap: number | null =
    snap?.playing_handicap != null ? Number(snap.playing_handicap) : null;
  const frozenIndex =
    snap?.frozen_handicap_index != null
      ? Number(snap.frozen_handicap_index)
      : null;

  if (playingHandicap == null && frozenIndex == null) {
    throw new Error(
      "No locked handicap snapshot for this golfer on this league week. Start the week or assign the golfer before scoring."
    );
  }
  if (playingHandicap == null) {
    // Gross-only fallback when ratings were missing at lock time — still freeze index.
    playingHandicap = frozenIndex;
  }

  // Net scoring uses the locked week ratings. Never invent them, and never
  // substitute the 18-hole rating for a nine-hole week.
  const { courseRating, slopeRating } = lockedWeekRatings(snap);
  const netEnabled =
    league.scoring_basis === "net" &&
    playingHandicap != null &&
    weekRatingsAreLocked(courseRating, slopeRating);

  let grossTotal: number | null = null;
  let netTotal: number | null = null;
  let pointsTotal: number | null = null;
  let holesCompleted = 0;
  let complete = false;

  if (league.scoring_format === "points") {
    const result = scoreStablefordRound({
      holeSetup,
      scores: playedScores,
      playingHandicap,
      netEnabled,
      basis: league.scoring_basis === "net" ? "net" : "gross",
    });
    grossTotal = result.grossTotal;
    netTotal = result.netTotal;
    pointsTotal = result.pointsTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  } else {
    const result = scoreStrokePlayRound({
      holeSetup,
      scores: playedScores,
      playingHandicap,
      netEnabled,
    });
    grossTotal = result.grossTotal;
    netTotal = result.netTotal;
    holesCompleted = result.holesCompleted;
    complete = result.complete;
  }

  if (options.submit && !complete) {
    throw new Error(
      "All holes must have scores before the scorecard can be submitted."
    );
  }
  const submitted = Boolean(options.submit && complete);

  const { data: existing } = await supabase
    .from("league_scorecards")
    .select("id, revision, status")
    .eq("league_event_id", options.eventId)
    .eq("golfer_id", options.golferId)
    .maybeSingle();

  if (existing && String(existing.status) === "locked") {
    throw new Error(
      "This league scorecard is locked. Historical corrections require authorized finalized-result permissions."
    );
  }

  const cardPayload = {
    league_id: options.leagueId,
    league_event_id: options.eventId,
    pairing_id: options.pairingId ?? null,
    golfer_id: options.golferId,
    scoring_mode: "individual",
    status: submitted ? "submitted" : "in_progress",
    gross_total: grossTotal,
    net_total: netTotal,
    points_total: pointsTotal,
    holes_completed: holesCompleted,
    playing_handicap: playingHandicap,
    frozen_handicap_index: frozenIndex,
    submitted_at: submitted ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };

  let scorecardId = existing ? String(existing.id) : null;
  if (scorecardId) {
    const { error } = await supabase
      .from("league_scorecards")
      .update(cardPayload)
      .eq("id", scorecardId);
    if (error) {
      console.error("saveLeagueHoleScores update:", error);
      throw new Error("Could not update league scorecard.");
    }
  } else {
    scorecardId = randomUUID();
    const { error } = await supabase.from("league_scorecards").insert({
      id: scorecardId,
      revision: 1,
      ...cardPayload,
    });
    if (error) {
      console.error("saveLeagueHoleScores insert:", error);
      throw new Error("Could not create league scorecard.");
    }
  }

  await supabase
    .from("league_hole_scores")
    .delete()
    .eq("scorecard_id", scorecardId);

  const holeRows = playedScores.map((s) => ({
    id: randomUUID(),
    scorecard_id: scorecardId,
    hole_number: s.hole_number,
    gross: s.gross,
    picked_up: Boolean(s.picked_up),
    revision: 1,
  }));
  if (holeRows.length) {
    const { error } = await supabase
      .from("league_hole_scores")
      .insert(holeRows);
    if (error) {
      console.error("league hole scores:", error);
      throw new Error("Could not save league hole scores.");
    }
  }

  return { scorecardId };
}

export async function loadLeagueScorecard(
  session: ManagerSession,
  options: {
    leagueId: string;
    eventId: string;
    golferId: string;
  }
) {
  const league = await getLeagueForManager(session, options.leagueId);
  if (!league) throw new Error("League not found.");
  const event = requireLeagueEvent(league, options.eventId);
  const supabase = requireSupabase();
  const setupHoles = await getLeagueHoleSetup(session, league, event);
  const setup = { holes: setupHoles };

  const { data: card } = await supabase
    .from("league_scorecards")
    .select(
      "id, golfer_id, status, gross_total, net_total, points_total, holes_completed, revision, pairing_id, playing_handicap"
    )
    .eq("league_event_id", options.eventId)
    .eq("golfer_id", options.golferId)
    .maybeSingle();

  if (!card) {
    return {
      id: null as string | null,
      status: "new",
      revision: 1,
      grossTotal: null as number | null,
      netTotal: null as number | null,
      pointsTotal: null as number | null,
      holesCompleted: 0,
      pairingId: null as string | null,
      playingHandicap: null as number | null,
      scores: [] as HoleScoreInput[],
      holes: setup.holes,
    };
  }

  const { data: holes } = await supabase
    .from("league_hole_scores")
    .select("hole_number, gross, picked_up")
    .eq("scorecard_id", card.id)
    .order("hole_number", { ascending: true });

  return {
    id: String(card.id),
    status: String(card.status),
    revision: Number(card.revision ?? 1),
    grossTotal: card.gross_total == null ? null : Number(card.gross_total),
    netTotal: card.net_total == null ? null : Number(card.net_total),
    pointsTotal: card.points_total == null ? null : Number(card.points_total),
    holesCompleted: Number(card.holes_completed ?? 0),
    pairingId: card.pairing_id ? String(card.pairing_id) : null,
    playingHandicap:
      card.playing_handicap == null ? null : Number(card.playing_handicap),
    scores: scoresForPlayedHoles(
      (holes ?? []).map((h) => ({
        hole_number: Number(h.hole_number),
        gross: h.gross == null ? null : Number(h.gross),
        picked_up: Boolean(h.picked_up),
        conceded: false,
      })),
      setup.holes
    ),
    holes: setup.holes,
  };
}
