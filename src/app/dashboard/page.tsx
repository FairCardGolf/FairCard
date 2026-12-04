import { redirect } from "next/navigation";
import { DashboardHome } from "@/components/manager-hub/dashboard-home";
import { getSession } from "@/lib/auth";
import { displayManagerName } from "@/lib/manager-demo-data";

export const instant = false;

export const metadata = {
  title: "Manager Hub | FairCard",
  description: "FairCard Manager Hub dashboard for golf course managers.",
};

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <DashboardHome
      displayName={displayManagerName(session.username)}
      courseName={session.course_name}
    />
  );
}
