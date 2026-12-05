"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  archiveTournamentForManager,
  createTournamentForManager,
  duplicateTournamentForManager,
  regenerateTournamentJoinCode,
  updateTournamentForManager,
} from "@/lib/tournaments/store";
import type { TournamentInput } from "@/lib/tournaments/types";
import { validateTournamentInput } from "@/lib/tournaments/validation";

export type ActionResult =
  | { ok: true; id?: string; joinCode?: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

async function requireSession() {
  const session = await getSession();
  if (!session) throw new Error("Unauthorized");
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
    const session = await requireSession();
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
    const session = await requireSession();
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
    const session = await requireSession();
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
    const session = await requireSession();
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
  tournamentId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const joinCode = await regenerateTournamentJoinCode(session, tournamentId);
    revalidateTournament(tournamentId);
    return { ok: true, id: tournamentId, joinCode };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not regenerate the join code.",
    };
  }
}
