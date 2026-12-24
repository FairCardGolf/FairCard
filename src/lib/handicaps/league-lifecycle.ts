/**
 * League week competition lifecycle: start (freeze HCP) and finalize (process rounds).
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getPrimaryCourseLayout } from "@/lib/settings/store";
import {
  computeUnroundedCourseHandicap,
  computeUnroundedPlayingHandicap,
  roundMatchPlayHandicap,
  type MatchPlayHandicapRounding,
} from "@/lib/scoring/handicaps";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { processEligibleLeagueHandicaps } from "@/lib/handicaps/league-processing";
import { leagueWeekCourseSide } from "@/lib/live-scoring/league-hole-setup";
import type { League, LeagueEvent } from "@/lib/leagues/types";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

async function requireClubhouse(session: ManagerSession) {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found for this manager.");
  return clubhouse;
}

export type LeagueWeekStartResult = {
  ok: true;
  lockedCount: number;
  alreadyStarted: boolean;
  startedAt: string;
};

/**
 * Start a league week: freeze each participating golfer/guest handicap.
 * Idempotent if already in_progress/finalized (returns alreadyStarted).
 * Concurrent-safe via unique indexes on (event, golfer/guest).
 */
export async function startLeagueWeek(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
}): Promise<LeagueWeekStartResult> {
  const clubhouse = await requireClubhouse(options.session);
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) throw new Error("League week not found.");

  const { findSchedulePairingsInconsistency } = await import(
    "@/lib/schedule/sync-pairings"
  );
  const consistency = await findSchedulePairingsInconsistency(options.eventId);
  if (!consistency.consistent) {
    throw new Error(
      consistency.message ||
        "Schedule and published Pairings are inconsistent. Resolve before starting the week."
    );
  }

  const supabase = requireSupabase();
  const { data: eventRow } = await supabase
    .from("league_events")
    .select("competition_phase, started_at, finalized_at")
    .eq("id", options.eventId)
    .maybeSingle();

  if (eventRow?.finalized_at || eventRow?.competition_phase === "finalized") {
    throw new Error("This league week is already finalized.");
  }
  if (
    eventRow?.started_at ||
    eventRow?.competition_phase === "in_progress" ||
    eventRow?.competition_phase === "ready_to_finalize"
  ) {
    return {
      ok: true,
      lockedCount: 0,
      alreadyStarted: true,
      startedAt: String(eventRow.started_at ?? new Date().toISOString()),
    };
  }

  const { assertEventGolfersEnrolled } = await import(
    "@/lib/schedule/enrollment"
  );
  await assertEventGolfersEnrolled(options.leagueId, options.eventId);

  const layout = await getPrimaryCourseLayout(options.session);
  const {
    findClubhouseTee,
    parForSide,
    resolveTeeRatingsForSide,
  } = await import("@/lib/tournaments/clubhouse-course");
  const courseSide =
    event.course_side ??
    league.course_side ??
    (event.holes === 9 ? "front_nine" : "full_course");
  const tee =
    findClubhouseTee(layout?.tees ?? [], league.tee_selection) ??
    layout?.tees?.[0] ??
    null;
  const sidePar =
    layout?.holes?.length && layout.holes.length > 0
      ? parForSide(layout.holes, courseSide)
      : null;
  const resolvedRatings = resolveTeeRatingsForSide(
    tee,
    courseSide,
    sidePar != null && sidePar > 0 ? sidePar : null
  );
  const holes = (event.holes === 9 ? 9 : 18) as 9 | 18;
  const rawAllowance = Number(league.handicap_allowance_pct ?? 100);
  const allowance =
    Number.isFinite(rawAllowance) && rawAllowance >= 0 && rawAllowance <= 100
      ? rawAllowance
      : 100;
  let matchPlayRounding: MatchPlayHandicapRounding = "standard";
  try {
    const { getLeaguePointsSettings } = await import(
      "@/lib/leagues/points-settings"
    );
    const pts = await getLeaguePointsSettings(
      options.session,
      options.leagueId,
      null
    );
    matchPlayRounding = pts.match_play_handicap_rounding ?? "standard";
  } catch {
    matchPlayRounding = "standard";
  }

  // Prefer structured matchup participants; fall back to pairing players / memberships
  const { data: participants } = await supabase
    .from("league_event_matchup_participants")
    .select(
      "id, actual_golfer_id, guest_golfer_id, original_golfer_id, partnership_id, is_substitute, handicap_snapshot"
    )
    .eq("league_event_id", options.eventId);

  type LockTarget = {
    golferId: string | null;
    guestId: string | null;
    partnershipId: string | null;
    isSubstitute: boolean;
    participantId: string | null;
    guestHandicap: number | null;
  };

  const targets: LockTarget[] = [];
  if (participants?.length) {
    for (const p of participants) {
      targets.push({
        golferId: p.actual_golfer_id ? String(p.actual_golfer_id) : null,
        guestId: p.guest_golfer_id ? String(p.guest_golfer_id) : null,
        partnershipId: p.partnership_id ? String(p.partnership_id) : null,
        isSubstitute: p.is_substitute === true,
        participantId: String(p.id),
        guestHandicap: null,
      });
    }
  } else {
    const { data: pairingPlayers } = await supabase
      .from("league_pairing_players")
      .select("id, player_id, guest_golfer_id, partnership_id, is_substitute")
      .eq("league_event_id", options.eventId);
    for (const p of pairingPlayers ?? []) {
      if (!p.player_id && !p.guest_golfer_id) continue;
      targets.push({
        golferId: p.player_id ? String(p.player_id) : null,
        guestId: p.guest_golfer_id ? String(p.guest_golfer_id) : null,
        partnershipId: p.partnership_id ? String(p.partnership_id) : null,
        isSubstitute: p.is_substitute === true,
        participantId: null,
        guestHandicap: null,
      });
    }
  }

  if (targets.length === 0) {
    throw new Error(
      "No scheduled participants found. Generate the schedule or pairings before starting the week."
    );
  }

  // Load guest handicaps
  const guestIds = targets
    .map((t) => t.guestId)
    .filter((id): id is string => Boolean(id));
  const guestHcp = new Map<string, number | null>();
  if (guestIds.length) {
    const { data: guests } = await supabase
      .from("clubhouse_guest_golfers")
      .select("id, handicap")
      .eq("clubhouse_id", clubhouse.id)
      .in("id", guestIds);
    for (const g of guests ?? []) {
      guestHcp.set(
        String(g.id),
        g.handicap == null ? null : Number(g.handicap)
      );
    }
  }

  const now = new Date().toISOString();
  const snapshots: Array<Record<string, unknown>> = [];

  for (const t of targets) {
    let frozen: number | null = null;
    let sourceStatus: string | null = null;

    if (t.golferId) {
      const { data: golfer } = await supabase
        .from("golfers")
        .select("faircard_handicap, handicap_status, self_reported_handicap")
        .eq("id", t.golferId)
        .maybeSingle();
      frozen =
        golfer?.faircard_handicap != null
          ? Number(golfer.faircard_handicap)
          : golfer?.self_reported_handicap != null
            ? Number(golfer.self_reported_handicap)
            : null;
      sourceStatus = golfer?.handicap_status ?? null;
      if (frozen == null) {
        throw new Error(
          `Cannot start week: a participating golfer is missing a FairCard Handicap. Approve pending handicaps first.`
        );
      }
    } else if (t.guestId) {
      frozen = guestHcp.get(t.guestId) ?? null;
      if (frozen == null) {
        throw new Error(
          "Cannot start week: a guest substitute is missing a manually entered handicap."
        );
      }
      sourceStatus = "guest_manual";
    } else {
      continue;
    }

    let courseHandicap: number | null = null;
    let playingHandicap: number | null = null;
    let payoutPlayingHandicap: number | null = null;
    // Never invent ratings — only use clubhouse side-specific CR/Slope/par.
    const teeRatings =
      resolvedRatings.course_rating != null &&
      resolvedRatings.slope_rating != null &&
      resolvedRatings.tee_par != null
        ? {
            course_rating: Number(resolvedRatings.course_rating),
            slope_rating: Number(resolvedRatings.slope_rating),
            par: Number(resolvedRatings.tee_par),
          }
        : null;
    if (teeRatings) {
      // Decimal payout handicap is frozen separately from rounded match-play PH.
      const unroundedCh = computeUnroundedCourseHandicap(frozen, teeRatings);
      payoutPlayingHandicap = computeUnroundedPlayingHandicap(
        unroundedCh,
        allowance,
        2
      );
      courseHandicap = roundMatchPlayHandicap(unroundedCh, matchPlayRounding);
      playingHandicap = roundMatchPlayHandicap(
        payoutPlayingHandicap,
        matchPlayRounding
      );
    }

    snapshots.push({
      id: randomUUID(),
      golfer_id: t.golferId,
      guest_golfer_id: t.guestId,
      matchup_participant_id: t.participantId,
      partnership_id: t.partnershipId,
      is_substitute: t.isSubstitute,
      source_faircard_handicap: frozen,
      source_handicap_status: sourceStatus,
      frozen_handicap_index: frozen,
      course_handicap: courseHandicap,
      playing_handicap: playingHandicap,
      match_play_playing_handicap: playingHandicap,
      payout_playing_handicap: payoutPlayingHandicap,
      allowance_pct: allowance,
      holes,
      course_rating: teeRatings?.course_rating ?? null,
      slope_rating: teeRatings?.slope_rating ?? null,
      tee_par: teeRatings?.par ?? null,
      tee_selection: league.tee_selection ?? null,
      course_side: courseSide,
    });
  }

  // Freeze points / flight eligibility for this week (idempotent if already set).
  try {
    const { freezePointsSettingsForEvent } = await import(
      "@/lib/leagues/points-settings"
    );
    await freezePointsSettingsForEvent(
      options.session,
      options.leagueId,
      options.eventId
    );
  } catch (freezeErr) {
    console.error("freezePointsSettingsForEvent:", freezeErr);
    // Non-fatal for leagues without points tables yet; Start Week continues.
  }

  const { loadEventScheduleRevision } = await import(
    "@/lib/schedule/atomic-week"
  );
  const expectedRevision = await loadEventScheduleRevision(options.eventId);
  const { data, error } = await supabase.rpc("faircard_start_league_week_tx", {
    p_manager_id: options.session.id,
    p_league_id: options.leagueId,
    p_event_id: options.eventId,
    p_expected_revision: expectedRevision,
    p_snapshots: snapshots,
    p_started_at: now,
  });

  if (error) {
    console.error("startLeagueWeek tx:", error);
    if (
      error.message?.includes("schedule_revision_conflict") ||
      error.hint?.includes("expected=")
    ) {
      throw new Error(
        "This week’s schedule was updated by someone else. Reload and try Start Week again."
      );
    }
    if (error.message?.includes("schedule_pairings_inconsistent")) {
      throw new Error(
        "Schedule and published Pairings are inconsistent. Resolve before starting the week."
      );
    }
    if (error.message?.includes("pairings_not_published")) {
      throw new Error(
        "Publish Pairings from the schedule-synced groups before starting the week."
      );
    }
    if (
      error.message?.includes("faircard_enrollment") ||
      error.hint?.includes("not enrolled")
    ) {
      const { assertEventGolfersEnrolled } = await import(
        "@/lib/schedule/enrollment"
      );
      await assertEventGolfersEnrolled(options.leagueId, options.eventId);
    }
    throw new Error(error.hint || error.message || "Could not start the league week.");
  }

  const row = data as Record<string, unknown> | null;
  return {
    ok: true,
    lockedCount: Number(row?.locked_count ?? snapshots.length),
    alreadyStarted: row?.already_started === true,
    startedAt: String(row?.started_at ?? now),
  };
}

