import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import {
  getResultDetail,
  getResultsBundle,
} from "@/lib/results/service";
import type { ResultsTab } from "@/lib/results/types";
import { ResultsPageClient } from "@/components/manager-hub/results/results-page";

export const instant = false;

export const metadata = { title: "Results | FairCard Manager Hub" };

function parseTab(value: string | undefined): ResultsTab {
  if (
    value === "leagues" ||
    value === "tournaments" ||
    value === "seasons" ||
    value === "all"
  ) {
    return value;
  }
  return "all";
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const tab = parseTab(typeof params.tab === "string" ? params.tab : "all");
  const year = typeof params.year === "string" ? params.year : "all";
  const leagueId = typeof params.league === "string" ? params.league : "";
  const tournamentId =
    typeof params.tournament === "string" ? params.tournament : "";
  const eventId = typeof params.event === "string" ? params.event : "";
  const format = typeof params.format === "string" ? params.format : "all";
  const competitionType =
    typeof params.type === "string" ? params.type : "all";
  const basis = typeof params.basis === "string" ? params.basis : "all";
  const query = typeof params.q === "string" ? params.q : "";
  const dateFrom = typeof params.from === "string" ? params.from : "";
  const dateTo = typeof params.to === "string" ? params.to : "";
  const selected = typeof params.selected === "string" ? params.selected : "";

  const bundle = await getResultsBundle(session, {
    tab,
    year,
    leagueId,
    tournamentId,
    format,
    competitionType,
    basis,
    query,
    dateFrom,
    dateTo,
  });

  let detail = null;
  if (selected.startsWith("league-week:")) {
    const id = selected.slice("league-week:".length);
    let resolvedLeagueId = leagueId;
    if (!resolvedLeagueId) {
      const match = bundle.items.find(
        (item) => item.kind === "league_week" && item.eventId === (eventId || id)
      );
      resolvedLeagueId = match?.leagueId ?? "";
    }
    if (resolvedLeagueId) {
      detail = await getResultDetail(session, {
        kind: "league_week",
        leagueId: resolvedLeagueId,
        eventId: eventId || id,
        basis: basis === "all" ? "gross" : basis,
      });
    }
  } else if (selected.startsWith("tournament:")) {
    const id = selected.slice("tournament:".length);
    detail = await getResultDetail(session, {
      kind: "tournament",
      tournamentId: tournamentId || id,
      basis: basis === "all" ? "gross" : basis,
    });
  } else if (selected.startsWith("season:")) {
    const id = selected.slice("season:".length);
    detail = await getResultDetail(session, {
      kind: "season",
      leagueId: leagueId || id,
    });
  } else if (eventId && leagueId) {
    detail = await getResultDetail(session, {
      kind: "league_week",
      leagueId,
      eventId,
      basis: basis === "all" ? "gross" : basis,
    });
  } else if (tournamentId && tab === "tournaments") {
    detail = await getResultDetail(session, {
      kind: "tournament",
      tournamentId,
      basis: basis === "all" ? "gross" : basis,
    });
  }

  return (
    <ResultsPageClient
      bundle={bundle}
      detail={detail}
      initial={{
        tab,
        year,
        leagueId,
        tournamentId,
        eventId,
        format,
        competitionType,
        basis,
        query,
        dateFrom,
        dateTo,
        selected:
          selected ||
          (detail?.kind === "league_week"
            ? `league-week:${detail.eventId}`
            : detail?.kind === "tournament"
              ? `tournament:${detail.tournamentId}`
              : detail?.kind === "season"
                ? `season:${detail.leagueId}`
                : ""),
      }}
    />
  );
}
