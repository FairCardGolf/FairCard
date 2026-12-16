/**
 * Process eligible league scorecards into golf_rounds after week finalization.
 * Idempotent per league_scorecard_id (unique active index).
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { computeFairCardDifferential } from "@/lib/scoring/faircard-handicap";
import { recalculateGolferFairCardHandicap } from "@/lib/handicaps/engine";
import { getLeagueForManager } from "@/lib/leagues/store";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export async function processEligibleLeagueHandicaps(options: {
  session: ManagerSession;
  clubhouseId: string;
  leagueId: string;
  eventId: string;
}): Promise<{
  processed: number;
  skipped: number;
  updatedGolfers: number;
  errors: number;
  blockedWithoutRatings: number;
}> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) throw new Error("League week not found.");

  const supabase = requireSupabase();

  // Mark complete individual cards pending if still not_applicable
  await supabase
    .from("league_scorecards")
    .update({
      counts_for_handicap: true,
      handicap_process_status: "pending",
      updated_at: new Date().toISOString(),
    })
    .eq("league_event_id", options.eventId)
    .eq("scoring_mode", "individual")
    .in("status", ["submitted", "approved", "locked", "reviewed"])
    .in("handicap_process_status", ["not_applicable", "error", "awaiting_ratings"]);

  const { data: cards, error } = await supabase
    .from("league_scorecards")
    .select(
      "id, golfer_id, gross_total, net_total, holes_completed, playing_handicap, frozen_handicap_index, handicap_process_status, counts_for_handicap, status, pairing_id"
    )
    .eq("league_event_id", options.eventId)
    .eq("scoring_mode", "individual")
    .eq("counts_for_handicap", true)
    .in("handicap_process_status", ["pending", "awaiting_ratings", "error"]);

  if (error) {
    console.error("processEligibleLeagueHandicaps load:", error);
    throw new Error("Could not load league scorecards for handicap processing.");
  }

  const { data: snaps } = await supabase
    .from("league_event_handicap_snapshots")
    .select(
      "golfer_id, frozen_handicap_index, playing_handicap, course_rating, slope_rating, holes, is_substitute, partnership_id"
    )
    .eq("league_event_id", options.eventId);

  const snapByGolfer = new Map(
    (snaps ?? [])
      .filter((s) => s.golfer_id)
      .map((s) => [String(s.golfer_id), s])
  );

  let processed = 0;
  let skipped = 0;
  let errors = 0;
  let blockedWithoutRatings = 0;
  const touched = new Set<string>();

  for (const card of cards ?? []) {
    if (!card.golfer_id || card.gross_total == null) {
      await supabase
        .from("league_scorecards")
        .update({
          handicap_process_status: "skipped_incomplete",
          handicap_ineligibility_reason: "Missing golfer or gross score",
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      skipped += 1;
      continue;
    }

    const golferId = String(card.golfer_id);
    const snap = snapByGolfer.get(golferId);

    // Idempotency: active golf_round for this scorecard
    const { data: existing } = await supabase
      .from("golf_rounds")
      .select("id")
      .eq("league_scorecard_id", card.id)
      .is("voided_at", null)
      .maybeSingle();
    if (existing) {
      await supabase
        .from("league_scorecards")
        .update({
          handicap_process_status: "processed",
          handicap_processed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      processed += 1;
      continue;
    }

    const holes = (snap?.holes === 9 || event.holes === 9 ? 9 : 18) as 9 | 18;
    const courseRating =
      snap?.course_rating != null ? Number(snap.course_rating) : null;
    const slopeRating =
      snap?.slope_rating != null ? Number(snap.slope_rating) : null;

    let differential: number | null = null;
    if (courseRating == null || slopeRating == null) {
      blockedWithoutRatings += 1;
      await supabase
        .from("league_scorecards")
        .update({
          handicap_process_status: "awaiting_ratings",
          handicap_ineligibility_reason:
            "Course rating and slope required for differential",
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      // Still record history round without differential
    } else {
      const diff = computeFairCardDifferential({
        adjustedGross: Number(card.gross_total),
        courseRating,
        slopeRating,
        holes,
      });
      if (diff.ok) differential = diff.differential;
    }

    const frozen =
      snap?.frozen_handicap_index != null
        ? Number(snap.frozen_handicap_index)
        : card.frozen_handicap_index != null
          ? Number(card.frozen_handicap_index)
          : null;
    const playing =
      snap?.playing_handicap != null
        ? Number(snap.playing_handicap)
        : card.playing_handicap != null
          ? Number(card.playing_handicap)
          : null;

    const { error: roundError } = await supabase.from("golf_rounds").insert({
      id: randomUUID(),
      golfer_id: golferId,
      clubhouse_id: options.clubhouseId,
      league_event_id: options.eventId,
      league_scorecard_id: card.id,
      played_on: event.event_date,
      status: "completed",
      holes,
      gross_score: Number(card.gross_total),
      net_score: card.net_total == null ? null : Number(card.net_total),
      score_differential: differential,
      course_rating: courseRating,
      slope_rating: slopeRating,
      frozen_handicap_index: frozen,
      playing_handicap: playing,
      counts_for_handicap: differential != null,
      ineligibility_reason:
        differential == null
          ? "Missing ratings or differential could not be computed"
          : "",
      is_substitute_round: snap?.is_substitute === true,
      partnership_id: snap?.partnership_id ?? null,
    });

    if (roundError) {
      if (roundError.code === "23505") {
        await supabase
          .from("league_scorecards")
          .update({
            handicap_process_status: "processed",
            handicap_processed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", card.id);
        processed += 1;
        continue;
      }
      console.error("league golf_rounds insert:", roundError);
      await supabase
        .from("league_scorecards")
        .update({
          handicap_process_status: "error",
          handicap_ineligibility_reason: "Insert failed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", card.id);
      errors += 1;
      continue;
    }

    await supabase
      .from("league_scorecards")
      .update({
        handicap_process_status: "processed",
        handicap_processed_at: new Date().toISOString(),
        frozen_handicap_index: frozen,
        updated_at: new Date().toISOString(),
      })
      .eq("id", card.id);

    processed += 1;
    if (differential != null) touched.add(golferId);
  }

  let updatedGolfers = 0;
  for (const golferId of touched) {
    const updated = await recalculateGolferFairCardHandicap({
      session: options.session,
      golferId,
      clubhouseId: options.clubhouseId,
      reason: `League ${league.name} week ${event.week_number} finalization`,
      source: "league_finalization",
      relatedLeagueEventId: options.eventId,
    });
    if (updated.updated) updatedGolfers += 1;
  }

  // Sync rounds_played for processed golfers even if HCP unchanged
  for (const card of cards ?? []) {
    if (card.golfer_id) {
      const { syncGolferRoundsPlayed } = await import("@/lib/handicaps/engine");
      await syncGolferRoundsPlayed(String(card.golfer_id));
    }
  }

  return {
    processed,
    skipped,
    updatedGolfers,
    errors,
    blockedWithoutRatings,
  };
}
