import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listLeaguesForManager } from "@/lib/leagues/store";
import { listTournamentsForManager } from "@/lib/tournaments/store";
import {
  SCORING_FORMAT_LABELS,
  type ScoringFormat,
} from "@/lib/leagues/types";
import {
  FORMAT_LABELS,
  type TournamentFormat,
} from "@/lib/tournaments/types";
import {
  buildLeagueWeekBoard,
  getLeagueStandingsMeta,
} from "@/lib/standings/league-board";
import { buildTournamentStandingsBoard } from "@/lib/standings/tournament-board";
import {
  CORRECTIONS_LIMITATION,
  PAYOUTS_LIMITATION,
  RESULT_VERSION_NOTE,
  SEASON_POINTS_LIMITATION,
  SKINS_LIMITATION,
} from "@/lib/results/limitations";
import { sanitizePublicImageUrl } from "@/lib/security/public-url";
import type {
  ResultDetail,
  ResultListItem,
  ResultsBundle,
  ResultsSummary,
  ResultsTab,
  SeasonResultDetail,
} from "@/lib/results/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

function isTeamTournamentFormat(format: string) {
  return (
    format === "best_ball_2" ||
    format === "scramble_2" ||
    format === "scramble_3" ||
    format === "scramble_4" ||
    format === "alternate_shot"
  );
}

export async function getResultsSummary(
  session: ManagerSession
): Promise<ResultsSummary> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const [leagues, tournaments] = await Promise.all([
    listLeaguesForManager(session),
    listTournamentsForManager(session).catch(() => []),
  ]);

  const completedLeagueSeasons = leagues.filter(
    (l) => l.status === "completed"
  ).length;
  const completedLeagueRounds = leagues.reduce(
    (sum, l) =>
      sum + (l.events ?? []).filter((e) => e.status === "completed").length,
    0
  );
  const completedTournaments = tournaments.filter(
    (t) => t.status === "completed" || Boolean(t.finalized_at)
  ).length;

  let recordedScorecards = 0;
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const leagueIds = leagues.map((l) => l.id);
    const tournamentIds = tournaments.map((t) => t.id);
    if (leagueIds.length) {
      const { count } = await supabase
        .from("league_scorecards")
        .select("id", { count: "exact", head: true })
        .in("league_id", leagueIds);
      recordedScorecards += count ?? 0;
    }
    if (tournamentIds.length) {
      const { count } = await supabase
        .from("tournament_scorecards")
        .select("id", { count: "exact", head: true })
        .in("tournament_id", tournamentIds);
      recordedScorecards += count ?? 0;
    }
  }

  return {
    completedLeagueRounds,
    completedTournaments,
    recordedScorecards,
    completedLeagueSeasons,
    generatedAt: new Date().toISOString(),
  };
}

export type ResultsQuery = {
  tab: ResultsTab;
  year: string;
  leagueId: string;
  tournamentId: string;
  format: string;
  competitionType: string;
  basis: string;
  query: string;
  dateFrom: string;
  dateTo: string;
};

