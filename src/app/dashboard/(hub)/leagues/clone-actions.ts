"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import {
  cloneLeagueForManager,
  previewCloneLeague,
  type CloneLeagueInput,
} from "@/lib/leagues/clone-league";

export type CloneActionResult =
  | { ok: true; id?: string; joinCode?: string; preview?: unknown }
  | { ok: false; message: string };

async function requireLeagueManager() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "leagues.manage");
  return session;
}

export async function previewCloneLeagueAction(
  sourceLeagueId: string,
  input: CloneLeagueInput
): Promise<CloneActionResult> {
  try {
    const session = await requireLeagueManager();
    const preview = await previewCloneLeague(session, sourceLeagueId, input);
    return { ok: true, preview };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not preview the clone.",
    };
  }
}

export async function cloneLeagueAction(
  sourceLeagueId: string,
  input: CloneLeagueInput
): Promise<CloneActionResult> {
  try {
    const session = await requireLeagueManager();
    const league = await cloneLeagueForManager(
      session,
      sourceLeagueId,
      input
    );
    revalidatePath("/dashboard/leagues");
    revalidatePath(`/dashboard/leagues/${league.id}`);
    return { ok: true, id: league.id, joinCode: league.join_code };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not clone the league.",
    };
  }
}
