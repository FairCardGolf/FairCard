"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { applyManualHandicapAdjustment } from "@/lib/handicaps/engine";
import {
  finalizeLeagueWeek,
  previewLeagueWeekFinalization,
  startLeagueWeek,
} from "@/lib/handicaps/league-lifecycle";
import { parseHandicapInput, assertHandicapInRange } from "@/lib/handicaps/format";

async function requireHandicapManager() {
  await assertSameOriginMutation();
  const session = await getSession();
  if (!session) throw new Error("Not signed in.");
  await requireClubhouseCapability(session, "handicaps.approve");
  return session;
}

async function requireLeagueManager() {
  await assertSameOriginMutation();
  const session = await getSession();
  if (!session) throw new Error("Not signed in.");
  await requireClubhouseCapability(session, "leagues.manage");
  return session;
}

export async function manualAdjustHandicapAction(input: {
  golferId: string;
  newHandicapRaw: string;
  reason: string;
}) {
  try {
    const session = await requireHandicapManager();
    const clubhouse = await resolveClubhouseForManager(session);
    if (!clubhouse) return { ok: false as const, message: "Clubhouse not found." };
    const parsed = parseHandicapInput(input.newHandicapRaw);
    if (parsed == null) {
      return { ok: false as const, message: "Enter a valid handicap." };
    }
    assertHandicapInRange(parsed);
    const result = await applyManualHandicapAdjustment({
      session,
      clubhouseId: clubhouse.id,
      golferId: input.golferId,
      newHandicap: parsed,
      reason: input.reason,
    });
    revalidatePath("/dashboard/handicaps");
    revalidatePath("/dashboard/players");
    revalidatePath("/dashboard");
    return { ok: true as const, result };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Adjustment failed.",
    };
  }
}

export async function startLeagueWeekAction(leagueId: string, eventId: string) {
  try {
    const session = await requireLeagueManager();
    const result = await startLeagueWeek({ session, leagueId, eventId });
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    revalidatePath("/dashboard/handicaps");
    return result;
  } catch (err) {
    const { enrollmentIssueFromUnknown } = await import(
      "@/lib/schedule/enrollment"
    );
    const enrollment = enrollmentIssueFromUnknown(err);
    return {
      ok: false as const,
      message:
        enrollment?.message ||
        (err instanceof Error ? err.message : "Could not start week."),
      enrollment: enrollment ?? undefined,
    };
  }
}

export async function previewFinalizeWeekAction(
  leagueId: string,
  eventId: string
) {
  try {
    const session = await requireLeagueManager();
    const preview = await previewLeagueWeekFinalization({
      session,
      leagueId,
      eventId,
    });
    return { ok: true as const, preview };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Preview failed.",
    };
  }
}

export async function finalizeLeagueWeekAction(
  leagueId: string,
  eventId: string,
  confirm: boolean
) {
  try {
    const session = await requireLeagueManager();
    const result = await finalizeLeagueWeek({
      session,
      leagueId,
      eventId,
      confirm,
    });
    if (result.ok) {
      revalidatePath(`/dashboard/leagues/${leagueId}`);
      revalidatePath("/dashboard/handicaps");
      revalidatePath("/dashboard/players");
      revalidatePath("/dashboard/standings");
      revalidatePath("/dashboard/results");
    }
    return result;
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Finalize failed.",
    };
  }
}
