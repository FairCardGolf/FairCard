import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ClubhouseSettings } from "@/components/manager-hub/clubhouse-settings";
import { getSession } from "@/lib/auth";
import { listRecentActivityForManager } from "@/lib/clubhouse/activity";
import {
  getClubhouseSettingsBundle,
  getCompetitionDefaults,
  getManagerAccount,
  getNotificationPreferences,
  getPrimaryCourseLayout,
  listStaff,
} from "@/lib/settings/store";
import {
  getManagerLegalStatus,
  syncDraftLegalDocuments,
} from "@/lib/legal/service";

export const instant = false;

export const metadata = { title: "Settings | FairCard Manager Hub" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  await syncDraftLegalDocuments();

  const [
    clubhouseBundle,
    course,
    defaults,
    staffBundle,
    account,
    notifications,
    activity,
    legalStatus,
  ] = await Promise.all([
    getClubhouseSettingsBundle(session),
    getPrimaryCourseLayout(session).catch(() => null),
    getCompetitionDefaults(session).catch(() => ({
      tee_interval_minutes: 7,
      default_group_size: 4,
      default_tee_id: null,
      default_start_time: "08:00",
      default_holes: 18 as const,
      start_style: "tee_times" as const,
      pairing_mode: "manual" as const,
      scoring_basis: "net" as const,
      handicap_allowance_pct: 95,
    })),
    listStaff(session).catch(() => ({
      members: [],
      invitations: [],
      myRole: "readonly",
    })),
    getManagerAccount(session).catch(() => ({
      id: session.id,
      username: session.username,
      email: session.email,
      firstName: "",
      lastName: "",
      profileImageUrl: null,
      pendingEmail: null,
    })),
    getNotificationPreferences(session).catch(() => ({
      dashboard_enabled: true,
      email_enabled: false,
      new_clubhouse_members: true,
      handicap_approvals: true,
      league_registrations: true,
      tournament_registrations: true,
      submitted_scorecards: true,
      upcoming_league_nights: true,
      upcoming_tournaments: true,
      scoring_discrepancies: true,
      staff_invitations: true,
    })),
    listRecentActivityForManager(session, 40).catch(() => []),
    getManagerLegalStatus(session.id).catch(() => ({
      termsStatus: "draft" as const,
      privacyStatus: "draft" as const,
      activeTermsVersion: null,
      activePrivacyVersion: null,
      draftTermsVersion: "1.0",
      draftPrivacyVersion: "1.0",
      termsAccepted: false,
      privacyAccepted: false,
      termsAcceptedAt: null,
    })),
  ]);

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl text-sm text-muted-foreground">
          Loading settings…
        </div>
      }
    >
      <ClubhouseSettings
        profile={clubhouseBundle.profile}
        suggestedPrefix={clubhouseBundle.suggestedPrefix}
        course={course}
        defaults={defaults}
        staff={staffBundle.members}
        invitations={staffBundle.invitations}
        myRole={staffBundle.myRole}
        account={account}
        notifications={notifications}
        activity={activity}
        emailDeliveryReady={Boolean(process.env.RESEND_API_KEY)}
        legalStatus={legalStatus}
      />
    </Suspense>
  );
}
