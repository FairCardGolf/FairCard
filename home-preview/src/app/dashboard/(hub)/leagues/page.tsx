import { redirect } from "next/navigation";
import { LeaguesList } from "@/components/manager-hub/leagues/leagues-list";
import { getSession } from "@/lib/auth";
import {
  getLeagueStatsForManager,
  isLeagueDatabaseConfigured,
  listLeaguesForManager,
} from "@/lib/leagues/store";

export const instant = false;

export const metadata = { title: "Leagues | FairCard Manager Hub" };

export default async function LeaguesPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [leagues, stats] = await Promise.all([
    listLeaguesForManager(session),
    getLeagueStatsForManager(session),
  ]);

  return (
    <LeaguesList
      leagues={leagues}
      stats={stats}
      courseName={session.course_name}
      databaseConfigured={isLeagueDatabaseConfigured()}
    />
  );
}
