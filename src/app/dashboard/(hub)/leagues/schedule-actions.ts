"use server";

import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import {
  applyWeekSettingsBulk,
  assignSubstitute,
  buildFullSeasonView,
  generateAndSaveSeasonSchedule,
  loadWeekSchedule,
  previewSeasonGeneration,
  previewWeekSettingsApply,
  removeSubstitute,
  saveWeekMatchupTeeTimes,
  updateLeagueScheduleNotes,
} from "@/lib/schedule/store";
import {
  addEmptyTeeTimeSlot,
  assignIndividualGolferToMatchupSide,
  assignPartnershipToMatchupSide,
  clearMatchupSide,
  generateAndSaveWeekSchedule,
  listWeekAssignableTeams,
  removeTeeTimeSlot,
} from "@/lib/schedule/week-editor";
import type { WeekSettingsApplyScope } from "@/lib/schedule/types";

async function requireManager() {
  await assertSameOriginMutation();
  const session = await getSession();
  if (!session) throw new Error("Not signed in.");
  await requireClubhouseCapability(session, "leagues.manage");
  return session;
}

export async function previewSeasonScheduleAction(
  leagueId: string,
  options?: {
    divisionId?: string | null;
    regenerateFutureOnly?: boolean;
  }
) {
  try {
    const session = await requireManager();
    return await previewSeasonGeneration(session, leagueId, options);
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Preview failed.",
    };
  }
}

export async function generateSeasonScheduleAction(
  leagueId: string,
  options?: {
    regenerateFutureOnly?: boolean;
    confirmAffectsScoredWeeks?: boolean;
    divisionId?: string | null;
  }
) {
  try {
    const session = await requireManager();
    return await generateAndSaveSeasonSchedule(session, leagueId, options);
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Generation failed.",
    };
  }
}

export async function loadWeekScheduleAction(
  leagueId: string,
  eventId: string
) {
  try {
    const session = await requireManager();
    const week = await loadWeekSchedule(session, leagueId, eventId);
    return { ok: true as const, week };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not load week.",
    };
  }
}

export async function loadFullSeasonAction(leagueId: string) {
  try {
    const session = await requireManager();
    const view = await buildFullSeasonView(session, leagueId);
    return { ok: true as const, view };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not load season.",
    };
  }
}

export async function saveScheduleNotesAction(
  leagueId: string,
  notes: string
) {
  try {
    const session = await requireManager();
    await updateLeagueScheduleNotes(session, leagueId, notes);
    return { ok: true as const };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not save notes.",
    };
  }
}

