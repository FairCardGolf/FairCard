"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import {
  archiveTournamentForManager,
  createTournamentForManager,
  duplicateTournamentForManager,
  updateTournamentForManager,
  updateTournamentRoundConfig,
  type TournamentRoundConfigInput,
} from "@/lib/tournaments/store";
import {
  assignGolferToTeam,
  createTournamentTeam,
  registerGolferForTournament,
  searchClubhouseGolfersForTournament,
  withdrawGolferFromTournament,
} from "@/lib/tournaments/players";
import {
  generateAutomaticPairings,
  publishTournamentPairings,
  updatePairingTeeTime,
} from "@/lib/tournaments/pairings-store";
import { saveCompetitionScores } from "@/lib/live-scoring/corrections";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import { saveTournamentCourseSetup } from "@/lib/tournaments/course-setup";
import {
  createTournamentDivision,
  deleteTournamentDivision,
  updateTournamentDivision,
} from "@/lib/tournaments/divisions";
import {
  createTournamentMatch,
  scoreTournamentMatch,
} from "@/lib/tournaments/matches";
import { processEligibleTournamentHandicaps } from "@/lib/tournaments/handicap-processing";
import {
  finalizeTournamentForManager,
  getFinalizationPreview,
  startTournamentForManager,
} from "@/lib/tournaments/lifecycle";
import type { HoleScoreInput, HoleSetup } from "@/lib/scoring/types";
import type { TournamentInput } from "@/lib/tournaments/types";
import { validateTournamentInput } from "@/lib/tournaments/validation";

export type ActionResult =
  | {
      ok: true;
      id?: string;
      joinCode?: string;
      matchId?: string;
      resultLabel?: string;
      processed?: number;
      updatedGolfers?: number;
    }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

async function requireSession() {
  await assertSameOriginMutation();
  return requireVerifiedManager();
}

async function requireTournamentManager() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "tournaments.manage");
  return session;
}

async function requireScoreEditor() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "scoring.edit");
  return session;
}

function revalidateTournament(id: string) {
  revalidatePath("/dashboard/tournaments");
  revalidatePath(`/dashboard/tournaments/${id}`);
  revalidatePath("/dashboard");
}

export async function createTournamentAction(
  input: Partial<TournamentInput>
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const validated = validateTournamentInput(input);
    if (!validated.ok) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: validated.fieldErrors,
      };
    }
    const tournament = await createTournamentForManager(
      session,
      validated.data
    );
    revalidateTournament(tournament.id);
    return { ok: true, id: tournament.id, joinCode: tournament.join_code };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not create the tournament.",
    };
  }
}

export async function updateTournamentAction(
  tournamentId: string,
  input: Partial<TournamentInput>
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const validated = validateTournamentInput(input);
    if (!validated.ok) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: validated.fieldErrors,
      };
    }
    await updateTournamentForManager(session, tournamentId, validated.data);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update the tournament.",
    };
  }
}

export async function duplicateTournamentAction(
  tournamentId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const copy = await duplicateTournamentForManager(session, tournamentId);
    revalidateTournament(copy.id);
    return { ok: true, id: copy.id, joinCode: copy.join_code };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not duplicate the tournament.",
    };
  }
}

export async function archiveTournamentAction(
  tournamentId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await archiveTournamentForManager(session, tournamentId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not archive the tournament.",
    };
  }
}

export async function regenerateTournamentJoinCodeAction(
  _tournamentId: string
): Promise<ActionResult> {
  return {
    ok: false,
    message:
      "Tournament join codes are permanent and cannot be changed or regenerated.",
  };
}

export async function searchTournamentGolfersAction(
  query: string
): Promise<
  Array<{
    id: string;
    displayName: string;
    playerCode: string;
    email: string | null;
    handicapLabel: string;
  }>
> {
  try {
    const session = await requireSession();
    return await searchClubhouseGolfersForTournament(session, query);
  } catch {
    return [];
  }
}

export async function registerTournamentPlayerAction(
  tournamentId: string,
  golferId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await registerGolferForTournament(session, tournamentId, golferId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not add golfer.",
    };
  }
}

export async function withdrawTournamentPlayerAction(
  tournamentId: string,
  golferId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await withdrawGolferFromTournament(session, tournamentId, golferId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not remove golfer.",
    };
  }
}

export async function createTournamentTeamAction(
  tournamentId: string,
  name: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const team = await createTournamentTeam(session, tournamentId, name);
    revalidateTournament(tournamentId);
    return { ok: true, id: team.id };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not create team.",
    };
  }
}

export async function assignTournamentTeamAction(
  tournamentId: string,
  golferId: string,
  teamId: string | null
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await assignGolferToTeam(session, tournamentId, golferId, teamId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not assign team.",
    };
  }
}

export async function generateTournamentPairingsAction(
  tournamentId: string,
  roundId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await generateAutomaticPairings(session, tournamentId, roundId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not generate pairings.",
    };
  }
}

export async function publishTournamentPairingsAction(
  tournamentId: string,
  roundId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await publishTournamentPairings(session, tournamentId, roundId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not publish pairings.",
    };
  }
}

export async function updateTournamentPairingTeeTimeAction(
  tournamentId: string,
  pairingId: string,
  teeTime: string,
  startingHole?: number | null
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await updatePairingTeeTime(
      session,
      tournamentId,
      pairingId,
      teeTime,
      startingHole
    );
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update tee time.",
    };
  }
}

