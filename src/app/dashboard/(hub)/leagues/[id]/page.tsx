import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { LeagueDetail } from "@/components/manager-hub/leagues/league-detail";
import { getSession } from "@/lib/auth";
import { listClubhousePlayersForManager } from "@/lib/clubhouse/golfers";
import { listGuestGolfersForManager } from "@/lib/guests/store";
import { listLeaguePlayers } from "@/lib/leagues/players";
import { getLeagueForManager } from "@/lib/leagues/store";

export const instant = false;

export const metadata = { title: "Manage League | FairCard Manager Hub" };

export default async function LeagueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const league = await getLeagueForManager(session, id);
  if (!league) notFound();

  const [players, guests, leaguePlayers] = await Promise.all([
    listClubhousePlayersForManager(session).catch(() => []),
    listGuestGolfersForManager(session).catch(() => []),
    listLeaguePlayers(session, id).catch(() => []),
  ]);

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl text-sm text-muted-foreground">
          Loading league…
        </div>
      }
    >
      <LeagueDetail
        league={league}
        clubhouseGolfers={players.map((p) => ({
          id: p.golfer.id,
          first_name: p.golfer.first_name,
          last_name: p.golfer.last_name,
        }))}
        guestGolfers={guests.map((g) => ({
          id: g.id,
          first_name: g.first_name,
          last_name: g.last_name,
          handicap: g.handicap,
        }))}
        leaguePlayers={leaguePlayers}
      />
    </Suspense>
  );
}
