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
import {
  buildTournamentLeaderboard,
  getTournamentHoleSetup,
  loadTournamentScorecard,
} from "@/lib/tournaments/scoring-store";
import { getTournamentCourseSetup } from "@/lib/tournaments/course-setup";
import { listTournamentDivisions } from "@/lib/tournaments/divisions";
import { listTournamentMatches } from "@/lib/tournaments/matches";
import { getFinalizationPreview } from "@/lib/tournaments/lifecycle";
import { getTournamentHandicapProcessSummary } from "@/lib/tournaments/handicap-processing";
import { getPrimaryCourseLayout } from "@/lib/settings/store";

export const instant = false;

export const metadata = { title: "Manage Tournament | FairCard Manager Hub" };

export default async function TournamentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const sp = await searchParams;
  const golferParam = typeof sp.golfer === "string" ? sp.golfer : null;
  const teamParam = typeof sp.team === "string" ? sp.team : null;

  const tournament = await getTournamentForManager(session, id);
  if (!tournament) notFound();

  const rounds = [...(tournament.rounds ?? [])].sort(
    (a, b) => a.round_number - b.round_number
  );
  const currentRound =
    rounds.find((r) => r.status === "in_progress") ??
    rounds.find((r) => r.status === "scheduled") ??
    rounds[0] ??
    null;

  const [
    players,
    teams,
    leaderboard,
    courseSetup,
    holeSetup,
    divisions,
    matches,
    finalizationPreview,
    handicapSummary,
    courseLayout,
  ] = await Promise.all([
    listTournamentPlayers(session, id).catch(() => []),
    listTournamentTeams(session, id).catch(() => []),
    buildTournamentLeaderboard(session, id).catch(() => []),
    getTournamentCourseSetup(session, id),
    getTournamentHoleSetup(session, id).catch(() => []),
    listTournamentDivisions(session, id).catch(() => []),
    listTournamentMatches(session, id, currentRound?.id).catch(() => []),
    getFinalizationPreview(session, id).catch(() => null),
    tournament.finalized_at
      ? getTournamentHandicapProcessSummary(session, id).catch(() => null)
      : Promise.resolve(null),
    getPrimaryCourseLayout(session).catch(() => null),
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

  let scorecard = null;
  if (currentRound && (golferParam || teamParam)) {
    scorecard = await loadTournamentScorecard(session, {
      tournamentId: id,
      roundId: currentRound.id,
      golferId: golferParam,
      teamId: teamParam,
    }).catch(() => null);
  }

  // Course panel may show template holes; scoring only uses persisted setup.
  const courseForUi = {
    ...courseSetup,
    holes: courseSetup.holes,
  };

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl text-sm text-muted-foreground">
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
        courseSetup={courseForUi}
        courseLayout={courseLayout}
        divisions={divisions}
        matches={matches}
        scorecard={scorecard}
        selectedGolferId={golferParam}
        selectedTeamId={teamParam}
        finalizationPreview={finalizationPreview}
        handicapSummary={handicapSummary}
        persistedHoles={holeSetup}
      />
    </Suspense>
  );
}