export async function getResultsBundle(
  session: ManagerSession,
  query: ResultsQuery
): Promise<ResultsBundle> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const [summary, leagues, tournaments] = await Promise.all([
    getResultsSummary(session),
    listLeaguesForManager(session),
    listTournamentsForManager(session).catch(() => []),
  ]);

  const supabase = getSupabaseAdmin();
  const { data: clubhouseRow } = supabase
    ? await supabase
        .from("clubhouses")
        .select("id, name, logo_url")
        .eq("id", clubhouse.id)
        .maybeSingle()
    : { data: null };

  const items: ResultListItem[] = [];

  // Completed league weeks
  for (const league of leagues) {
    for (const event of league.events ?? []) {
      if (event.status !== "completed") continue;
      items.push({
        id: `league-week:${event.id}`,
        kind: "league_week",
        name: `${league.name} · Week ${event.week_number}`,
        designation: "League",
        completedDate: event.event_date,
        formatLabel:
          SCORING_FORMAT_LABELS[league.scoring_format as ScoringFormat] ??
          league.scoring_format,
        participantCount: event.participating_golfers || 0,
        participantLabel: "golfers",
        weekOrRoundsLabel: `Week ${event.week_number}`,
        winnerName: null,
        winningScoreLabel: null,
        finalizationStatus: "Completed week",
        leagueId: league.id,
        eventId: event.id,
        seasonYear: league.season_year,
        competitionType:
          league.competition_type === "team" ? "team" : "individual",
        scoringBasis: league.scoring_basis,
        formatKey: league.scoring_format,
      });
    }
  }

  // Finalized / completed tournaments
  for (const tournament of tournaments) {
    if (tournament.status !== "completed" && !tournament.finalized_at) continue;
    const format = tournament.tournament_format as TournamentFormat;
    items.push({
      id: `tournament:${tournament.id}`,
      kind: "tournament",
      name: tournament.name,
      designation: "Tournament",
      completedDate:
        tournament.finalized_at?.slice(0, 10) ??
        tournament.end_date ??
        tournament.start_date,
      formatLabel: FORMAT_LABELS[format] ?? format,
      participantCount: tournament.registered_golfers ?? 0,
      participantLabel: isTeamTournamentFormat(format) ? "teams/golfers" : "golfers",
      weekOrRoundsLabel: `${tournament.rounds_count} round${tournament.rounds_count === 1 ? "" : "s"}`,
      winnerName: null,
      winningScoreLabel: null,
      finalizationStatus: tournament.finalized_at
        ? "Finalized"
        : "Completed",
      tournamentId: tournament.id,
      competitionType: isTeamTournamentFormat(format) ? "team" : "individual",
      scoringBasis: tournament.scoring_basis,
      formatKey: format,
    });
  }

  // Completed seasons
  for (const league of leagues) {
    if (league.status !== "completed") continue;
    const completedWeeks = (league.events ?? []).filter(
      (e) => e.status === "completed"
    ).length;
    items.push({
      id: `season:${league.id}`,
      kind: "season",
      name: `${league.name} · ${league.season_year}`,
      designation: "Season",
      completedDate: league.end_date ?? league.start_date,
      formatLabel:
        SCORING_FORMAT_LABELS[league.scoring_format as ScoringFormat] ??
        league.scoring_format,
      participantCount: league.registered_players,
      participantLabel: "golfers",
      weekOrRoundsLabel: `${completedWeeks} completed week${completedWeeks === 1 ? "" : "s"}`,
      winnerName: null,
      winningScoreLabel: null,
      finalizationStatus: "Season completed",
      leagueId: league.id,
      seasonYear: league.season_year,
      competitionType:
        league.competition_type === "team" ? "team" : "individual",
      scoringBasis: league.scoring_basis,
      formatKey: league.scoring_format,
    });
  }

  const q = query.query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (query.tab === "leagues" && item.kind !== "league_week") return false;
    if (query.tab === "tournaments" && item.kind !== "tournament") return false;
    if (query.tab === "seasons" && item.kind !== "season") return false;

    if (query.year !== "all") {
      const year = Number(query.year);
      if (item.seasonYear && item.seasonYear !== year) return false;
      if (
        !item.seasonYear &&
        item.completedDate &&
        !item.completedDate.startsWith(String(year))
      ) {
        return false;
      }
    }

    if (query.leagueId && item.leagueId !== query.leagueId) return false;
    if (query.tournamentId && item.tournamentId !== query.tournamentId) {
      return false;
    }
    if (query.format !== "all" && item.formatKey !== query.format) return false;
    if (
      query.competitionType !== "all" &&
      item.competitionType !== query.competitionType
    ) {
      return false;
    }
    if (query.basis !== "all" && item.scoringBasis !== query.basis) {
      // combined tournaments: allow through if basis filter is gross/net and item is combined
      if (item.scoringBasis !== "combined") return false;
    }
    if (query.dateFrom && item.completedDate && item.completedDate < query.dateFrom) {
      return false;
    }
    if (query.dateTo && item.completedDate && item.completedDate > query.dateTo) {
      return false;
    }
    if (q && !item.name.toLowerCase().includes(q)) return false;
    return true;
  });

  // Enrich winners for a limited set (selected / first page) to avoid N+1 storms.
  // Full enrichment happens when opening detail.
  filtered.sort((a, b) =>
    String(b.completedDate ?? "").localeCompare(String(a.completedDate ?? ""))
  );

  const years = [
    ...new Set([
      ...leagues.map((l) => l.season_year),
      ...tournaments
        .map((t) => Number(String(t.start_date).slice(0, 4)))
        .filter((y) => Number.isFinite(y)),
    ]),
  ].sort((a, b) => b - a);

  const formatMap = new Map<string, string>();
  for (const item of items) {
    formatMap.set(item.formatKey, item.formatLabel);
  }

  return {
    clubhouse: {
      id: clubhouse.id,
      name: String(clubhouseRow?.name ?? clubhouse.name),
      logoUrl: sanitizePublicImageUrl(
        clubhouseRow?.logo_url ? String(clubhouseRow.logo_url) : null
      ),
    },
    summary,
    filters: {
      years,
      leagues: leagues
        .filter((l) => l.status !== "archived")
        .map((l) => ({
          id: l.id,
          name: l.name,
          seasonYear: l.season_year,
        })),
      tournaments: tournaments
        .filter((t) => t.status === "completed" || Boolean(t.finalized_at))
        .map((t) => ({
          id: t.id,
          name: t.name,
          year: String(t.start_date).slice(0, 4),
        })),
      formats: [...formatMap.entries()].map(([value, label]) => ({
        value,
        label,
      })),
    },
    items: filtered,
    limitations: [
      SEASON_POINTS_LIMITATION,
      SKINS_LIMITATION,
      PAYOUTS_LIMITATION,
      CORRECTIONS_LIMITATION,
      RESULT_VERSION_NOTE,
    ],
  };
}

