import { redirect } from "next/navigation";
import { HubShell } from "@/components/manager-hub/hub-shell";
import { getSession } from "@/lib/auth";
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
