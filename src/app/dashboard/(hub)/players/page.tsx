import { redirect } from "next/navigation";
import { PlayersPage } from "@/components/manager-hub/players-page";
import { getSession } from "@/lib/auth";
import { listClubhousePlayersForManager } from "@/lib/clubhouse/golfers";

export const instant = false;

export const metadata = {
  title: "Players | FairCard Manager Hub",
};

export default async function DashboardPlayersPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const players = await listClubhousePlayersForManager(session);
  return (
    <PlayersPage courseName={session.course_name} players={players} />
  );
}
