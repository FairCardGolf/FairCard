import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { requireScoreEditPermission } from "@/lib/auth/require-manager";
import { saveTournamentHoleScores } from "@/lib/tournaments/scoring-store";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { getLeagueForManager } from "@/lib/leagues/store";
import type { HoleScoreInput } from "@/lib/scoring/types";
import type {
  LiveEventKind,
  ScoreCorrectionInput,
} from "@/lib/live-scoring/types";
import { saveLeagueHoleScores } from "@/lib/live-scoring/league-scoring";
import { assertAuthorizedScorecardMutation } from "@/lib/live-scoring/scorecard-authz";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type CorrectionAuditRow = {
  id: string;
  competitionType: LiveEventKind;
  competitionId: string;
  roundOrEventId: string | null;
  scorecardId: string | null;
  golferId: string | null;
  holeNumber: number | null;
  originalGross: number | null;
  correctedGross: number | null;
  reason: string;
  scorecardStatus: string;
  managerId: string;
  createdAt: string;
  isFinalizedCorrection: boolean;
  payoutReviewRequired: boolean;
};

async function managerCanCorrectFinalized(
  session: ManagerSession,
  clubhouseId: string
): Promise<boolean> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("clubhouse_managers")
    .select("role, can_correct_finalized_results")
    .eq("clubhouse_id", clubhouseId)
    .eq("manager_id", session.id)
    .maybeSingle();
  if (!data) return false;
  if (data.can_correct_finalized_results === true) return true;
  // Owners may be granted later; default remains locked unless flag is set.
  return false;
}

/**
 * Centralized score save for Live Scoring, league, and tournament pages.
 * Tournament path reuses saveTournamentHoleScores (same scoring engine).
 */
export async function saveCompetitionScores(
  session: ManagerSession,
  input: {
    competitionType: LiveEventKind;
    competitionId: string;
    roundOrEventId: string;
    golferId?: string | null;
    teamId?: string | null;
    pairingId?: string | null;
    scores: HoleScoreInput[];
    submit?: boolean;
  }
): Promise<{ scorecardId: string }> {
  // Clubhouse + score-edit role required before any write.
  await requireScoreEditPermission(session);

  if (input.competitionType === "tournament") {
    const tournament = await getTournamentForManager(
      session,
      input.competitionId
    );
    if (!tournament) throw new Error("Tournament not found.");
    const supabase = requireSupabase();
    const { data: round } = await supabase
      .from("tournament_rounds")
      .select("id")
      .eq("id", input.roundOrEventId)
      .eq("tournament_id", input.competitionId)
      .maybeSingle();
    if (!round) throw new Error("Round does not belong to this tournament.");

    return saveTournamentHoleScores(session, {
      tournamentId: input.competitionId,
      roundId: input.roundOrEventId,
      golferId: input.golferId,
      teamId: input.teamId,
      scores: input.scores,
      submit: input.submit,
    });
  }

  const league = await getLeagueForManager(session, input.competitionId);
  if (!league) throw new Error("League not found.");
  if (!league.events?.some((e) => e.id === input.roundOrEventId)) {
    throw new Error("League night does not belong to this league.");
  }

  return saveLeagueHoleScores(session, {
    leagueId: input.competitionId,
    eventId: input.roundOrEventId,
    golferId: input.golferId ?? null,
    pairingId: input.pairingId ?? null,
    scores: input.scores,
    submit: input.submit,
  });
}

/**
 * Single-hole correction with permanent audit history and revision checks.
 * Used by Live Scoring, league/tournament management, and future Results.
 */