/**
 * Ensure week is started before accepting scores. Atomic with first score path.
 */
export async function ensureLeagueWeekStarted(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
}): Promise<void> {
  await startLeagueWeek(options);
}

/**
 * Nine-hole weeks are ready only when the locked side ratings, or the current
 * side-specific layout ratings before Start Week, include both rating and slope.
 * Eighteen-hole tee ratings are never treated as a nine-hole substitute.
 */
export async function leagueWeekRatingsReady(options: {
  session: ManagerSession;
  league: League;
  event: LeagueEvent;
  started: boolean;
}): Promise<boolean> {
  const supabase = requireSupabase();
  if (options.started) {
    const { data: snaps } = await supabase
      .from("league_event_handicap_snapshots")
      .select("course_rating, slope_rating")
      .eq("league_event_id", options.event.id);
    if (!snaps?.length) return false;
    return snaps.every(
      (snap) => snap.course_rating != null && snap.slope_rating != null
    );
  }

  const layout = await getPrimaryCourseLayout(options.session);
  const { resolveRatingsFromLayout } = await import(
    "@/lib/tournaments/clubhouse-course"
  );
  const side = leagueWeekCourseSide(options.event, options.league.course_side);
  const resolved = resolveRatingsFromLayout(
    layout,
    options.league.tee_selection,
    side
  );
  return resolved.course_rating != null && resolved.slope_rating != null;
}

