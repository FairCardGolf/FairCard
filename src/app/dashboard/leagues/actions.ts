"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  archiveLeagueForManager,
  createLeagueForManager,
  duplicateLeagueForManager,
  updateLeagueEventForManager,
  updateLeagueForManager,
} from "@/lib/leagues/store";
import type { EventStatus, LeagueInput } from "@/lib/leagues/types";
import { validateLeagueInput } from "@/lib/leagues/validation";

export type ActionResult =
  | { ok: true; id?: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

async function requireSession() {
  const session = await getSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session;
}

export async function createLeagueAction(
  input: Partial<LeagueInput>
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const validated = validateLeagueInput(input);
    if (!validated.ok) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: validated.fieldErrors as Record<string, string>,
      };
    }
    const league = await createLeagueForManager(session, validated.data);
    revalidatePath("/dashboard/leagues");
    revalidatePath("/dashboard");
    return { ok: true, id: league.id };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not create the league.",
    };
  }
}

export async function updateLeagueAction(
  leagueId: string,
  input: Partial<LeagueInput>
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const validated = validateLeagueInput(input);
    if (!validated.ok) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: validated.fieldErrors as Record<string, string>,
      };
    }
    await updateLeagueForManager(session, leagueId, validated.data);
    revalidatePath("/dashboard/leagues");
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    revalidatePath("/dashboard");
    return { ok: true, id: leagueId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update the league.",
    };
  }
}

export async function duplicateLeagueAction(
  leagueId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const copy = await duplicateLeagueForManager(session, leagueId);
    revalidatePath("/dashboard/leagues");
    return { ok: true, id: copy.id };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not duplicate the league.",
    };
  }
}

export async function archiveLeagueAction(
  leagueId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await archiveLeagueForManager(session, leagueId);
    revalidatePath("/dashboard/leagues");
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true, id: leagueId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not archive the league.",
    };
  }
}

export async function updateLeagueEventAction(
  leagueId: string,
  eventId: string,
  patch: {
    event_date?: string;
    start_time?: string;
    holes?: number;
    status?: EventStatus;
    notes?: string;
  }
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await updateLeagueEventForManager(session, leagueId, eventId, patch);
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update the schedule event.",
    };
  }
}
