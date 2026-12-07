import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import {
  clampFairCardHandicap,
  computeFairCardDifferential,
  computeFairCardHandicapFromDifferentials,
} from "@/lib/scoring/faircard-handicap";
import { formatCountsForIndividualHandicap } from "@/lib/scoring/index";
import { getTournamentForManager } from "@/lib/tournaments/store";
import type { TournamentFormat } from "@/lib/tournaments/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

/**
 * Process eligible locked tournament scorecards into golf_rounds and
 * recalculate FairCard Handicap estimates. Idempotent per scorecard.
 * Scramble / alternate-shot team scores are never processed.
 */
export async function processEligibleTournamentHandicaps(
  session: ManagerSession,
  tournamentId: string
): Promise<{
  processed: number;
  skipped: number;
  updatedGolfers: number;
  blockedWithoutRatings: number;
}> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (!tournament.finalized_at) {
    throw new Error("Finalize the tournament before processing handicaps.");
  }

  const format = tournament.tournament_format as TournamentFormat;
  if (!formatCountsForIndividualHandicap(format)) {
    return {
      processed: 0,
      skipped: 0,
      updatedGolfers: 0,
      blockedWithoutRatings: 0,
    };
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse?.id) throw new Error("Clubhouse not found.");

  const supabase = requireSupabase();
  const { data: cards, error } = await supabase
    .from("tournament_scorecards")
    .select(
      "id, golfer_id, tournament_round_id, gross_total, net_total, holes_completed, handicap_process_status, counts_for_handicap, status"
    )
    .eq("tournament_id", tournamentId)
    .eq("scoring_mode", "individual")
    .eq("counts_for_handicap", true)
    .eq("handicap_process_status", "pending");

  if (error) {
    console.error("processEligibleTournamentHandicaps:", error);
    throw new Error("Could not load scorecards for handicap processing.");
  }

  const ratingsReady =
    tournament.course_rating != null && tournament.slope_rating != null;
  let processed = 0;
  let skipped = 0;
  let blockedWithoutRatings = 0;
  const touchedGolfers = new Set<string>();

  for (const card of cards ?? []) {
    if (!card.golfer_id || card.gross_total == null) {
      await supabase
        .from("tournament_scorecards")
        .update({
          handicap_process_status: "skipped_incomplete",
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      skipped += 1;
      continue;
    }

    // Idempotency: skip if golf_round already exists for this scorecard
    const { data: existingRound } = await supabase
      .from("golf_rounds")
      .select("id")
      .eq("tournament_scorecard_id", card.id)
      .maybeSingle();
    if (existingRound) {
      await supabase
        .from("tournament_scorecards")
        .update({
          handicap_process_status: "processed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      processed += 1;
      continue;
    }

    const holes = (tournament.holes === 9 ? 9 : 18) as 9 | 18;
    let differential: number | null = null;

    if (!ratingsReady) {
      blockedWithoutRatings += 1;
      // Still record the round history without differential / handicap update
    } else {
      const diff = computeFairCardDifferential({
        adjustedGross: Number(card.gross_total),
        courseRating: tournament.course_rating!,
        slopeRating: tournament.slope_rating!,
        holes,
      });
      if (diff.ok) differential = diff.differential;
    }

    const { data: round } = await supabase
      .from("tournament_rounds")
      .select("round_date")
      .eq("id", card.tournament_round_id)
      .maybeSingle();

    const { error: roundError } = await supabase.from("golf_rounds").insert({
      id: randomUUID(),
      golfer_id: card.golfer_id,
      clubhouse_id: clubhouse.id,
      tournament_id: tournamentId,
      tournament_scorecard_id: card.id,
      played_on: round?.round_date ?? tournament.start_date,
      status: "completed",
      holes,
      gross_score: Number(card.gross_total),
      net_score: card.net_total == null ? null : Number(card.net_total),
      score_differential: differential,
      course_rating: tournament.course_rating ?? null,
      slope_rating: tournament.slope_rating ?? null,
    });

    if (roundError) {
      if (roundError.code === "23505") {
        // Concurrent duplicate — treat as processed
        await supabase
          .from("tournament_scorecards")
          .update({
            handicap_process_status: "processed",
            updated_at: new Date().toISOString(),
          })
          .eq("id", card.id);
        processed += 1;
        continue;
      }
      console.error("golf_rounds insert:", roundError);
      await supabase
        .from("tournament_scorecards")
        .update({
          handicap_process_status: "error",
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      skipped += 1;
      continue;
    }

    await supabase
      .from("tournament_scorecards")
      .update({
        handicap_process_status: "processed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", card.id);

    processed += 1;
    if (differential != null) {
      touchedGolfers.add(String(card.golfer_id));
    }
  }

  let updatedGolfers = 0;
  for (const golferId of touchedGolfers) {
    const updated = await recalculateGolferFairCardHandicap(
      session,
      golferId,
      clubhouse.id,
      `Tournament ${tournament.name} eligible rounds`
    );
    if (updated) updatedGolfers += 1;
  }

  return {
    processed,
    skipped,
    updatedGolfers,
    blockedWithoutRatings,
  };
}

export async function getTournamentHandicapProcessSummary(
  session: ManagerSession,
  tournamentId: string
): Promise<{
  processed: number;
  pending: number;
  skipped: number;
  errors: number;
}> {
  await getTournamentForManager(session, tournamentId);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("tournament_scorecards")
    .select("handicap_process_status")
    .eq("tournament_id", tournamentId);
  if (error) {
    if (error.code === "42P01") {
      return { processed: 0, pending: 0, skipped: 0, errors: 0 };
    }
    throw new Error("Could not load handicap processing status.");
  }
  let processed = 0;
  let pending = 0;
  let skipped = 0;
  let errors = 0;
  for (const row of data ?? []) {
    const status = String(row.handicap_process_status ?? "");
    if (status === "processed") processed += 1;
    else if (status === "pending") pending += 1;
    else if (status === "error") errors += 1;
    else if (status.startsWith("skipped")) skipped += 1;
  }
  return { processed, pending, skipped, errors };
}

async function recalculateGolferFairCardHandicap(
  session: ManagerSession,
  golferId: string,
  clubhouseId: string,
  reason: string
): Promise<boolean> {
  const supabase = requireSupabase();
  const { data: rounds } = await supabase
    .from("golf_rounds")
    .select("score_differential, played_on, created_at")
    .eq("golfer_id", golferId)
    .eq("status", "completed")
    .not("score_differential", "is", null)
    .order("played_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(20);

  const diffs = (rounds ?? []).map((r) => Number(r.score_differential));
  const next = computeFairCardHandicapFromDifferentials(diffs, 8);
  if (next == null) return false;
  const clamped = clampFairCardHandicap(next);

  const { data: golfer } = await supabase
    .from("golfers")
    .select("faircard_handicap, handicap_status")
    .eq("id", golferId)
    .maybeSingle();
  if (!golfer) return false;

  const previous =
    golfer.faircard_handicap == null ? null : Number(golfer.faircard_handicap);
  if (previous != null && previous === clamped) return false;

  // Do not overwrite official handicaps via FairCard estimate
  if (golfer.handicap_status === "official") return false;

  const { error: histError } = await supabase.from("handicap_history").insert({
    golfer_id: golferId,
    clubhouse_id: clubhouseId,
    previous_handicap: previous,
    new_handicap: clamped,
    manager_id: session.id,
    reason,
    source: "faircard_calculation",
    scope: "global",
  });
  if (histError) {
    console.error("handicap_history insert:", histError);
    return false;
  }

  const { error: golferError } = await supabase
    .from("golfers")
    .update({
      faircard_handicap: clamped,
      handicap_status: "faircard_calculated",
      updated_at: new Date().toISOString(),
    })
    .eq("id", golferId);
  if (golferError) {
    console.error("golfer handicap update:", golferError);
    return false;
  }
  return true;
}