export async function saveTournamentScoresAction(
  tournamentId: string,
  roundId: string,
  payload: {
    golferId?: string | null;
    teamId?: string | null;
    scores: HoleScoreInput[];
    submit?: boolean;
  }
): Promise<ActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireScoreEditor();
    // Centralized scoring/correction backend (same path as Live Scoring).
    const result = await saveCompetitionScores(session, {
      competitionType: "tournament",
      competitionId: tournamentId,
      roundOrEventId: roundId,
      golferId: payload.golferId,
      teamId: payload.teamId,
      scores: payload.scores,
      submit: payload.submit,
    });
    revalidateTournament(tournamentId);
    revalidatePath("/dashboard/scoring");
    return { ok: true, id: result.scorecardId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not save scores.",
    };
  }
}

export async function saveTournamentScorecardAction(
  tournamentId: string,
  payload: {
    roundId: string;
    golferId?: string | null;
    teamId?: string | null;
    scores: HoleScoreInput[];
    submit?: boolean;
  }
): Promise<ActionResult> {
  return saveTournamentScoresAction(tournamentId, payload.roundId, payload);
}

export async function saveTournamentCourseSetupAction(
  tournamentId: string,
  input: {
    course_rating: number | null;
    slope_rating: number | null;
    tee_par: number | null;
    holes: HoleSetup[];
  }
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await saveTournamentCourseSetup(session, tournamentId, input);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not save course setup.",
    };
  }
}

export async function updateTournamentRoundConfigAction(
  tournamentId: string,
  roundId: string,
  input: TournamentRoundConfigInput
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await assertSameOriginMutation();
    await updateTournamentRoundConfig(session, tournamentId, roundId, input);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update tournament round.",
    };
  }
}

export async function createTournamentDivisionAction(
  tournamentId: string,
  input: {
    name: string;
    description?: string;
    handicapMin?: number | null;
    handicapMax?: number | null;
    teeSelection?: string | null;
  }
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const row = await createTournamentDivision(session, tournamentId, input);
    revalidateTournament(tournamentId);
    return { ok: true, id: row.id };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not create flight.",
    };
  }
}

export async function updateTournamentDivisionAction(
  tournamentId: string,
  divisionId: string,
  input: {
    name: string;
    description?: string;
    handicapMin?: number | null;
    handicapMax?: number | null;
    sortOrder?: number;
    teeSelection?: string | null;
  }
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await updateTournamentDivision(
      session,
      tournamentId,
      divisionId,
      input
    );
    revalidateTournament(tournamentId);
    return { ok: true, id: divisionId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update flight.",
    };
  }
}

export async function deleteTournamentDivisionAction(
  tournamentId: string,
  divisionId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    await deleteTournamentDivision(session, tournamentId, divisionId);
    revalidateTournament(tournamentId);
    return { ok: true, id: divisionId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not delete flight.",
    };
  }
}

export async function createTournamentMatchAction(
  tournamentId: string,
  input: { roundId: string; playerAId: string; playerBId: string }
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const match = await createTournamentMatch(
      session,
      tournamentId,
      input.roundId,
      input.playerAId,
      input.playerBId
    );
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId, matchId: match.id };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not create match.",
    };
  }
}

export async function scoreTournamentMatchAction(
  tournamentId: string,
  matchId: string,
  input: {
    playerAScores: HoleScoreInput[];
    playerBScores: HoleScoreInput[];
    matchConcededBy?: "a" | "b" | null;
  }
): Promise<ActionResult> {
  try {
    const session = await requireScoreEditor();
    const result = await scoreTournamentMatch(
      session,
      tournamentId,
      matchId,
      input
    );
    revalidateTournament(tournamentId);
    return {
      ok: true,
      id: matchId,
      resultLabel: result.resultLabel,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not score match.",
    };
  }
}

export async function processTournamentHandicapsAction(
  tournamentId: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const result = await processEligibleTournamentHandicaps(
      session,
      tournamentId
    );
    revalidateTournament(tournamentId);
    return {
      ok: true,
      id: tournamentId,
      processed: result.processed,
      updatedGolfers: result.updatedGolfers,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not process handicaps.",
    };
  }
}

export async function startTournamentAction(
  tournamentId: string
): Promise<ActionResult & { netReady?: boolean; lockedCount?: number }> {
  try {
    const session = await requireTournamentManager();
    const result = await startTournamentForManager(session, tournamentId);
    revalidateTournament(tournamentId);
    return {
      ok: true,
      id: tournamentId,
      netReady: result.netReady,
      lockedCount: result.lockedCount,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not start the tournament.",
    };
  }
}

export async function getFinalizationPreviewAction(tournamentId: string) {
  try {
    const session = await requireSession();
    return {
      ok: true as const,
      preview: await getFinalizationPreview(session, tournamentId),
    };
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not load finalization status.",
    };
  }
}

export async function finalizeTournamentAction(
  tournamentId: string,
  confirmation: string
): Promise<ActionResult> {
  try {
    const session = await requireTournamentManager();
    const result = await finalizeTournamentForManager(
      session,
      tournamentId,
      confirmation
    );
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId, ...(result as object) };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not finalize the tournament.",
    };
  }
}
