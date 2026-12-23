"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import {
  archiveLeagueForManager,
  createLeagueForManager,
  deleteLeagueForManager,
  duplicateLeagueForManager,
  restoreLeagueForManager,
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
import type { ExtraHolePointsRule } from "@/lib/leagues/points-engine";
import { saveLeaguePointsSettings } from "@/lib/leagues/points-settings";
import type { EventStatus, LeagueInput } from "@/lib/leagues/types";
import { validateLeagueInput } from "@/lib/leagues/validation";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

export type LeaguePointsConfigInput = {
  extra_hole_points_rule: ExtraHolePointsRule;
  overall_match_point_enabled?: boolean;
  include_unenrolled_registered_subs?: boolean;
  include_guest_subs?: boolean;
  match_play_handicap_rounding?: "standard" | "floor" | "ceil";
  notes?: string;
};

export type ActionResult =
  | { ok: true; id?: string; joinCode?: string }
  | {
      ok: false;
      message: string;
      fieldErrors?: Record<string, string>;
      enrollment?: import("@/lib/schedule/enrollment-types").LeagueEnrollmentIssue;
    };

async function requireLeagueManager() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "leagues.manage");
  return session;
}

function revalidateLeague(leagueId: string) {
  revalidatePath("/dashboard/leagues");
  revalidatePath(`/dashboard/leagues/${leagueId}`);
  revalidatePath("/dashboard");
}

export async function createLeagueAction(
  input: Partial<LeagueInput>,
  pointsConfig?: LeaguePointsConfigInput
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const validated = validateLeagueInput(input, { requireEndDate: true });
    if (!validated.ok) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: validated.fieldErrors as Record<string, string>,
      };
    }
    const league = await createLeagueForManager(session, validated.data);
    if (pointsConfig) {
      await saveLeaguePointsSettings(session, league.id, {
        division_id: null,
        ...pointsConfig,
      });
    }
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
  input: Partial<LeagueInput>,
  pointsConfig?: LeaguePointsConfigInput
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const { getLeagueForManager } = await import("@/lib/leagues/store");
    const existing = await getLeagueForManager(session, leagueId);
    if (!existing) {
      return { ok: false, message: "League not found." };
    }
    const seasonTouched =
      (input.start_date != null && input.start_date !== existing.start_date) ||
      (input.end_date != null &&
        (input.end_date || null) !== (existing.end_date || null)) ||
      (input.recurring_day != null &&
        input.recurring_day !== existing.recurring_day);
    const validated = validateLeagueInput(input, {
      requireEndDate: seasonTouched || Boolean(input.end_date),
    });
    if (!validated.ok) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: validated.fieldErrors as Record<string, string>,
      };
    }
    await updateLeagueForManager(session, leagueId, validated.data);
    if (pointsConfig) {
      await saveLeaguePointsSettings(session, leagueId, {
        division_id: null,
        ...pointsConfig,
      });
    }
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
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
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

export async function restoreLeagueAction(
  leagueId: string
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    await restoreLeagueForManager(session, leagueId);
    revalidateLeague(leagueId);
    return { ok: true, id: leagueId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not restore the league.",
    };
  }
}

export async function deleteLeagueAction(
  leagueId: string,
  confirmName: string
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    await deleteLeagueForManager(session, leagueId, confirmName);
    revalidatePath("/dashboard/leagues");
    revalidatePath("/dashboard");
    return { ok: true, id: leagueId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not delete the league.",
    };
  }
}

export async function regenerateJoinCodeAction(
  _leagueId: string
): Promise<ActionResult> {
  return {
    ok: false,
    message:
      "League join codes are permanent and cannot be changed or regenerated.",
  };
}

export async function updateCourseCodePrefixAction(
  prefix: string
): Promise<ActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();
    await requireClubhouseCapability(session, "clubhouse.settings");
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
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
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
    const { enrollmentIssueFromUnknown } = await import(
      "@/lib/schedule/enrollment"
    );
    const enrollment = enrollmentIssueFromUnknown(error);
    return {
      ok: false,
      message:
        enrollment?.message ||
        (error instanceof Error
          ? error.message
          : "Could not assign the golfer."),
      enrollment: enrollment ?? undefined,
    };
  }
}

export async function removePairingPlayerAction(
  leagueId: string,
  eventId: string,
  playerRowId: string
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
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
    const session = await requireLeagueManager();
    await setPairingsPublishState(session, leagueId, eventId, publish);
    revalidatePath(
      `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`
    );
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true };
  } catch (error) {
    const { enrollmentIssueFromUnknown } = await import(
      "@/lib/schedule/enrollment"
    );
    const enrollment = enrollmentIssueFromUnknown(error);
    return {
      ok: false,
      message:
        enrollment?.message ||
        (error instanceof Error
          ? error.message
          : "Could not update pairing publish state."),
      enrollment: enrollment ?? undefined,
    };
  }
}

