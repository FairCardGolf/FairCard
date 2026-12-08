import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import {
  getStandingsBundle,
  getLeagueStandingsMeta,
  buildLeagueWeekBoard,
  buildTournamentStandingsBoard,
} from "@/lib/standings/service";
import { getLeagueForManager } from "@/lib/leagues/store";
import { StandingsPageClient } from "@/components/manager-hub/standings/standings-page";

export const metadata = { title: "Standings | FairCard Manager Hub" };

export default async function StandingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const tab =
    (typeof params.tab === "string" && params.tab === "tournaments"
      ? "tournaments"
      : "leagues") as "leagues" | "tournaments";
  const season =
    typeof params.season === "string" ? params.season : "all";
  const leagueId = typeof params.league === "string" ? params.league : "";
  const eventId = typeof params.event === "string" ? params.event : "";
  const tournamentId =
    typeof params.tournament === "string" ? params.tournament : "";
  const basis = typeof params.basis === "string" ? params.basis : "gross";
  const divisionId =
    typeof params.division === "string" ? params.division : "";
  const query = typeof params.q === "string" ? params.q : "";

  const bundle = await getStandingsBundle(session);

  let leagueMeta = null;
  let weekBoard = null;
  let leagueEvents: Array<{
    id: string;
    week_number: number;
    event_date: string;
    status: string;
  }> = [];
  let tournamentBoard = null;

  if (tab === "leagues" && leagueId) {
    leagueMeta = await getLeagueStandingsMeta(session, leagueId);
    const league = await getLeagueForManager(session, leagueId);
    leagueEvents = (league?.events ?? []).map((e) => ({
      id: e.id,
      week_number: e.week_number,
      event_date: e.event_date,
      status: e.status,
    }));
    const resolvedEventId =
      eventId ||
      leagueEvents.find((e) => e.status === "completed")?.id ||
      leagueEvents.find((e) => e.status === "scheduled")?.id ||
      leagueEvents[0]?.id ||
      "";
    if (resolvedEventId) {
      weekBoard = await buildLeagueWeekBoard(session, {
        leagueId,
        eventId: resolvedEventId,
        basis: basis as "gross" | "net" | "points" | "combined",
      });
    }
  }

  if (tab === "tournaments" && tournamentId) {
    tournamentBoard = await buildTournamentStandingsBoard(session, {
      tournamentId,
      basis: basis as "gross" | "net" | "points" | "combined",
      divisionId: divisionId || null,
    });
  }

  return (
    <StandingsPageClient
      bundle={bundle}
      leagueMeta={leagueMeta}
      weekBoard={weekBoard}
      tournamentBoard={tournamentBoard}
      leagueEvents={leagueEvents}
      initial={{
        tab,
        season,
        leagueId,
        eventId: weekBoard?.eventId || eventId,
        tournamentId,
        basis,
        divisionId,
        query,
      }}
    />
  );
}
