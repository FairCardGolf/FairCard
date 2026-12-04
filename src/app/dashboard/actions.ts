"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { approveMembershipHandicap } from "@/lib/clubhouse/handicaps";
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/clubhouse/notifications";

async function requireSession() {
  const session = await getSession();
  if (!session) throw new Error("You must be signed in.");
  return session;
}

export async function approveHandicapAction(input: {
  membershipId: string;
  startingHandicap: string;
  notes?: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const session = await requireSession();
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
    const session = await requireSession();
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
    const session = await requireSession();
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
