/**
 * Per-round playing handicaps derived from the tournament-wide frozen index.
 * Does not change golfers.faircard_handicap or tournament_handicap_snapshots.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  computeCourseHandicap,
  computePlayingHandicap,
  type CourseTeeRatings,
} from "@/lib/scoring/handicaps";
import { getTournamentForManager } from "@/lib/tournaments/store";
import type { Tournament, TournamentRound } from "@/lib/tournaments/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export function resolveRoundTeeRatings(
  tournament: Tournament,
  round: TournamentRound
): CourseTeeRatings | null {
  const course_rating =
    round.course_rating != null
      ? Number(round.course_rating)
      : tournament.course_rating != null
        ? Number(tournament.course_rating)
        : null;
  const slope_rating =
    round.slope_rating != null
      ? Number(round.slope_rating)
      : tournament.slope_rating != null
        ? Number(tournament.slope_rating)
        : null;
  const par =
    round.tee_par != null
      ? Number(round.tee_par)
      : tournament.tee_par != null
        ? Number(tournament.tee_par)
        : null;
  if (course_rating == null || slope_rating == null || par == null) return null;
  return { course_rating, slope_rating, par };
}

/**
 * Ensure every registered locked golfer has a round-level PH snapshot
 * computed from the frozen tournament index + this round's tee ratings.
 */
export async function ensureTournamentRoundHandicapSnapshots(
  session: ManagerSession,
  tournamentId: string,
  roundId: string
): Promise<{ created: number; reused: number }> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const round = tournament.rounds?.find((r) => r.id === roundId);
  if (!round) throw new Error("Tournament round not found.");

  const supabase = requireSupabase();
  const { data: locks } = await supabase
    .from("tournament_handicap_snapshots")
    .select(
      "golfer_id, tournament_handicap, allowance_pct, tee_selection"
    )
    .eq("tournament_id", tournamentId);

  if (!locks?.length) {
    throw new Error(
      "Start the tournament to freeze FairCard Handicap indexes before scoring a round."
    );
  }

  const tee = resolveRoundTeeRatings(tournament, round);
  let created = 0;
  let reused = 0;

  for (const lock of locks) {
    const frozen = Number(lock.tournament_handicap);
    let courseHandicap: number | null = null;
    let playingHandicap: number | null = null;
    if (tee) {
      const ch = computeCourseHandicap(frozen, tee);
      if (ch.ok) {
        courseHandicap = ch.courseHandicap;
        const allowance =
          lock.allowance_pct != null
            ? Number(lock.allowance_pct)
            : tournament.handicap_allowance_pct;
        const ph = computePlayingHandicap(ch.courseHandicap, allowance);
        if (ph.ok) playingHandicap = ph.playingHandicap;
      }
    } else {
      // No ratings — fall back to frozen index as playing for gross-friendly path
      playingHandicap = frozen;
    }

    const { data: existing } = await supabase
      .from("tournament_round_handicap_snapshots")
      .select("id")
      .eq("tournament_round_id", roundId)
      .eq("golfer_id", lock.golfer_id)
      .maybeSingle();

    if (existing) {
      await supabase
        .from("tournament_round_handicap_snapshots")
        .update({
          frozen_handicap_index: frozen,
          course_handicap: courseHandicap,
          playing_handicap: playingHandicap,
          course_rating: tee?.course_rating ?? null,
          slope_rating: tee?.slope_rating ?? null,
          tee_par: tee?.par ?? null,
          tee_selection: round.tee_selection ?? tournament.tee_selection,
          allowance_pct:
            lock.allowance_pct != null
              ? Number(lock.allowance_pct)
              : tournament.handicap_allowance_pct,
        })
        .eq("id", existing.id);
      reused += 1;
      continue;
    }

    const { error } = await supabase
      .from("tournament_round_handicap_snapshots")
      .insert({
        id: randomUUID(),
        tournament_id: tournamentId,
        tournament_round_id: roundId,
        golfer_id: lock.golfer_id,
        frozen_handicap_index: frozen,
        course_handicap: courseHandicap,
        playing_handicap: playingHandicap,
        course_rating: tee?.course_rating ?? null,
        slope_rating: tee?.slope_rating ?? null,
        tee_par: tee?.par ?? null,
        tee_selection: round.tee_selection ?? tournament.tee_selection,
        allowance_pct:
          lock.allowance_pct != null
            ? Number(lock.allowance_pct)
            : tournament.handicap_allowance_pct,
      });
    if (error && error.code !== "23505") {
      console.error("round handicap snapshot:", error);
      throw new Error("Could not create round handicap snapshots.");
    }
    created += 1;
  }

  return { created, reused };
}

export async function getRoundPlayingHandicap(options: {
  tournamentId: string;
  roundId: string;
  golferId: string;
}): Promise<{
  frozenIndex: number | null;
  playingHandicap: number | null;
  courseRating: number | null;
  slopeRating: number | null;
}> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("tournament_round_handicap_snapshots")
    .select(
      "frozen_handicap_index, playing_handicap, course_rating, slope_rating"
    )
    .eq("tournament_round_id", options.roundId)
    .eq("golfer_id", options.golferId)
    .maybeSingle();
  if (data) {
    return {
      frozenIndex:
        data.frozen_handicap_index == null
          ? null
          : Number(data.frozen_handicap_index),
      playingHandicap:
        data.playing_handicap == null ? null : Number(data.playing_handicap),
      courseRating:
        data.course_rating == null ? null : Number(data.course_rating),
      slopeRating:
        data.slope_rating == null ? null : Number(data.slope_rating),
    };
  }
  // Fallback to tournament-level lock (single-round tournaments)
  const { data: lock } = await supabase
    .from("tournament_handicap_snapshots")
    .select("tournament_handicap, playing_handicap")
    .eq("tournament_id", options.tournamentId)
    .eq("golfer_id", options.golferId)
    .maybeSingle();
  return {
    frozenIndex:
      lock?.tournament_handicap == null
        ? null
        : Number(lock.tournament_handicap),
    playingHandicap:
      lock?.playing_handicap == null ? null : Number(lock.playing_handicap),
    courseRating: null,
    slopeRating: null,
  };
}
