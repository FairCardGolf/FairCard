"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import {
  applyScoreCorrection,
  listScoreCorrections,
  saveCompetitionScores,
  setScorecardReviewStatus,
} from "@/lib/live-scoring/corrections";
import type { HoleScoreInput } from "@/lib/scoring/types";
import type {
  LiveEventKind,
  ScoreCorrectionInput,
} from "@/lib/live-scoring/types";

export type ActionResult =
  | { ok: true; id?: string; correctionId?: string }
  | { ok: false; message: string };

async function requireScoreEditor() {
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "scoring.edit");
  return session;
}

function revalidateScoring(competitionType: LiveEventKind, competitionId: string) {
  revalidatePath("/dashboard/scoring");
  if (competitionType === "tournament") {
    revalidatePath(`/dashboard/tournaments/${competitionId}`);
  } else {
    revalidatePath(`/dashboard/leagues/${competitionId}`);
  }
  revalidatePath("/dashboard");
}

export async function saveLiveScoresAction(input: {
  competitionType: LiveEventKind;
  competitionId: string;
  roundOrEventId: string;
  golferId?: string | null;
  teamId?: string | null;
  pairingId?: string | null;
  scores: HoleScoreInput[];
  submit?: boolean;
}): Promise<ActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireScoreEditor();
    const result = await saveCompetitionScores(session, input);
    revalidateScoring(input.competitionType, input.competitionId);
    return { ok: true, id: result.scorecardId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not save scores.",
    };
  }
}

export async function applyScoreCorrectionAction(
  input: ScoreCorrectionInput
): Promise<ActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireScoreEditor();
    const result = await applyScoreCorrection(session, input);
    revalidateScoring(input.competitionType, input.competitionId);
    return {
      ok: true,
      id: result.scorecardId,
      correctionId: result.correctionId,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not apply score correction.",
    };
  }
}

export async function setScorecardReviewAction(input: {
  competitionType: LiveEventKind;
  competitionId: string;
  scorecardId: string;
  roundOrEventId: string;
  status: "approved" | "returned" | "needs_review" | "reviewed";
  notes?: string;
}): Promise<ActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireScoreEditor();
    await setScorecardReviewStatus(session, input);
    revalidateScoring(input.competitionType, input.competitionId);
    return { ok: true, id: input.scorecardId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update review status.",
    };
  }
}

export async function listCorrectionsAction(input: {
  competitionType: LiveEventKind;
  competitionId: string;
  scorecardId?: string;
}) {
  try {
    const session = await requireVerifiedManager();
    const rows = await listScoreCorrections(session, input);
    return { ok: true as const, rows };
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not load correction history.",
      rows: [],
    };
  }
}
