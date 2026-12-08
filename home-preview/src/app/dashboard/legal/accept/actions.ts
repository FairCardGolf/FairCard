"use server";

import { redirect } from "next/navigation";
import { requireVerifiedManager } from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import {
  managerNeedsTermsAcceptance,
  recordManagerLegalAcceptance,
  syncDraftLegalDocuments,
} from "@/lib/legal/service";

export type AcceptLegalResult =
  | { ok: true }
  | { ok: false; message: string };

export async function acceptLegalDocumentsAction(): Promise<AcceptLegalResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager({ skipTermsGate: true });
    await syncDraftLegalDocuments();
    await recordManagerLegalAcceptance(session.id);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not record acceptance.",
    };
  }
}

export async function acceptLegalDocumentsAndContinueAction(): Promise<void> {
  const result = await acceptLegalDocumentsAction();
  if (!result.ok) {
    redirect(
      `/dashboard/legal/accept?error=${encodeURIComponent(result.message)}`
    );
  }
  const session = await requireVerifiedManager({ skipTermsGate: true });
  if (await managerNeedsTermsAcceptance(session.id)) {
    redirect("/dashboard/legal/accept");
  }
  redirect("/dashboard");
}
