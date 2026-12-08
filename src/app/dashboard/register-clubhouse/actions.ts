"use server";

import { redirect } from "next/navigation";
import { requireVerifiedManager } from "@/lib/auth/require-manager";
import { registerOwnClubhouse } from "@/lib/clubhouse/resolve";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

export type RegisterClubhouseResult =
  | { ok: true }
  | { ok: false; message: string };

export async function registerClubhouseAction(
  _prev: RegisterClubhouseResult | null,
  formData: FormData
): Promise<RegisterClubhouseResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();
    const courseName = String(formData.get("course_name") ?? "").trim();
    if (!courseName) {
      return { ok: false, message: "Course name is required." };
    }
    if (courseName.length > 200) {
      return { ok: false, message: "Course name is too long." };
    }
    await registerOwnClubhouse(session, courseName);
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not register your clubhouse.",
    };
  }
  redirect("/dashboard");
}
