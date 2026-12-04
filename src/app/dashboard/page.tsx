import { redirect } from "next/navigation";
import { DashboardHome } from "@/components/manager-hub/dashboard-home";
import { getSession } from "@/lib/auth";
import { getDashboardBundle } from "@/lib/clubhouse/dashboard";
import { displayManagerName } from "@/lib/manager-display";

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

  const data = await getDashboardBundle(session);

  return (
    <DashboardHome
      displayName={displayManagerName(session.username)}
      courseName={session.course_name}
      data={data}
    />
  );
}
