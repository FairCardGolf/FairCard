import { redirect } from "next/navigation";
import { TournamentsList } from "@/components/manager-hub/tournaments/tournaments-list";
import { getSession } from "@/lib/auth";
import {
  getTournamentStatsForManager,
  isTournamentDatabaseConfigured,
  listTournamentsForManager,
} from "@/lib/tournaments/store";

export const instant = false;

export const metadata = { title: "Tournaments | FairCard Manager Hub" };

export default async function TournamentsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [tournaments, stats] = await Promise.all([
    listTournamentsForManager(session),
    getTournamentStatsForManager(session),
  ]);

  return (
    <TournamentsList
      tournaments={tournaments}
      stats={stats}
      courseName={session.course_name}
      databaseConfigured={isTournamentDatabaseConfigured()}
    />
  );
}
