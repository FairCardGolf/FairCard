"use server";

import { revalidatePath } from "next/cache";
import {
  requireAccountSelfPermission,
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import { approveMembershipHandicap } from "@/lib/clubhouse/handicaps";
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/clubhouse/notifications";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

export async function approveHandicapAction(input: {
  membershipId: string;
  startingHandicap: string;
  notes?: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();
    await requireClubhouseCapability(session, "handicaps.approve");
    await approveMembershipHandicap(session, {
      membershipId: input.membershipId,
      startingHandicapRaw: input.startingHandicap,
      notes: input.notes,
    });
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/players");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not approve handicap.",
    };
  }
}

export async function markNotificationReadAction(
  notificationId: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();
    await requireAccountSelfPermission(session);
    await markNotificationRead(session, notificationId);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update notification.",
    };
  }
}

export async function markAllNotificationsReadAction(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();
    await requireAccountSelfPermission(session);
    await markAllNotificationsRead(session);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update notifications.",
    };
  }
}