export type FinalizePreview = {
  expectedParticipants: number;
  expectedScorecards: number;
  submittedScorecards: number;
  incompleteScorecards: number;
  missingScorecards: number;
  eligibleHandicapRounds: number;
  ineligibleHandicapRounds: Array<{ golferId: string | null; reason: string }>;
  substituteRounds: number;
  guestRounds: number;
  outstandingIssues: string[];
  canFinalize: boolean;
};

export async function previewLeagueWeekFinalization(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
}): Promise<FinalizePreview> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) throw new Error("League week not found.");
  const supabase = requireSupabase();

  const { data: snaps } = await supabase
    .from("league_event_handicap_snapshots")
    .select("golfer_id, guest_golfer_id, is_substitute")
    .eq("league_event_id", options.eventId);

  const { data: cards } = await supabase
    .from("league_scorecards")
    .select("id, golfer_id, status, holes_completed, gross_total")
    .eq("league_event_id", options.eventId);

  const registeredSnaps = (snaps ?? []).filter((s) => s.golfer_id);
  const guestSnaps = (snaps ?? []).filter((s) => s.guest_golfer_id);
  const expected = registeredSnaps.length;
  const cardsList = cards ?? [];
  const submitted = cardsList.filter((c) =>
    ["submitted", "needs_review", "returned", "reviewed", "approved", "locked"].includes(
      String(c.status)
    )
  );
  const incomplete = cardsList.filter(
    (c) =>
      String(c.status) === "in_progress" ||
      (Number(c.holes_completed ?? 0) > 0 &&
        Number(c.holes_completed ?? 0) < event.holes)
  );
  const cardGolferIds = new Set(
    cardsList.map((c) => String(c.golfer_id)).filter(Boolean)
  );
  const missing = registeredSnaps.filter(
    (s) => s.golfer_id && !cardGolferIds.has(String(s.golfer_id))
  );

  const outstanding: string[] = [];
  if (!event /* phase */) {
    /* noop */
  }
  const { data: phase } = await supabase
    .from("league_events")
    .select("competition_phase, started_at, finalized_at")
    .eq("id", options.eventId)
    .maybeSingle();
  if (!phase?.started_at) {
    outstanding.push("Week has not been started (handicaps not locked).");
  }
  if (phase?.finalized_at) {
    outstanding.push("Week is already finalized.");
  }
  if (incomplete.length) {
    outstanding.push(`${incomplete.length} incomplete scorecard(s).`);
  }
  if (
    submitted.some((c) =>
      ["submitted", "needs_review", "returned"].includes(String(c.status))
    )
  ) {
    outstanding.push("Some scorecards still need review before finalize.");
  }

  const ratingsReady = await leagueWeekRatingsReady({
    session: options.session,
    league,
    event,
    started: Boolean(phase?.started_at),
  });

  const completeCards = cardsList.filter((c) =>
    ["approved", "locked", "reviewed"].includes(String(c.status))
  );
  const ineligible: FinalizePreview["ineligibleHandicapRounds"] = [];
  if (!ratingsReady) {
    for (const c of completeCards) {
      ineligible.push({
        golferId: c.golfer_id ? String(c.golfer_id) : null,
        reason: "Missing course rating/slope — round history without differential.",
      });
    }
  }

  return {
    expectedParticipants: expected + guestSnaps.length,
    expectedScorecards: expected,
    submittedScorecards: submitted.length,
    incompleteScorecards: incomplete.length,
    missingScorecards: missing.length,
    eligibleHandicapRounds: completeCards.length,
    ineligibleHandicapRounds: ineligible,
    substituteRounds: (snaps ?? []).filter((s) => s.is_substitute).length,
    guestRounds: guestSnaps.length,
    outstandingIssues: outstanding,
    canFinalize:
      Boolean(phase?.started_at) &&
      !phase?.finalized_at &&
      incomplete.length === 0 &&
      !submitted.some((c) =>
        ["submitted", "needs_review", "returned"].includes(String(c.status))
      ),
  };
}

