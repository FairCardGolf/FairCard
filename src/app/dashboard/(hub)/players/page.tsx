import { redirect } from "next/navigation";
import { GuestGolfersPanel } from "@/components/manager-hub/guests/guest-golfers-panel";
import { PlayersPage } from "@/components/manager-hub/players-page";
import { getSession } from "@/lib/auth";
import { listClubhousePlayersForManager } from "@/lib/clubhouse/golfers";
import { listGuestGolfersForManager } from "@/lib/guests/store";

export const instant = false;

export const metadata = {
  title: "Players | FairCard Manager Hub",
};

export default async function DashboardPlayersPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const [players, guests] = await Promise.all([
    listClubhousePlayersForManager(session),
    listGuestGolfersForManager(session, { includeArchived: true }).catch(
      () => []
    ),
  ]);
  return (
    <div className="space-y-8">
      <PlayersPage courseName={session.course_name} players={players} />
      <div className="mx-auto max-w-7xl">
        <GuestGolfersPanel guests={guests} />
      </div>
    </div>
  );
}
