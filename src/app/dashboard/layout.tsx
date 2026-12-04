import { redirect } from "next/navigation";
import { HubShell } from "@/components/manager-hub/hub-shell";
import { getSession } from "@/lib/auth";
import { displayManagerName } from "@/lib/manager-demo-data";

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

  return (
    <HubShell displayName={displayName} courseName={session.course_name}>
      {children}
    </HubShell>
  );
}
