import { redirect } from "next/navigation";
import { LiveScoringPage } from "@/components/manager-hub/live-scoring/live-scoring-page";
import { getSession } from "@/lib/auth";
import {
  getLiveScoringSummary,
  listLiveEvents,
  listScoringIssues,
} from "@/lib/live-scoring/dashboard";
import {
  getLiveLeaderboardPreview,
  listLeaguePlayingGroups,
  listTournamentPlayingGroups,
  loadLiveTournamentScorecard,
} from "@/lib/live-scoring/groups";
import { loadLeagueScorecard } from "@/lib/live-scoring/league-scoring";
import {
  getLeagueEventFinalizationReadiness,
  getTournamentFinalizationReadiness,
} from "@/lib/live-scoring/finalization";
import { getLeagueForManager } from "@/lib/leagues/store";
import type { LivePlayingGroup, LiveScorecardDetail } from "@/lib/live-scoring/types";
import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { FinalizationReadiness } from "@/lib/live-scoring/finalization";

export const instant = false;

export const metadata = { title: "Live Scoring | FairCard Manager Hub" };

export default async function ScoringPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const sp = await searchParams;
  const kindParam =
    typeof sp.kind === "string" &&
    (sp.kind === "league" || sp.kind === "tournament")
      ? sp.kind
      : "all";
  const eventId = typeof sp.id === "string" ? sp.id : null;
  const roundId = typeof sp.round === "string" ? sp.round : null;
  const golferId = typeof sp.golfer === "string" ? sp.golfer : null;
  const scorecardId = typeof sp.scorecard === "string" ? sp.scorecard : null;

  const [summary, events, issues] = await Promise.all([
    getLiveScoringSummary(session),
    listLiveEvents(session, {
      kind: kindParam === "all" ? undefined : kindParam,
    }),
    listScoringIssues(session),
  ]);

  let groups: LivePlayingGroup[] = [];
  let scorecard: LiveScorecardDetail | null = null;
  let leaderboard: LeaderboardRow[] = [];
  let readiness: FinalizationReadiness | null = null;

  const selectedCard = eventId
    ? events.find((e) => e.id === eventId) ??
      (await listLiveEvents(session)).find((e) => e.id === eventId) ??
      null
    : null;

  const activeRound = roundId ?? selectedCard?.roundOrEventId ?? null;
  let selected = selectedCard;
  if (selected?.kind === "league" && activeRound) {
    const league = await getLeagueForManager(session, selected.id).catch(() => null);
    const week = league?.events?.find((event) => event.id === activeRound);
    if (week) {
      selected = {
        ...selected,
        periodLabel: `Week ${week.week_number}`,
        eventDate: week.event_date,
        startTime: week.first_tee_time ?? week.start_time,
        holes: week.holes,
        roundOrEventId: week.id,
        finalized: Boolean(week.finalized_at),
      };
    }
  }

  if (selected && activeRound) {
    if (selected.kind === "tournament") {
      groups = await listTournamentPlayingGroups(
        session,
        selected.id,
        activeRound
      ).catch(() => []);
      leaderboard = await getLiveLeaderboardPreview(session, selected.id).catch(
        () => []
      );
      readiness = await getTournamentFinalizationReadiness(
        session,
        selected.id
      ).catch(() => null);

      if (golferId || scorecardId) {
        scorecard = await loadLiveTournamentScorecard(
          session,
          selected.id,
          activeRound,
          { golferId, scorecardId }
        ).catch(() => null);
      } else if (groups[0]?.golferIds[0]) {
        scorecard = await loadLiveTournamentScorecard(
          session,
          selected.id,
          activeRound,
          { golferId: groups[0].golferIds[0] }
        ).catch(() => null);
      }
    } else {
      groups = await listLeaguePlayingGroups(
        session,
        selected.id,
        activeRound
      ).catch(() => []);
      readiness = await getLeagueEventFinalizationReadiness(
        session,
        selected.id,
        activeRound
      ).catch(() => null);

      const targetGolfer = golferId ?? groups[0]?.golferIds[0] ?? null;
      if (targetGolfer) {
        const [loaded, league] = await Promise.all([
          loadLeagueScorecard(session, {
            leagueId: selected.id,
            eventId: activeRound,
            golferId: targetGolfer,
          }).catch(() => null),
          getLeagueForManager(session, selected.id).catch(() => null),
        ]);
        if (loaded) {
          const supabaseGolferName =
            groups
              .flatMap((g) =>
                g.golferIds.map((id, i) => ({
                  id,
                  name: g.golferNames[i] ?? "Golfer",
                }))
              )
              .find((g) => g.id === targetGolfer)?.name ?? "Golfer";
          scorecard = {
            id: loaded.id ?? "new",
            kind: "league",
            competitionId: selected.id,
            roundOrEventId: activeRound,
            pairingId: loaded.pairingId,
            golferId: targetGolfer,
            teamId: null,
            displayName: supabaseGolferName,
            playerCode: null,
            playingHandicap: loaded.playingHandicap,
            status: loaded.status,
            revision: loaded.revision,
            format: league?.scoring_format ?? "stroke_play",
            scoringBasis: league?.scoring_basis ?? "gross",
            grossTotal: loaded.grossTotal,
            netTotal: loaded.netTotal,
            pointsTotal: loaded.pointsTotal,
            holesCompleted: loaded.holesCompleted,
            holes: loaded.holes.map((h) => {
              const s = loaded.scores.find(
                (row) => row.hole_number === h.hole_number
              );
              return {
                hole_number: h.hole_number,
                par: h.par,
                stroke_index: h.stroke_index,
                gross: s?.gross ?? null,
                net: null,
                points: null,
                strokes_received: 0,
                picked_up: Boolean(s?.picked_up),
                conceded: false,
              };
            }),
            finalized: Boolean(
              league?.events?.find((event) => event.id === activeRound)
                ?.finalized_at
            ),
          };
        }
      }
    }
  }

  const displayEvents =
    selected && selected.kind === "league"
      ? events.map((event) => (event.id === selected.id ? selected : event))
      : events;

  return (
    <LiveScoringPage
      summary={summary}
      events={displayEvents}
      issues={issues}
      initialKind={kindParam}
      initialEventId={eventId}
      initialRoundId={activeRound}
      groups={groups}
      scorecard={scorecard}
      leaderboard={leaderboard}
      readiness={readiness}
      loadedAt={new Date().toISOString()}
    />
  );
}
