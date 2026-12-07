import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TournamentDetail } from "@/components/manager-hub/tournaments/tournament-detail";
import { getSession } from "@/lib/auth";
import { getTournamentForManager } from "@/lib/tournaments/store";
import {
  listTournamentPlayers,
  listTournamentTeams,
} from "@/lib/tournaments/players";
import { listTournamentPairings } from "@/lib/tournaments/pairings-store";
import { buildTournamentLeaderboard } from "@/lib/tournaments/scoring-store";

export const instant = false;

export const metadata = { title: "Manage Tournament | FairCard Manager Hub" };

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const tournament = await getTournamentForManager(session, id);
  if (!tournament) notFound();

  const [players, teams, leaderboard] = await Promise.all([
    listTournamentPlayers(session, id).catch(() => []),
    listTournamentTeams(session, id).catch(() => []),
    buildTournamentLeaderboard(session, id).catch(() => []),
  ]);

  const pairingsByRound: Record<
    string,
    Awaited<ReturnType<typeof listTournamentPairings>>
  > = {};
  for (const round of tournament.rounds ?? []) {
    pairingsByRound[round.id] = await listTournamentPairings(
      session,
      id,
      round.id
    ).catch(() => []);
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl text-sm text-slate-500">
          Loading tournament…
        </div>
      }
    >
      <TournamentDetail
        tournament={tournament}
        players={players}
        teams={teams}
        pairingsByRound={pairingsByRound}
        leaderboard={leaderboard}
      />
    </Suspense>
  );
}
