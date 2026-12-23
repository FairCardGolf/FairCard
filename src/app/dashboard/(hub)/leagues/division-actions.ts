"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import {
  archiveLeagueDivision,
  assignGolferToDivision,
  assignPartnershipToDivision,
  createLeagueDivision,
  listLeagueDivisions,
  renameLeagueDivision,
  restoreLeagueDivision,
  setLeagueDivisionsEnabled,
  updateLeagueDivisionSettings,
  type LeagueDivision,
} from "@/lib/leagues/divisions";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

async function requireLeagueManager() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "leagues.manage");
  return session;
}

function revalidateLeague(leagueId: string) {
  revalidatePath(`/dashboard/leagues/${leagueId}`);
  revalidatePath("/dashboard/leagues");
}

export async function listLeagueDivisionsAction(
  leagueId: string,
  includeArchived = false
): Promise<
  | { ok: true; divisions: LeagueDivision[] }
  | { ok: false; message: string }
> {
  try {
    const session = await requireLeagueManager();
    const divisions = await listLeagueDivisions(session, leagueId, {
      includeArchived,
    });
    return { ok: true, divisions };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not load divisions.",
    };
  }
}

export async function setLeagueDivisionsEnabledAction(
  leagueId: string,
  enabled: boolean
) {
  try {
    const session = await requireLeagueManager();
    await setLeagueDivisionsEnabled(session, leagueId, enabled);
    revalidateLeague(leagueId);
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not update divisions.",
    };
  }
}

export async function createLeagueDivisionAction(
  leagueId: string,
  input: {
    name: string;
    default_start_time?: string | null;
    tee_interval_minutes?: number | null;
    starting_hole?: number | null;
  }
) {
  try {
    const session = await requireLeagueManager();
    const division = await createLeagueDivision(session, leagueId, input);
    revalidateLeague(leagueId);
    return { ok: true as const, division };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not create division.",
    };
  }
}

export async function renameLeagueDivisionAction(
  leagueId: string,
  divisionId: string,
  name: string
) {
  try {
    const session = await requireLeagueManager();
    const division = await renameLeagueDivision(
      session,
      leagueId,
      divisionId,
      name
    );
    revalidateLeague(leagueId);
    return { ok: true as const, division };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not rename division.",
    };
  }
}

export async function updateLeagueDivisionSettingsAction(
  leagueId: string,
  divisionId: string,
  patch: {
    default_start_time?: string | null;
    tee_interval_minutes?: number | null;
    starting_hole?: number | null;
  }
) {
  try {
    const session = await requireLeagueManager();
    const division = await updateLeagueDivisionSettings(
      session,
      leagueId,
      divisionId,
      patch
    );
    revalidateLeague(leagueId);
    return { ok: true as const, division };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not update division.",
    };
  }
}

export async function archiveLeagueDivisionAction(
  leagueId: string,
  divisionId: string
) {
  try {
    const session = await requireLeagueManager();
    await archiveLeagueDivision(session, leagueId, divisionId);
    revalidateLeague(leagueId);
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not archive division.",
    };
  }
}

export async function restoreLeagueDivisionAction(
  leagueId: string,
  divisionId: string
) {
  try {
    const session = await requireLeagueManager();
    await restoreLeagueDivision(session, leagueId, divisionId);
    revalidateLeague(leagueId);
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not restore division.",
    };
  }
}

export async function assignGolferToDivisionAction(
  leagueId: string,
  golferId: string,
  divisionId: string | null
) {
  try {
    const session = await requireLeagueManager();
    await assignGolferToDivision(session, leagueId, golferId, divisionId);
    revalidateLeague(leagueId);
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not assign golfer.",
    };
  }
}

export async function assignPartnershipToDivisionAction(
  leagueId: string,
  partnershipId: string,
  divisionId: string | null
) {
  try {
    const session = await requireLeagueManager();
    const team = await assignPartnershipToDivision(
      session,
      leagueId,
      partnershipId,
      divisionId
    );
    revalidateLeague(leagueId);
    return { ok: true as const, team };
  } catch (err) {
    const { enrollmentIssueFromUnknown } = await import(
      "@/lib/schedule/enrollment"
    );
    const enrollment = enrollmentIssueFromUnknown(err);
    return {
      ok: false as const,
      message:
        enrollment?.message ||
        (err instanceof Error ? err.message : "Could not assign partnership."),
      enrollment: enrollment ?? undefined,
    };
  }
}
