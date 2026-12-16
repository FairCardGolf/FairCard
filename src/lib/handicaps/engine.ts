/**
 * Central FairCard Handicap engine helpers.
 * Single calculation path for league finalization, tournament finalization,
 * retroactive corrections, and future mobile-app rounds.
 * Does NOT change differential formulas or selection rules.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  clampFairCardHandicap,
  computeFairCardHandicapFromDifferentials,
} from "@/lib/scoring/faircard-handicap";

export type HandicapHistorySource =
  | "manager_approval"
  | "self_report"
  | "faircard_calculation"
  | "official_import"
  | "system"
  | "manual_adjustment"
  | "league_finalization"
  | "tournament_finalization"
  | "retroactive_correction"
  | "historical_recalculation";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

/**
 * Recalculate FairCard Handicap from active (non-voided) completed golf_rounds
 * with differentials. Skips golfers with handicap_status === 'official'.
 *
 * Manual adjustments update current HCP via append-only history but are not a
 * permanent freeze of the account index; the next eligible finalization may
 * write a faircard_calculation estimate. Competition locks are unaffected.
 */
export async function recalculateGolferFairCardHandicap(options: {
  session: ManagerSession;
  golferId: string;
  clubhouseId: string;
  reason: string;
  source?: HandicapHistorySource;
  relatedLeagueEventId?: string | null;
  relatedTournamentId?: string | null;
  relatedGolfRoundId?: string | null;
}): Promise<{ updated: boolean; previous: number | null; next: number | null }> {
  const supabase = requireSupabase();
  const { data: rounds } = await supabase
    .from("golf_rounds")
    .select("score_differential, played_on, created_at, voided_at, counts_for_handicap")
    .eq("golfer_id", options.golferId)
    .eq("status", "completed")
    .is("voided_at", null)
    .eq("counts_for_handicap", true)
    .not("score_differential", "is", null)
    .order("played_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(20);

  const diffs = (rounds ?? []).map((r) => Number(r.score_differential));
  const nextRaw = computeFairCardHandicapFromDifferentials(diffs, 8);
  if (nextRaw == null) {
    return { updated: false, previous: null, next: null };
  }
  const clamped = clampFairCardHandicap(nextRaw);

  const { data: golfer } = await supabase
    .from("golfers")
    .select("faircard_handicap, handicap_status")
    .eq("id", options.golferId)
    .maybeSingle();
  if (!golfer) return { updated: false, previous: null, next: null };

  // Never overwrite official handicaps via FairCard estimate
  if (golfer.handicap_status === "official") {
    return {
      updated: false,
      previous:
        golfer.faircard_handicap == null
          ? null
          : Number(golfer.faircard_handicap),
      next: null,
    };
  }

  const previous =
    golfer.faircard_handicap == null ? null : Number(golfer.faircard_handicap);
  if (previous != null && previous === clamped) {
    await syncGolferRoundsPlayed(options.golferId);
    return { updated: false, previous, next: clamped };
  }

  const source = options.source ?? "faircard_calculation";
  const { error: histError } = await supabase.from("handicap_history").insert({
    id: randomUUID(),
    golfer_id: options.golferId,
    clubhouse_id: options.clubhouseId,
    previous_handicap: previous,
    new_handicap: clamped,
    manager_id: options.session.id,
    reason: options.reason,
    source,
    scope: "global",
    related_league_event_id: options.relatedLeagueEventId ?? null,
    related_tournament_id: options.relatedTournamentId ?? null,
    related_golf_round_id: options.relatedGolfRoundId ?? null,
  });
  if (histError) {
    console.error("handicap_history insert:", histError);
    return { updated: false, previous, next: clamped };
  }

  const { error: golferError } = await supabase
    .from("golfers")
    .update({
      faircard_handicap: clamped,
      handicap_status: "faircard_calculated",
      updated_at: new Date().toISOString(),
    })
    .eq("id", options.golferId);
  if (golferError) {
    console.error("golfer handicap update:", golferError);
    return { updated: false, previous, next: clamped };
  }

  await syncGolferRoundsPlayed(options.golferId);
  return { updated: true, previous, next: clamped };
}

/** Authoritative rounds_played = count of non-voided completed golf_rounds. */
export async function syncGolferRoundsPlayed(golferId: string): Promise<number> {
  const supabase = requireSupabase();
  const { count, error } = await supabase
    .from("golf_rounds")
    .select("id", { count: "exact", head: true })
    .eq("golfer_id", golferId)
    .eq("status", "completed")
    .is("voided_at", null);
  if (error) {
    console.error("syncGolferRoundsPlayed:", error);
    return 0;
  }
  const n = count ?? 0;
  await supabase
    .from("golfers")
    .update({ rounds_played: n, updated_at: new Date().toISOString() })
    .eq("id", golferId);
  return n;
}

export async function voidGolfRound(options: {
  roundId: string;
  reason: string;
}): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("golf_rounds")
    .update({
      voided_at: new Date().toISOString(),
      void_reason: options.reason,
      status: "void",
    })
    .eq("id", options.roundId)
    .is("voided_at", null);
  if (error) {
    console.error("voidGolfRound:", error);
    throw new Error("Could not void golf round.");
  }
}

/**
 * Manual manager adjustment — append-only history.
 * Does not change any competition handicap snapshots.
 * Policy: not a permanent override; future finalization may recalculate from differentials.
 */
export async function applyManualHandicapAdjustment(options: {
  session: ManagerSession;
  clubhouseId: string;
  golferId: string;
  newHandicap: number;
  reason: string;
}): Promise<{ previous: number | null; next: number }> {
  const reason = options.reason.trim();
  if (reason.length < 3) {
    throw new Error("A reason is required for manual handicap adjustments.");
  }
  const next = clampFairCardHandicap(options.newHandicap);
  const supabase = requireSupabase();

  // Membership must be in this clubhouse
  const { data: membership } = await supabase
    .from("clubhouse_memberships")
    .select("id")
    .eq("clubhouse_id", options.clubhouseId)
    .eq("golfer_id", options.golferId)
    .eq("status", "active")
    .maybeSingle();
  if (!membership) {
    throw new Error("Golfer is not an active member of this clubhouse.");
  }

  const { data: golfer } = await supabase
    .from("golfers")
    .select("faircard_handicap, handicap_status")
    .eq("id", options.golferId)
    .maybeSingle();
  if (!golfer) throw new Error("Golfer not found.");
  if (golfer.handicap_status === "official") {
    throw new Error(
      "Official handicaps cannot be overwritten by a clubhouse manual adjustment."
    );
  }

  const previous =
    golfer.faircard_handicap == null ? null : Number(golfer.faircard_handicap);

  const { error: histError } = await supabase.from("handicap_history").insert({
    id: randomUUID(),
    golfer_id: options.golferId,
    clubhouse_id: options.clubhouseId,
    previous_handicap: previous,
    new_handicap: next,
    manager_id: options.session.id,
    reason,
    source: "manual_adjustment",
    scope: "global",
  });
  if (histError) {
    console.error("manual handicap history:", histError);
    throw new Error("Could not record handicap adjustment.");
  }

  const { error } = await supabase
    .from("golfers")
    .update({
      faircard_handicap: next,
      handicap_status: "manager_approved",
      updated_at: new Date().toISOString(),
    })
    .eq("id", options.golferId);
  if (error) throw new Error("Could not update golfer handicap.");

  return { previous, next };
}
