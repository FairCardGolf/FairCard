"use server";

import { revalidatePath } from "next/cache";
import { requireVerifiedManager } from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import {
  createPartnershipForManager,
  deleteOrArchivePartnershipForManager,
  planDeletePartnershipForManager,
  updatePartnershipMembersForManager,
} from "@/lib/partners/store";
import type { DeletePartnershipPlan } from "@/lib/partners/types";

export type PartnerActionResult =
  | { ok: true; id?: string; mode?: "delete" | "archive" }
  | { ok: false; message: string };

async function requirePartnerManager() {
  await assertSameOriginMutation();
  return requireVerifiedManager();
}

function revalidatePartners(id?: string) {
  revalidatePath("/dashboard/partners");
  if (id) revalidatePath(`/dashboard/partners/${id}`);
}

export async function createPartnershipAction(
  golferIds: string[]
): Promise<PartnerActionResult> {
  try {
    const session = await requirePartnerManager();
    const created = await createPartnershipForManager(session, golferIds);
    revalidatePartners(created.id);
    return { ok: true, id: created.id };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not create the partnership.",
    };
  }
}

export async function updatePartnershipAction(
  partnershipId: string,
  golferIds: string[]
): Promise<PartnerActionResult> {
  try {
    const session = await requirePartnerManager();
    await updatePartnershipMembersForManager(
      session,
      partnershipId,
      golferIds
    );
    revalidatePartners(partnershipId);
    return { ok: true, id: partnershipId };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not update the partnership.",
    };
  }
}

export async function planDeletePartnershipAction(
  partnershipId: string
): Promise<
  | { ok: true; plan: DeletePartnershipPlan }
  | { ok: false; message: string }
> {
  try {
    const session = await requirePartnerManager();
    const plan = await planDeletePartnershipForManager(
      session,
      partnershipId
    );
    return { ok: true, plan };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not evaluate partnership deletion.",
    };
  }
}

export async function deletePartnershipAction(
  partnershipId: string
): Promise<PartnerActionResult> {
  try {
    const session = await requirePartnerManager();
    const result = await deleteOrArchivePartnershipForManager(
      session,
      partnershipId
    );
    revalidatePartners();
    return { ok: true, mode: result.mode };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not delete the partnership.",
    };
  }
}
