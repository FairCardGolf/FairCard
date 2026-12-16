import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  computeCourseHandicap,
  computePlayingHandicap,
  computeScrambleTeamCourseHandicap,
  computeAlternateShotTeamCourseHandicap,
} from "@/lib/scoring/handicaps";
import { formatCountsForIndividualHandicap } from "@/lib/scoring/index";
import { getTournamentForManager } from "@/lib/tournaments/store";
import type { TournamentFormat } from "@/lib/tournaments/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

/**
 * Officially start a tournament: snapshot and lock each golfer's FairCard Handicap.
 * Course/playing handicaps computed when rating/slope/par are present; otherwise
 * tournament handicap is locked and net scoring stays blocked until ratings exist.
 */
export async function startTournamentForManager(
  session: ManagerSession,
  tournamentId: string
): Promise<{ lockedCount: number; netReady: boolean }> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    throw new Error("This tournament is already finalized.");
  }
  if (tournament.status === "archived" || tournament.status === "completed") {
    throw new Error("Cannot start an archived or completed tournament.");
  }

  const supabase = requireSupabase();
  const { data: regs, error } = await supabase
    .from("tournament_registrations")
    .select("id, golfer_id, tournament_handicap, handicap_locked")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered");
  if (error) throw new Error("Could not load registrations.");

  if (!regs?.length) {
    throw new Error("Register at least one golfer before starting.");
  }

  const tee =
    tournament.course_rating != null &&
    tournament.slope_rating != null &&
    tournament.tee_par != null
      ? {
          course_rating: tournament.course_rating,
          slope_rating: tournament.slope_rating,
          par: tournament.tee_par,
        }
      : null;
  const netReady = tee != null;
  const now = new Date().toISOString();
  let lockedCount = 0;

  for (const reg of regs) {
    const { data: golfer } = await supabase
      .from("golfers")
      .select("faircard_handicap, handicap_status")
      .eq("id", reg.golfer_id)
      .maybeSingle();

    const source =
      golfer?.faircard_handicap == null
        ? null
        : Number(golfer.faircard_handicap);
    if (source == null) {
      throw new Error(
        "Every registered golfer needs a FairCard Handicap before start. Review pending handicaps first."
      );
    }

    let courseHandicap: number | null = null;
    let playingHandicap: number | null = null;
    if (tee) {
      const ch = computeCourseHandicap(source, tee);
      if (ch.ok) {
        courseHandicap = ch.courseHandicap;
        const ph = computePlayingHandicap(
          ch.courseHandicap,
          tournament.handicap_allowance_pct
        );
        if (ph.ok) playingHandicap = ph.playingHandicap;
      }
    }

    const { error: updError } = await supabase
      .from("tournament_registrations")
      .update({
        tournament_handicap: source,
        course_handicap: courseHandicap,
        playing_handicap: playingHandicap,
        handicap_locked: true,
        handicap_locked_at: now,
        updated_at: now,
      })
      .eq("id", reg.id);
    if (updError) throw new Error("Could not lock tournament handicaps.");

    const { data: existingSnap } = await supabase
      .from("tournament_handicap_snapshots")
      .select("id")
      .eq("tournament_id", tournamentId)
      .eq("golfer_id", reg.golfer_id)
      .maybeSingle();
    if (existingSnap) {
      await supabase
        .from("tournament_handicap_snapshots")
        .update({
          registration_id: reg.id,
          source_faircard_handicap: source,
          source_handicap_status: golfer?.handicap_status ?? null,
          tournament_handicap: source,
          course_handicap: courseHandicap,
          playing_handicap: playingHandicap,
          allowance_pct: tournament.handicap_allowance_pct,
          tee_selection: tournament.tee_selection,
          locked_at: now,
          locked_by_manager_id: session.id,
        })
        .eq("id", existingSnap.id);
    } else {
      await supabase.from("tournament_handicap_snapshots").insert({
        tournament_id: tournamentId,
        golfer_id: reg.golfer_id,
        registration_id: reg.id,
        source_faircard_handicap: source,
        source_handicap_status: golfer?.handicap_status ?? null,
        tournament_handicap: source,
        course_handicap: courseHandicap,
        playing_handicap: playingHandicap,
        allowance_pct: tournament.handicap_allowance_pct,
        tee_selection: tournament.tee_selection,
        locked_at: now,
        locked_by_manager_id: session.id,
      });
    }

    lockedCount += 1;
  }

  // Team playing handicaps for scramble / alternate shot
  const format = tournament.tournament_format as TournamentFormat;
  if (
    format === "scramble_2" ||
    format === "scramble_3" ||
    format === "scramble_4" ||
    format === "alternate_shot"
  ) {
    const { data: teams } = await supabase
      .from("tournament_teams")
      .select("id")
      .eq("tournament_id", tournamentId);
    for (const team of teams ?? []) {
      const { data: members } = await supabase
        .from("tournament_registrations")
        .select("course_handicap")
        .eq("tournament_id", tournamentId)
        .eq("team_id", team.id)
        .eq("status", "registered");
      const chs = (members ?? [])
        .map((m) =>
          m.course_handicap == null ? null : Number(m.course_handicap)
        )
        .filter((n): n is number => n != null);
      if (chs.length === 0 || !netReady) continue;
      const teamCh =
        format === "alternate_shot"
          ? computeAlternateShotTeamCourseHandicap(
              chs,
              tournament.handicap_allowance_pct
            )
          : computeScrambleTeamCourseHandicap(
              format,
              chs
            );
      // Stored on members' playing_handicap already from individual calc;
      // team PH is recomputed at scoring time from locked course handicaps.
      void teamCh;
    }
  }

  const { error: startError } = await supabase
    .from("tournaments")
    .update({
      status: "active",
      started_at: now,
      handicaps_locked_at: now,
      updated_at: now,
    })
    .eq("id", tournamentId);
  if (startError) throw new Error("Could not mark tournament as started.");

  // Materialize per-round playing handicaps from the frozen tournament index.
  // Does not change golfers.faircard_handicap; golf_rounds wait until finalize.
  try {
    const refreshed = await getTournamentForManager(session, tournamentId);
    const { ensureTournamentRoundHandicapSnapshots } = await import(
      "@/lib/tournaments/round-handicaps"
    );
    for (const round of refreshed?.rounds ?? []) {
      await ensureTournamentRoundHandicapSnapshots(
        session,
        tournamentId,
        round.id
      );
    }
  } catch (roundSnapErr) {
    console.error("tournament round handicap snapshots:", roundSnapErr);
  }

  return { lockedCount, netReady };
}

