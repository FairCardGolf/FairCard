import { redirect } from "next/navigation";
import { HubShell } from "@/components/manager-hub/hub-shell";
import { clearSessionCookie, getSession } from "@/lib/auth";
import { isManagerEmailVerified } from "@/lib/auth/email-verification";
import { displayManagerName } from "@/lib/manager-display";
import {
  countUnreadNotifications,
  listNotificationsForManager,
} from "@/lib/clubhouse/notifications";

export const instant = false;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const verified = await isManagerEmailVerified(session.id);
  if (!verified) {
    await clearSessionCookie();
    redirect(
      "/login?verified=0&message=" +
        encodeURIComponent(
          "Verify your email before accessing Manager Hub."
        )
    );
  }

  const displayName = displayManagerName(session.username);
  const [notifications, unreadCount] = await Promise.all([
    listNotificationsForManager(session, 20),
    countUnreadNotifications(session),
  ]);

  return (
    <HubShell
      displayName={displayName}
      courseName={session.course_name}
      notifications={notifications}
      unreadCount={unreadCount}
    >
      {children}
    </HubShell>
  );
}