export async function setLeaguePartnershipsAction(
  leagueId: string,
  partnershipIds: string[]
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const { setLeaguePartnershipSelections } = await import(
      "@/lib/partners/store"
    );
    await setLeaguePartnershipSelections(session, leagueId, partnershipIds);
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true };
  } catch (error) {
    const { enrollmentIssueFromUnknown } = await import(
      "@/lib/schedule/enrollment"
    );
    const enrollment = enrollmentIssueFromUnknown(error);
    return {
      ok: false,
      message:
        enrollment?.message ||
        (error instanceof Error
          ? error.message
          : "Could not save partnership selections."),
      enrollment: enrollment ?? undefined,
    };
  }
}

export async function previewPartnerPairingsAction(
  leagueId: string,
  partnershipIds: string[]
): Promise<
  | { ok: true; preview: import("@/lib/partners/types").PartnerPairingPreview }
  | { ok: false; message: string }
> {
  try {
    const session = await requireLeagueManager();
    const { previewPartnerPairingsForLeague } = await import(
      "@/lib/partners/pairing-preview"
    );
    const preview = await previewPartnerPairingsForLeague(session, leagueId, {
      partnershipIds,
    });
    return { ok: true, preview };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not preview partner pairings.",
    };
  }
}

export async function generatePartnerPairingsAction(
  leagueId: string,
  eventId: string,
  options: {
    firstTeeTime?: string;
    intervalMinutes?: number;
    overwrite?: boolean;
    partnershipIds: string[];
  }
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const { generatePairingsWithPartnerships } = await import(
      "@/lib/leagues/pairings"
    );
    await generatePairingsWithPartnerships(session, leagueId, eventId, options);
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
          : "Could not generate partner pairings.",
    };
  }
}

export async function listLeagueEnrollmentCandidatesAction(leagueId: string) {
  try {
    const session = await requireLeagueManager();
    const { listClubhouseCandidatesForLeague } = await import(
      "@/lib/leagues/players"
    );
    const candidates = await listClubhouseCandidatesForLeague(
      session,
      leagueId
    );
    return { ok: true as const, candidates };
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not load clubhouse golfers.",
      candidates: [] as import("@/lib/leagues/players").LeagueEnrollmentCandidate[],
    };
  }
}

export async function enrollLeaguePlayersAction(
  leagueId: string,
  golferIds: string[]
): Promise<ActionResult & { enrolled?: number; skipped?: string[] }> {
  try {
    const session = await requireLeagueManager();
    const { enrollGolfersInLeague } = await import("@/lib/leagues/players");
    const result = await enrollGolfersInLeague(session, leagueId, golferIds);
    revalidateLeague(leagueId);
    return {
      ok: true,
      id: leagueId,
      enrolled: result.enrolled,
      skipped: result.skipped,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not enroll selected golfers.",
    };
  }
}

export async function assessLeaguePlayerRemovalAction(
  leagueId: string,
  golferId: string
) {
  try {
    const session = await requireLeagueManager();
    const { assessLeaguePlayerRemoval } = await import("@/lib/leagues/players");
    const impact = await assessLeaguePlayerRemoval(
      session,
      leagueId,
      golferId
    );
    return { ok: true as const, impact };
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not assess removal impact.",
    };
  }
}

export async function removeLeaguePlayerAction(
  leagueId: string,
  golferId: string,
  confirmImpact = false
): Promise<
  ActionResult & {
    impact?: import("@/lib/leagues/players").LeagueRemovalImpact;
  }
> {
  try {
    const session = await requireLeagueManager();
    const { removeGolferFromLeague } = await import("@/lib/leagues/players");
    const result = await removeGolferFromLeague(session, leagueId, golferId, {
      confirmImpact,
    });
    if (!result.ok) {
      return {
        ok: false,
        message: result.message,
        impact: result.impact,
      };
    }
    revalidateLeague(leagueId);
    return { ok: true, id: leagueId };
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

export async function listGuestAssignmentTargetsAction(
  leagueId: string,
  eventId: string
) {
  try {
    const session = await requireLeagueManager();
    const { listGuestAssignmentTargets } = await import(
      "@/lib/leagues/players"
    );
    const targets = await listGuestAssignmentTargets(
      session,
      leagueId,
      eventId
    );
    return { ok: true as const, targets };
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not load schedule assignments.",
      targets: [] as import("@/lib/leagues/players").GuestAssignmentTarget[],
    };
  }
}