export type FinalizationPreview = {
  canFinalize: boolean;
  blockers: string[];
  registeredGolfers: number;
  submittedScorecards: number;
  expectedScorecards: number;
  rounds: number;
};

export async function getFinalizationPreview(
  session: ManagerSession,
  tournamentId: string
): Promise<FinalizationPreview> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();

  const blockers: string[] = [];
  if (!tournament.started_at || !tournament.handicaps_locked_at) {
    blockers.push("Start the tournament and lock handicaps first.");
  }
  if (tournament.finalized_at) {
    blockers.push("Tournament is already finalized.");
  }

  const { count: registered } = await supabase
    .from("tournament_registrations")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .eq("status", "registered");

  const { count: submitted } = await supabase
    .from("tournament_scorecards")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .in("status", ["submitted", "reviewed", "locked"]);

  const rounds = tournament.rounds_count;
  const expected = (registered ?? 0) * rounds;
  if ((registered ?? 0) === 0) {
    blockers.push("No registered golfers.");
  }
  if ((submitted ?? 0) < expected) {
    blockers.push(
      `Missing scorecards: ${submitted ?? 0} submitted, ${expected} expected (${registered ?? 0} golfers × ${rounds} rounds).`
    );
  }

  const { count: inProgress } = await supabase
    .from("tournament_scorecards")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .eq("status", "in_progress");
  if ((inProgress ?? 0) > 0) {
    blockers.push(`${inProgress} scorecard(s) still in progress.`);
  }

  return {
    canFinalize: blockers.length === 0,
    blockers,
    registeredGolfers: registered ?? 0,
    submittedScorecards: submitted ?? 0,
    expectedScorecards: expected,
    rounds,
  };
}

/**
 * Finalize tournament results. Idempotent: re-running an already-finalized
 * tournament returns success without duplicating handicap processing markers.
 */
export async function finalizeTournamentForManager(
  session: ManagerSession,
  tournamentId: string,
  confirmation: string
): Promise<{ alreadyFinalized: boolean }> {
  if (confirmation.trim().toUpperCase() !== "FINALIZE") {
    throw new Error('Type FINALIZE to confirm tournament finalization.');
  }

  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    return { alreadyFinalized: true };
  }

  const preview = await getFinalizationPreview(session, tournamentId);
  if (!preview.canFinalize) {
    throw new Error(preview.blockers.join(" "));
  }

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const format = tournament.tournament_format as TournamentFormat;

  // Lock scorecards
  await supabase
    .from("tournament_scorecards")
    .update({ status: "locked", updated_at: now })
    .eq("tournament_id", tournamentId)
    .in("status", ["submitted", "reviewed"]);

  // Mark eligible individual scorecards for handicap processing
  const counts = formatCountsForIndividualHandicap(format);
  await supabase
    .from("tournament_scorecards")
    .update({
      handicap_process_status: counts ? "pending" : "skipped_team_score",
      updated_at: now,
    })
    .eq("tournament_id", tournamentId)
    .eq("scoring_mode", "individual");

  // Persist provisional → final results from leaderboard aggregates is left to
  // scoring-store consumers; ensure a finalization audit row exists (unique).
  const { data: existingFin } = await supabase
    .from("tournament_finalizations")
    .select("id")
    .eq("tournament_id", tournamentId)
    .maybeSingle();

  if (!existingFin) {
    const { error: finError } = await supabase
      .from("tournament_finalizations")
      .insert({
        id: randomUUID(),
        tournament_id: tournamentId,
        finalized_by_manager_id: session.id,
        finalized_at: now,
        status: "completed",
        notes:
          "Results locked. Eligible individual rounds marked pending for centralized FairCard Handicap processing. Scramble/alternate-shot team scores excluded from individual handicap history.",
      });
    if (finError && finError.code !== "23505") {
      console.error("finalizeTournament:", finError);
      throw new Error("Could not record finalization.");
    }
  }

  const { error } = await supabase
    .from("tournaments")
    .update({
      status: "completed",
      finalized_at: now,
      updated_at: now,
    })
    .eq("id", tournamentId)
    .is("finalized_at", null);

  if (error) throw new Error("Could not finalize tournament.");

  await supabase.from("tournament_score_audits").insert({
    tournament_id: tournamentId,
    manager_id: session.id,
    action: "finalize",
    reason: "Manager confirmed finalization",
    after_json: {
      finalized_at: now,
      eligible_handicap_processing: counts,
    },
  });

  // Centralized FairCard Handicap processing (idempotent). Imported lazily to
  // keep start/finalize usable even if processing tables are mid-migration.
  try {
    const { processEligibleTournamentHandicaps } = await import(
      "@/lib/tournaments/handicap-processing"
    );
    await processEligibleTournamentHandicaps(session, tournamentId);
  } catch (processingError) {
    console.error("post-finalize handicap processing:", processingError);
    // Finalization itself succeeded; processing can be retried.
  }

  return { alreadyFinalized: false };
}
