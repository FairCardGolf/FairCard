"use server";

import { revalidatePath } from "next/cache";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import {
  requireAccountSelfPermission,
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import {
  changeManagerPassword,
  confirmManagerEmailChange,
  getClubhouseSettingsBundle,
  inviteStaff,
  issueClubhouseJoinCode,
  requestManagerEmailChange,
  revokeStaff,
  saveCompetitionDefaults,
  saveCourseConfiguration,
  saveNotificationPreferences,
  updateClubhouseProfile,
  updateManagerProfile,
  updateStaffRole,
} from "@/lib/settings/store";
import type {
  ClubhouseProfileInput,
  CompetitionDefaults,
  CourseHoleRow,
  CourseTeeInput,
  NotificationPreferences,
  StaffRole,
} from "@/lib/settings/types";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

export type SettingsActionResult =
  | {
      ok: true;
      message?: string;
      code?: string;
      verificationSent?: boolean;
    }
  | { ok: false; message: string };

async function requireSettingsEditor() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "clubhouse.settings");
  return session;
}

async function requireStaffAdmin() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "clubhouse.staff");
  return session;
}

async function requireSelf() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireAccountSelfPermission(session);
  return session;
}

function revalidateSettings() {
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/tournaments/new");
  revalidatePath("/dashboard/leagues/new");
}

export async function updateClubhouseProfileAction(
  input: ClubhouseProfileInput
): Promise<SettingsActionResult> {
  try {
    const session = await requireSettingsEditor();
    await updateClubhouseProfile(session, input);
    const token = await createSessionToken({
      ...session,
      course_name: input.name.trim(),
    });
    await setSessionCookie(token);
    revalidateSettings();
    return { ok: true, message: "Clubhouse information saved." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not save clubhouse information.",
    };
  }
}

export async function issueClubhouseJoinCodeAction(
  prefix: string
): Promise<SettingsActionResult> {
  try {
    const session = await requireSettingsEditor();
    const code = await issueClubhouseJoinCode(session, prefix);
    revalidateSettings();
    return {
      ok: true,
      code,
      message: `Permanent clubhouse join code ${code} issued.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not issue clubhouse join code.",
    };
  }
}

export async function saveCourseConfigurationAction(input: {
  layoutId?: string | null;
  layoutName: string;
  holesCount: 9 | 18;
  notes?: string;
  tees: CourseTeeInput[];
  holes: CourseHoleRow[];
}): Promise<SettingsActionResult> {
  try {
    const session = await requireSettingsEditor();
    await saveCourseConfiguration(session, input);
    revalidateSettings();
    return { ok: true, message: "Course configuration saved." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not save course configuration.",
    };
  }
}

export async function saveCompetitionDefaultsAction(
  input: CompetitionDefaults
): Promise<SettingsActionResult> {
  try {
    const session = await requireSettingsEditor();
    await saveCompetitionDefaults(session, input);
    revalidateSettings();
    return { ok: true, message: "Defaults saved for new competitions only." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not save defaults.",
    };
  }
}

export async function inviteStaffAction(
  email: string,
  role: StaffRole
): Promise<SettingsActionResult> {
  try {
    const session = await requireStaffAdmin();
    await inviteStaff(session, email, role);
    revalidateSettings();
    return {
      ok: true,
      message: "Invitation recorded.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not invite staff.",
    };
  }
}

export async function updateStaffRoleAction(
  linkId: string,
  role: StaffRole
): Promise<SettingsActionResult> {
  try {
    const session = await requireStaffAdmin();
    await updateStaffRole(session, linkId, role);
    revalidateSettings();
    return { ok: true, message: "Staff role updated." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update role.",
    };
  }
}

export async function revokeStaffAction(
  linkId: string
): Promise<SettingsActionResult> {
  try {
    const session = await requireStaffAdmin();
    await revokeStaff(session, linkId);
    revalidateSettings();
    return { ok: true, message: "Staff access revoked." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not revoke access.",
    };
  }
}

export async function updateManagerProfileAction(input: {
  firstName: string;
  lastName: string;
  profileImageUrl?: string | null;
}): Promise<SettingsActionResult> {
  try {
    const session = await requireSelf();
    await updateManagerProfile(session, input);
    revalidateSettings();
    return { ok: true, message: "Profile saved." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update profile.",
    };
  }
}

export async function requestEmailChangeAction(
  newEmail: string,
  currentPassword: string
): Promise<SettingsActionResult> {
  try {
    const session = await requireSelf();
    const result = await requestManagerEmailChange(
      session,
      newEmail,
      currentPassword
    );
    revalidateSettings();
    return {
      ok: true,
      verificationSent: result.verificationSent,
      message: result.verificationSent
        ? "Verification email sent to the new address. Open the link to finish."
        : "Pending email saved, but the verification email could not be sent. Configure Resend and try again.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not start email change.",
    };
  }
}

export async function confirmEmailChangeAction(
  token: string
): Promise<SettingsActionResult> {
  try {
    const session = await requireSelf();
    const updated = await confirmManagerEmailChange(session, token);
    const jwt = await createSessionToken(updated);
    await setSessionCookie(jwt);
    revalidateSettings();
    return { ok: true, message: "Email updated. Account relationships preserved." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not confirm email change.",
    };
  }
}

export async function changePasswordAction(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): Promise<SettingsActionResult> {
  try {
    const session = await requireSelf();
    const updated = await changeManagerPassword(
      session,
      currentPassword,
      newPassword,
      confirmPassword
    );
    const jwt = await createSessionToken(updated);
    await setSessionCookie(jwt);
    revalidateSettings();
    return { ok: true, message: "Password updated." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not update password.",
    };
  }
}

export async function saveNotificationPreferencesAction(
  input: NotificationPreferences
): Promise<SettingsActionResult> {
  try {
    const session = await requireSelf();
    await saveNotificationPreferences(session, input);
    revalidateSettings();
    return { ok: true, message: "Notification preferences saved." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not save preferences.",
    };
  }
}

export async function reloadClubhouseSettingsAction() {
  const session = await requireVerifiedManager();
  return getClubhouseSettingsBundle(session);
}