export async function applyScoreCorrection(
  session: ManagerSession,
  input: ScoreCorrectionInput
): Promise<{ correctionId: string; scorecardId: string }> {
  const reason = input.reason.trim();
  if (!reason) {
    throw new Error("A correction reason is required.");
  }
  if (
    input.correctedGross != null &&
    (!Number.isFinite(input.correctedGross) ||
      input.correctedGross < 1 ||
      input.correctedGross > 20)
  ) {
    throw new Error("Corrected score must be between 1 and 20.");
  }

  const authz = await assertAuthorizedScorecardMutation(session, {
    competitionType: input.competitionType,
    competitionId: input.competitionId,
    roundOrEventId: input.roundOrEventId,
    scorecardId: input.scorecardId,
  });

  const clubhouseId = authz.clubhouseId;
  const card = authz.scorecard;
  const supabase = requireSupabase();
  const table =
    input.competitionType === "tournament"
      ? "tournament_scorecards"
      : "league_scorecards";
  const holeTable =
    input.competitionType === "tournament"
      ? "tournament_hole_scores"
      : "league_hole_scores";

  const status = String(card.status);
  const revision = Number(card.revision ?? 1);
  if (revision !== input.expectedRevision) {
    throw new Error(
      "This scorecard was updated on another device. Refresh and try again."
    );
  }

  const finalized = authz.finalized;

  if (finalized) {
    const allowed = await managerCanCorrectFinalized(session, clubhouseId);
    if (!allowed) {
      throw new Error(
        "Finalized scores are locked. Historical corrections are disabled until authorized recalculation is enabled for this clubhouse."
      );
    }
    if (!input.confirmFinalized) {
      throw new Error(
        "Confirm that this finalized-result correction may affect competition results, standings, and payouts."
      );
    }
    // Production gate: full historical recalc is not enabled yet.
    // Prefer blocking over partial updates (requirement §9).
    throw new Error(
      "Finalized-result corrections are blocked until full recalculation, handicap rebuild, and payout review flagging are tested. Original results remain locked."
    );
  }

  const requiresReason = [
    "submitted",
    "needs_review",
    "returned",
    "reviewed",
    "approved",
    "locked",
  ].includes(status);
  if (requiresReason && !reason) {
    throw new Error("A correction reason is required for submitted scorecards.");
  }

  const { data: existingHole } = await supabase
    .from(holeTable)
    .select("gross, revision")
    .eq("scorecard_id", input.scorecardId)
    .eq("hole_number", input.holeNumber)
    .maybeSingle();

  const originalGross =
    existingHole?.gross == null ? null : Number(existingHole.gross);

  // Load full hole set, apply correction, re-save through scoring engine.
  const { data: allHoles } = await supabase
    .from(holeTable)
    .select("hole_number, gross, picked_up, conceded")
    .eq("scorecard_id", input.scorecardId)
    .order("hole_number", { ascending: true });

  const scores: HoleScoreInput[] = (allHoles ?? []).map((h) => ({
    hole_number: Number(h.hole_number),
    gross:
      Number(h.hole_number) === input.holeNumber
        ? input.correctedGross
        : h.gross == null
          ? null
          : Number(h.gross),
    picked_up: Boolean(h.picked_up),
    conceded: Boolean(
      "conceded" in h ? (h as { conceded?: boolean }).conceded : false
    ),
  }));

  if (!scores.some((s) => s.hole_number === input.holeNumber)) {
    scores.push({
      hole_number: input.holeNumber,
      gross: input.correctedGross,
      picked_up: false,
      conceded: false,
    });
  }

  const correctionId = randomUUID();
  const { error: auditError } = await supabase.from("score_corrections").insert({
    id: correctionId,
    clubhouse_id: clubhouseId,
    competition_type: input.competitionType,
    league_id:
      input.competitionType === "league" ? input.competitionId : null,
    league_event_id:
      input.competitionType === "league" ? input.roundOrEventId : null,
    tournament_id:
      input.competitionType === "tournament" ? input.competitionId : null,
    tournament_round_id:
      input.competitionType === "tournament" ? input.roundOrEventId : null,
    pairing_id: card.pairing_id ?? null,
    scorecard_id: input.scorecardId,
    golfer_id: card.golfer_id ?? null,
    team_id: card.team_id ?? null,
    hole_number: input.holeNumber,
    original_gross: originalGross,
    corrected_gross: input.correctedGross,
    original_json: { hole: input.holeNumber, gross: originalGross },
    corrected_json: { hole: input.holeNumber, gross: input.correctedGross },
    reason,
    scorecard_status_at_correction: status,
    manager_id: session.id,
    is_finalized_correction: false,
    payout_review_required: false,
    expected_revision: input.expectedRevision,
  });
  if (auditError) {
    console.error("score_corrections insert:", auditError);
    throw new Error("Could not record the correction audit.");
  }

  const saved = await saveCompetitionScores(session, {
    competitionType: input.competitionType,
    competitionId: input.competitionId,
    roundOrEventId: input.roundOrEventId,
    golferId: card.golfer_id ? String(card.golfer_id) : null,
    teamId: card.team_id ? String(card.team_id) : null,
    pairingId: card.pairing_id ? String(card.pairing_id) : null,
    scores,
    submit: false,
  });

  // Bump revision after successful save to protect against concurrent edits.
  await supabase
    .from(table)
    .update({
      revision: revision + 1,
      updated_at: new Date().toISOString(),
      status:
        status === "submitted" || status === "approved" || status === "reviewed"
          ? "needs_review"
          : status,
    })
    .eq("id", input.scorecardId)
    .eq("revision", revision);

  return { correctionId, scorecardId: saved.scorecardId };
}