export async function assignSubstituteAction(input: {
  leagueId: string;
  eventId: string;
  matchupParticipantId: string;
  replacementGolferId?: string | null;
  guestGolferId?: string | null;
  handicapSnapshot?: number | null;
  confirmHistorical?: boolean;
  correctionReason?: string;
}) {
  try {
    const session = await requireManager();
    return await assignSubstitute({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Substitute failed.",
    };
  }
}

export async function removeSubstituteAction(input: {
  leagueId: string;
  eventId: string;
  matchupParticipantId: string;
}) {
  try {
    const session = await requireManager();
    return await removeSubstitute({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Remove substitute failed.",
    };
  }
}

export async function saveWeekTeeTimesAction(input: {
  leagueId: string;
  eventId: string;
  matchups: Array<{
    id: string;
    tee_time: string;
    slot_index: number;
    session_index: number;
  }>;
  confirmPublishedResync?: boolean;
}) {
  try {
    const session = await requireManager();
    return await saveWeekMatchupTeeTimes({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Save failed.",
    };
  }
}

export async function previewWeekSettingsAction(input: {
  leagueId: string;
  eventId: string;
  scope: WeekSettingsApplyScope;
  patch: {
    event_date?: string;
    start_time?: string;
    tee_interval_minutes?: number | null;
    holes?: number;
    course_side?: "front_nine" | "back_nine" | "full_course";
    first_tee_time?: string | null;
  };
}) {
  try {
    const session = await requireManager();
    return await previewWeekSettingsApply(
      session,
      input.leagueId,
      input.eventId,
      input.patch,
      input.scope
    );
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Preview failed.",
    };
  }
}

export async function applyWeekSettingsAction(input: {
  leagueId: string;
  eventId: string;
  scope: WeekSettingsApplyScope;
  patch: {
    event_date?: string;
    start_time?: string;
    tee_interval_minutes?: number | null;
    holes?: number;
    course_side?: "front_nine" | "back_nine" | "full_course";
    first_tee_time?: string | null;
  };
  confirmAffectsScores?: boolean;
}) {
  try {
    const session = await requireManager();
    return await applyWeekSettingsBulk(
      session,
      input.leagueId,
      input.eventId,
      input.patch,
      input.scope,
      { confirmAffectsScores: input.confirmAffectsScores }
    );
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Apply failed.",
    };
  }
}

export async function addTeeTimeSlotAction(input: {
  leagueId: string;
  eventId: string;
  afterSlotIndex?: number | null;
  teeTime?: string | null;
  divisionId?: string | null;
  confirmPublishedResync?: boolean;
}) {
  try {
    const session = await requireManager();
    return await addEmptyTeeTimeSlot({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not add tee time.",
    };
  }
}

export async function removeTeeTimeSlotAction(input: {
  leagueId: string;
  eventId: string;
  matchupId: string;
  mode: "keep" | "shift";
  intervalMinutes?: number;
  confirmPublishedResync?: boolean;
}) {
  try {
    const session = await requireManager();
    return await removeTeeTimeSlot({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not remove tee time.",
    };
  }
}

export async function assignPartnershipSideAction(input: {
  leagueId: string;
  eventId: string;
  matchupId: string;
  side: "a" | "b";
  partnershipId: string | null;
  confirmPublishedResync?: boolean;
}) {
  try {
    const session = await requireManager();
    return await assignPartnershipToMatchupSide({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not assign partnership.",
    };
  }
}

export async function generateWeekScheduleAction(
  leagueId: string,
  eventId: string,
  options?: {
    confirmAffectsScores?: boolean;
    confirmPublishedResync?: boolean;
    divisionId?: string | null;
  }
) {
  try {
    const session = await requireManager();
    return await generateAndSaveWeekSchedule({
      session,
      leagueId,
      eventId,
      confirmAffectsScores: options?.confirmAffectsScores,
      confirmPublishedResync: options?.confirmPublishedResync,
      divisionId: options?.divisionId,
    });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error
          ? err.message
          : "Could not generate week schedule.",
    };
  }
}

export async function listAssignableTeamsAction(leagueId: string) {
  try {
    const session = await requireManager();
    const teams = await listWeekAssignableTeams(session, leagueId);
    return { ok: true as const, teams };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not load partnerships.",
      teams: [] as Awaited<ReturnType<typeof listWeekAssignableTeams>>,
    };
  }
}

export async function assignIndividualGolferAction(input: {
  leagueId: string;
  eventId: string;
  matchupId: string;
  side: "a" | "b";
  golferId: string;
  firstName: string;
  lastName: string;
  confirmPublishedResync?: boolean;
}) {
  try {
    const session = await requireManager();
    return await assignIndividualGolferToMatchupSide({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not assign golfer.",
    };
  }
}

export async function clearMatchupSideAction(input: {
  leagueId: string;
  eventId: string;
  matchupId: string;
  side: "a" | "b";
  confirmPublishedResync?: boolean;
}) {
  try {
    const session = await requireManager();
    return await clearMatchupSide({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not clear assignment.",
    };
  }
}

export async function listTeeTimeLocksAction(
  leagueId: string,
  divisionId?: string | null
) {
  try {
    const session = await requireManager();
    const { listTeeTimeLocks } = await import("@/lib/schedule/tee-time-locks");
    const locks = await listTeeTimeLocks(session, leagueId, divisionId);
    return { ok: true as const, locks };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not load tee time locks.",
      locks: [] as Awaited<
        ReturnType<
          typeof import("@/lib/schedule/tee-time-locks").listTeeTimeLocks
        >
      >,
    };
  }
}

export async function saveTeeTimeLockAction(input: {
  leagueId: string;
  divisionId?: string | null;
  leagueTeamId: string;
  partnershipId: string;
  positionCode: "first" | "second" | "third" | "index" | "last";
  positionIndex?: number | null;
  applyScope: "entire_season" | "remaining" | "selected_week";
  weekNumber?: number | null;
  active?: boolean;
  id?: string | null;
}) {
  try {
    const session = await requireManager();
    const { upsertTeeTimeLock } = await import("@/lib/schedule/tee-time-locks");
    return await upsertTeeTimeLock({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not save tee time lock.",
    };
  }
}

export async function deleteTeeTimeLockAction(input: {
  leagueId: string;
  lockId: string;
}) {
  try {
    const session = await requireManager();
    const { deleteTeeTimeLock } = await import("@/lib/schedule/tee-time-locks");
    return await deleteTeeTimeLock({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error ? err.message : "Could not remove tee time lock.",
    };
  }
}

export async function listLeagueEnrollmentIssuesAction(leagueId: string) {
  try {
    const session = await requireManager();
    const league = await (
      await import("@/lib/leagues/store")
    ).getLeagueForManager(session, leagueId);
    if (!league) {
      return { ok: false as const, message: "League not found.", issue: null };
    }
    const { leagueExistingEnrollmentIssue } = await import(
      "@/lib/schedule/enrollment"
    );
    const issue = await leagueExistingEnrollmentIssue(leagueId);
    return { ok: true as const, issue };
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error
          ? err.message
          : "Could not check league enrollment.",
      issue: null,
    };
  }
}

export async function skipTeeTimeLockForWeekAction(input: {
  leagueId: string;
  lockId: string;
  weekNumber: number;
}) {
  try {
    const session = await requireManager();
    const { skipTeeTimeLockForWeek } = await import(
      "@/lib/schedule/tee-time-locks"
    );
    return await skipTeeTimeLockForWeek({ session, ...input });
  } catch (err) {
    return {
      ok: false as const,
      message:
        err instanceof Error
          ? err.message
          : "Could not apply one-week lock override.",
    };
  }
}
