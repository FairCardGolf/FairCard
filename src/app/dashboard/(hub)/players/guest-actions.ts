"use server";

import { revalidatePath } from "next/cache";
import { requireVerifiedManager } from "@/lib/auth/require-manager";
import {
  createGuestGolfer,
  listGuestRounds,
  updateGuestGolfer,
} from "@/lib/guests/store";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

async function requireGuestManager() {
  await assertSameOriginMutation();
  return requireVerifiedManager();
}

export async function createGuestGolferAction(input: {
  first_name: string;
  last_name: string;
  handicap?: number | null;
}) {
  try {
    const session = await requireGuestManager();
    const guest = await createGuestGolfer(session, input);
    revalidatePath("/dashboard/players");
    revalidatePath("/dashboard/leagues");
    return { ok: true as const, guest };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not create guest.",
    };
  }
}

export async function updateGuestGolferAction(
  guestId: string,
  patch: {
    first_name?: string;
    last_name?: string;
    handicap?: number | null;
    status?: "active" | "archived";
  }
) {
  try {
    const session = await requireGuestManager();
    const guest = await updateGuestGolfer(session, guestId, patch);
    revalidatePath("/dashboard/players");
    return { ok: true as const, guest };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not update guest.",
    };
  }
}

export async function listGuestRoundsAction(guestId: string) {
  try {
    const session = await requireGuestManager();
    const rounds = await listGuestRounds(session, guestId);
    return { ok: true as const, rounds };
  } catch (err) {
    return {
      ok: false as const,
      message: err instanceof Error ? err.message : "Could not load rounds.",
    };
  }
}