export async function listScoreCorrections(
  session: ManagerSession,
  options: {
    competitionType: LiveEventKind;
    competitionId: string;
    scorecardId?: string;
  }
): Promise<CorrectionAuditRow[]> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return [];
  const supabase = requireSupabase();

  let query = supabase
    .from("score_corrections")
    .select("*")
    .eq("clubhouse_id", clubhouse.id)
    .eq("competition_type", options.competitionType)
    .order("created_at", { ascending: false })
    .limit(100);

  if (options.competitionType === "tournament") {
    query = query.eq("tournament_id", options.competitionId);
  } else {
    query = query.eq("league_id", options.competitionId);
  }
  if (options.scorecardId) {
    query = query.eq("scorecard_id", options.scorecardId);
  }

  const { data, error } = await query;
  if (error) {
    if (error.code === "42P01") return [];
    console.error("listScoreCorrections:", error);
    throw new Error("Could not load correction history.");
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    competitionType: row.competition_type as LiveEventKind,
    competitionId: String(
      row.competition_type === "tournament" ? row.tournament_id : row.league_id
    ),
    roundOrEventId: String(
      row.tournament_round_id ?? row.league_event_id ?? ""
    ) || null,
    scorecardId: row.scorecard_id ? String(row.scorecard_id) : null,
    golferId: row.golfer_id ? String(row.golfer_id) : null,
    holeNumber: row.hole_number == null ? null : Number(row.hole_number),
    originalGross:
      row.original_gross == null ? null : Number(row.original_gross),
    correctedGross:
      row.corrected_gross == null ? null : Number(row.corrected_gross),
    reason: String(row.reason),
    scorecardStatus: String(row.scorecard_status_at_correction ?? ""),
    managerId: String(row.manager_id),
    createdAt: String(row.created_at),
    isFinalizedCorrection: Boolean(row.is_finalized_correction),
    payoutReviewRequired: Boolean(row.payout_review_required),
  }));
}

export async function setScorecardReviewStatus(
  session: ManagerSession,
  input: {
    competitionType: LiveEventKind;
    competitionId: string;
    scorecardId: string;
    roundOrEventId: string;
    status: "approved" | "returned" | "needs_review" | "reviewed";
    notes?: string;
  }
): Promise<void> {
  const authz = await assertAuthorizedScorecardMutation(session, {
    competitionType: input.competitionType,
    competitionId: input.competitionId,
    roundOrEventId: input.roundOrEventId,
    scorecardId: input.scorecardId,
  });

  if (authz.finalized) {
    throw new Error("Cannot change review status on a finalized scorecard.");
  }

  const supabase = requireSupabase();
  const table =
    input.competitionType === "tournament"
      ? "tournament_scorecards"
      : "league_scorecards";

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: input.status,
    review_notes: input.notes?.trim() ?? "",
    updated_at: now,
  };
  if (input.status === "approved") {
    patch.approved_at = now;
    patch.approved_by_manager_id = session.id;
  }
  if (input.status === "returned") {
    patch.returned_at = now;
  }
  if (input.status === "reviewed") {
    patch.reviewed_at = now;
    patch.reviewed_by_manager_id = session.id;
  }

  // Bind update to competition + round so IDs cannot be swapped across events.
  let query = supabase.from(table).update(patch).eq("id", input.scorecardId);
  if (input.competitionType === "tournament") {
    query = query
      .eq("tournament_id", input.competitionId)
      .eq("tournament_round_id", input.roundOrEventId);
  } else {
    query = query
      .eq("league_id", input.competitionId)
      .eq("league_event_id", input.roundOrEventId);
  }

  const { data: updated, error } = await query.select("id");
  if (error) {
    console.error("setScorecardReviewStatus:", error);
    throw new Error("Could not update scorecard review status.");
  }
  if (!updated?.length) {
    throw new Error("Scorecard update rejected — relationship check failed.");
  }
}