export async function finalizeLeagueWeek(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  confirm: boolean;
}): Promise<
  | {
      ok: true;
      processed: number;
      skipped: number;
      updatedGolfers: number;
    }
  | { ok: false; message: string }
> {
  if (!options.confirm) {
    return { ok: false, message: "Confirmation is required to finalize." };
  }
  const preview = await previewLeagueWeekFinalization(options);
  if (!preview.canFinalize) {
    return {
      ok: false,
      message:
        preview.outstandingIssues.join(" ") ||
        "Week is not ready to finalize.",
    };
  }

  const clubhouse = await requireClubhouse(options.session);
  const supabase = requireSupabase();
  const now = new Date().toISOString();

  // Claim processing lock
  const { data: claimed, error: claimErr } = await supabase
    .from("league_events")
    .update({
      handicap_process_status: "processing",
      updated_at: now,
    })
    .eq("id", options.eventId)
    .in("handicap_process_status", ["not_started", "pending", "error", "partial"])
    .is("finalized_at", null)
    .select("id")
    .maybeSingle();

  if (claimErr || !claimed) {
    const { data: cur } = await supabase
      .from("league_events")
      .select("finalized_at, handicap_process_status")
      .eq("id", options.eventId)
      .maybeSingle();
    if (cur?.finalized_at) {
      return { ok: false, message: "Week is already finalized." };
    }
    if (cur?.handicap_process_status === "processing") {
      return {
        ok: false,
        message: "Finalization is already in progress. Retry shortly if it stalls.",
      };
    }
    if (cur?.handicap_process_status === "processed") {
      return { ok: false, message: "Handicap processing already completed." };
    }
  }

  try {
    const result = await processEligibleLeagueHandicaps({
      session: options.session,
      clubhouseId: clubhouse.id,
      leagueId: options.leagueId,
      eventId: options.eventId,
    });

    // Persist division match points (idempotent). Failures are non-blocking for
    // handicap finalize stamp but are logged; retry finalize re-runs safely.
    try {
      const { calculateAndStoreMatchPointsForWeek } = await import(
        "@/lib/leagues/match-points"
      );
      await calculateAndStoreMatchPointsForWeek({
        session: options.session,
        leagueId: options.leagueId,
        eventId: options.eventId,
      });
    } catch (pointsErr) {
      console.error("match points during finalize:", pointsErr);
    }

    const { loadEventScheduleRevision } = await import(
      "@/lib/schedule/atomic-week"
    );
    const expectedRevision = await loadEventScheduleRevision(options.eventId);
    const { error: finErr } = await supabase.rpc(
      "faircard_finalize_league_week_tx",
      {
        p_manager_id: options.session.id,
        p_league_id: options.leagueId,
        p_event_id: options.eventId,
        p_expected_revision: expectedRevision,
        p_handicap_process_status:
          result.errors > 0 ? "partial" : "processed",
        p_finalized_at: now,
      }
    );

    if (finErr) {
      console.error("finalizeLeagueWeek mark:", finErr);
      await supabase
        .from("league_events")
        .update({ handicap_process_status: "error", updated_at: now })
        .eq("id", options.eventId);
      if (
        finErr.message?.includes("schedule_revision_conflict") ||
        finErr.hint?.includes("expected=")
      ) {
        return {
          ok: false,
          message:
            "This week’s schedule changed during finalization. Reload and retry Finalize Week.",
        };
      }
      return {
        ok: false,
        message: "Handicap processing ran but finalization stamp failed. Retry safely.",
      };
    }

    return {
      ok: true,
      processed: result.processed,
      skipped: result.skipped,
      updatedGolfers: result.updatedGolfers,
    };
  } catch (err) {
    await supabase
      .from("league_events")
      .update({
        handicap_process_status: "error",
        updated_at: new Date().toISOString(),
      })
      .eq("id", options.eventId);
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Finalization failed.",
    };
  }
}
