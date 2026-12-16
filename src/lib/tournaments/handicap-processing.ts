import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { computeFairCardDifferential } from "@/lib/scoring/faircard-handicap";
import { formatCountsForIndividualHandicap } from "@/lib/scoring/index";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { resolveRoundTeeRatings } from "@/lib/tournaments/round-handicaps";
import type { TournamentFormat } from "@/lib/tournaments/types";
import { recalculateGolferFairCardHandicap } from "@/lib/handicaps/engine";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

/**
 * Process eligible locked tournament scorecards into golf_rounds and
 * recalculate FairCard Handicap estimates. Idempotent per scorecard.
 * Each individual tournament round becomes its own golf_rounds row.
 * Does not run until the entire tournament is finalized.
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

    // Idempotency: skip if active golf_round already exists for this scorecard
    const { data: existingRound } = await supabase
      .from("golf_rounds")
      .select("id")
      .eq("tournament_scorecard_id", card.id)
      .is("voided_at", null)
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

    const round =
      tournament.rounds?.find((r) => r.id === card.tournament_round_id) ?? null;
    const tee = round ? resolveRoundTeeRatings(tournament, round) : null;
    const holes = ((round?.holes ?? tournament.holes) === 9 ? 9 : 18) as 9 | 18;

    let differential: number | null = null;
    let frozenIndex: number | null = null;
    let playingHandicap: number | null = null;

    const { data: roundSnap } = await supabase
      .from("tournament_round_handicap_snapshots")
      .select("frozen_handicap_index, playing_handicap")
      .eq("tournament_round_id", card.tournament_round_id)
      .eq("golfer_id", card.golfer_id)
      .maybeSingle();
    if (roundSnap) {
      frozenIndex =
        roundSnap.frozen_handicap_index == null
          ? null
          : Number(roundSnap.frozen_handicap_index);
      playingHandicap =
        roundSnap.playing_handicap == null
          ? null
          : Number(roundSnap.playing_handicap);
    } else {
      const { data: lock } = await supabase
        .from("tournament_handicap_snapshots")
        .select("tournament_handicap, playing_handicap")
        .eq("tournament_id", tournamentId)
        .eq("golfer_id", card.golfer_id)
        .maybeSingle();
      frozenIndex =
        lock?.tournament_handicap == null
          ? null
          : Number(lock.tournament_handicap);
      playingHandicap =
        lock?.playing_handicap == null ? null : Number(lock.playing_handicap);
    }

    if (!tee) {
      blockedWithoutRatings += 1;
      // Still record round history without differential / handicap update
    } else {
      const diff = computeFairCardDifferential({
        adjustedGross: Number(card.gross_total),
        courseRating: tee.course_rating,
        slopeRating: tee.slope_rating,
        holes,
      });
      if (diff.ok) differential = diff.differential;
    }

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
      course_rating: tee?.course_rating ?? null,
      slope_rating: tee?.slope_rating ?? null,
      frozen_handicap_index: frozenIndex,
      playing_handicap: playingHandicap,
      counts_for_handicap: differential != null,
      ineligibility_reason: differential == null ? "missing_tee_ratings" : "",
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
    const updated = await recalculateGolferFairCardHandicap({
      session,
      golferId,
      clubhouseId: clubhouse.id,
      reason: `Tournament ${tournament.name} eligible rounds`,
      source: "tournament_finalization",
      relatedTournamentId: tournamentId,
    });
    if (updated.updated) updatedGolfers += 1;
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

/* recalculateGolferFairCardHandicap imported from @/lib/handicaps/engine */
