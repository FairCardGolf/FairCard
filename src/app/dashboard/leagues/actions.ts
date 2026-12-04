"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import {
  archiveLeagueForManager,
  createLeagueForManager,
  duplicateLeagueForManager,
  regenerateLeagueJoinCode,
  updateLeagueEventForManager,
  updateLeagueForManager,
  updateManagerCourseCodePrefix,
} from "@/lib/leagues/store";
import {
  addPairingGroup,
  assignPlayerToPairing,
  generatePairingsForEvent,
  removePairingGroup,
  removePlayerFromPairing,
  setPairingsPublishState,
  updatePairingGroup,
} from "@/lib/leagues/pairings";
import type { EventStatus, LeagueInput } from "@/lib/leagues/types";
import { validateLeagueInput } from "@/lib/leagues/validation";

export type ActionResult =
  | { ok: true; id?: string; joinCode?: string }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

async function requireSession() {
  const session = await getSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session;
}

function revalidateLeague(leagueId: string) {
  revalidatePath("/dashboard/leagues");
  revalidatePath(`/dashboard/leagues/${leagueId}`);
  revalidatePath("/dashboard");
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
    revalidateLeague(league.id);
    return { ok: true, id: league.id, joinCode: league.join_code };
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
    revalidateLeague(leagueId);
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
    return { ok: true, id: copy.id, joinCode: copy.join_code };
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
    revalidateLeague(leagueId);
    return { ok: true, id: leagueId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not archive the league.",
    };
  }
}

export async function regenerateJoinCodeAction(
  leagueId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const joinCode = await regenerateLeagueJoinCode(session, leagueId);
    revalidateLeague(leagueId);
    return { ok: true, id: leagueId, joinCode };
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

export async function updateCourseCodePrefixAction(
  prefix: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const saved = await updateManagerCourseCodePrefix(session, prefix);
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard/leagues");
    return { ok: true, joinCode: saved };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not save clubhouse code prefix.",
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
    first_tee_time?: string | null;
    tee_interval_minutes?: number | null;
    groups_count_override?: number | null;
  }
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await updateLeagueEventForManager(session, leagueId, eventId, patch);
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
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

export async function generatePairingsAction(
  leagueId: string,
  eventId: string,
  options?: {
    firstTeeTime?: string;
    intervalMinutes?: number;
    groupCount?: number;
    overwrite?: boolean;
  }
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await generatePairingsForEvent(session, leagueId, eventId, options);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true };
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

export async function updatePairingGroupAction(
  leagueId: string,
  eventId: string,
  pairingId: string,
  patch: Partial<{
    tee_time: string;
    starting_hole: number | null;
    label: string | null;
    group_number: number;
  }>
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await updatePairingGroup(session, leagueId, eventId, pairingId, patch);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update the group.",
    };
  }
}

export async function addPairingGroupAction(
  leagueId: string,
  eventId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await addPairingGroup(session, leagueId, eventId);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not add a group.",
    };
  }
}

export async function removePairingGroupAction(
  leagueId: string,
  eventId: string,
  pairingId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await removePairingGroup(session, leagueId, eventId, pairingId);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not remove the group.",
    };
  }
}

export async function assignPairingPlayerAction(
  leagueId: string,
  eventId: string,
  pairingId: string,
  assignment: {
    player_id?: string | null;
    display_name?: string | null;
    team_slot?: number | null;
  }
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await assignPlayerToPairing(
      session,
      leagueId,
      eventId,
      pairingId,
      assignment
    );
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not assign the golfer.",
    };
  }
}

export async function removePairingPlayerAction(
  leagueId: string,
  eventId: string,
  playerRowId: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await removePlayerFromPairing(session, leagueId, eventId, playerRowId);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not remove the golfer.",
    };
  }
}

export async function publishPairingsAction(
  leagueId: string,
  eventId: string,
  publish: boolean
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await setPairingsPublishState(session, leagueId, eventId, publish);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update pairing publish state.",
    };
  }
}