export async function getResultDetail(
  session: ManagerSession,
  options: {
    kind: "league_week" | "tournament" | "season";
    leagueId?: string;
    eventId?: string;
    tournamentId?: string;
    basis?: string;
    divisionId?: string | null;
  }
): Promise<ResultDetail | null> {
  if (options.kind === "league_week") {
    if (!options.leagueId || !options.eventId) return null;
    const meta = await getLeagueStandingsMeta(session, options.leagueId);
    if (!meta) return null;
    const board = await buildLeagueWeekBoard(session, {
      leagueId: options.leagueId,
      eventId: options.eventId,
      basis: (options.basis as "gross" | "net" | "points" | "combined") ?? "gross",
    });
    if (!board) return null;

    return {
      kind: "league_week",
      leagueId: options.leagueId,
      leagueName: meta.name,
      seasonYear: meta.seasonYear,
      eventId: board.eventId,
      weekNumber: board.weekNumber,
      eventDate: board.eventDate,
      eventStatus: board.eventStatus,
      formatLabel: meta.scoringFormat,
      scoringBasis: meta.scoringBasis,
      rows: board.rows,
      limitation: board.limitation,
      seasonPointsSupported: false,
      seasonPointsLimitation: SEASON_POINTS_LIMITATION,
      skinsAvailable: false,
      skinsLimitation: SKINS_LIMITATION,
      payoutsAvailable: false,
      payoutsLimitation: PAYOUTS_LIMITATION,
      correctionsBlocked: true,
      correctionsLimitation: CORRECTIONS_LIMITATION,
      versionNumber: null,
      scorecardCount: board.rows.length,
    };
  }

  if (options.kind === "tournament") {
    if (!options.tournamentId) return null;
    const board = await buildTournamentStandingsBoard(session, {
      tournamentId: options.tournamentId,
      basis: (options.basis as "gross" | "net" | "points" | "combined") ?? "gross",
      divisionId: options.divisionId ?? null,
    });
    if (!board) return null;

    const supabase = requireSupabase();
    const { count } = await supabase
      .from("tournament_scorecards")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", options.tournamentId);

    return {
      kind: "tournament",
      tournamentId: board.meta.id,
      name: board.meta.name,
      formatLabel: board.meta.format,
      formatKey: board.meta.format,
      scoringBasis: board.meta.scoringBasis,
      startDate: board.meta.startDate,
      endDate: board.meta.endDate,
      finalizedAt: board.meta.finalized ? board.meta.endDate : null,
      currentRound: board.meta.currentRound,
      totalRounds: board.meta.totalRounds,
      rows: board.rows,
      matches: board.matches,
      divisions: board.divisions,
      netAvailable: board.meta.netAvailable,
      netLimitation: board.meta.netLimitation,
      skinsAvailable: false,
      skinsLimitation: SKINS_LIMITATION,
      payoutsAvailable: false,
      payoutsLimitation: PAYOUTS_LIMITATION,
      correctionsBlocked: true,
      correctionsLimitation: CORRECTIONS_LIMITATION,
      versionNumber: null,
      scorecardCount: count ?? board.rows.length,
    };
  }

  if (options.kind === "season") {
    if (!options.leagueId) return null;
    return getSeasonResultDetail(session, options.leagueId);
  }

  return null;
}

async function getSeasonResultDetail(
  session: ManagerSession,
  leagueId: string
): Promise<SeasonResultDetail | null> {
  const leagues = await listLeaguesForManager(session);
  const league = leagues.find((l) => l.id === leagueId);
  if (!league) return null;

  const supabase = getSupabaseAdmin();
  const completed = (league.events ?? []).filter((e) => e.status === "completed");
  const weeks = [];
  const golferIds = new Set<string>();

  for (const event of completed) {
    let scorecardCount = 0;
    if (supabase) {
      const { data: cards } = await supabase
        .from("league_scorecards")
        .select("golfer_id")
        .eq("league_event_id", event.id)
        .eq("league_id", league.id);
      scorecardCount = cards?.length ?? 0;
      for (const c of cards ?? []) {
        if (c.golfer_id) golferIds.add(String(c.golfer_id));
      }
    }
    weeks.push({
      id: event.id,
      weekNumber: event.week_number,
      eventDate: event.event_date,
      status: event.status,
      scorecardCount,
    });
  }

  return {
    kind: "season",
    leagueId: league.id,
    leagueName: league.name,
    seasonYear: league.season_year,
    startDate: league.start_date,
    endDate: league.end_date,
    completedWeeks: completed.length,
    totalWeeks: league.scheduled_weeks,
    participatingGolfers: golferIds.size || league.registered_players,
    weeks: weeks.sort((a, b) => a.weekNumber - b.weekNumber),
    seasonPointsSupported: false,
    seasonPointsLimitation: SEASON_POINTS_LIMITATION,
    championName: null,
    championLimitation:
      "Season champions are not declared until configurable league place-point standings are implemented and tested.",
  };
}

