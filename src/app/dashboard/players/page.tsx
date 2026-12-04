import { redirect } from "next/navigation";
import { PlayersPage } from "@/components/manager-hub/players-page";
import { getSession } from "@/lib/auth";

export const instant = false;

export const metadata = {
  title: "Players | FairCard Manager Hub",
};

export default async function DashboardPlayersPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  return <PlayersPage courseName={session.course_name} />;
}
