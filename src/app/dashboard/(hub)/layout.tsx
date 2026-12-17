import { redirect } from "next/navigation";
import { HubShell } from "@/components/manager-hub/hub-shell";
import { getSession } from "@/lib/auth";
import { displayManagerName } from "@/lib/manager-display";
import {
  countUnreadNotifications,
  listNotificationsForManager,
} from "@/lib/clubhouse/notifications";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { managerNeedsTermsAcceptance } from "@/lib/legal/service";
import { HUB_THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme/appearance";

export const instant = false;

export default async function HubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  // Backend gate: active Terms must be accepted before Hub pages load.
  if (await managerNeedsTermsAcceptance(session.id)) {
    redirect("/dashboard/legal/accept");
  }

  // No automatic clubhouse for revoked / unscoped managers.
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) {
    redirect("/dashboard/register-clubhouse");
  }

  const displayName = displayManagerName(session);
  const [notifications, unreadCount] = await Promise.all([
    listNotificationsForManager(session, 20),
    countUnreadNotifications(session),
  ]);

  return (
    <>
      <script
        dangerouslySetInnerHTML={{ __html: HUB_THEME_BOOTSTRAP_SCRIPT }}
      />
      <HubShell
        displayName={displayName}
        courseName={session.course_name}
        notifications={notifications}
        unreadCount={unreadCount}
      >
        {children}
      </HubShell>
    </>
  );
}
