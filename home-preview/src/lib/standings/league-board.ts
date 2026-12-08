import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getLeagueForManager } from "@/lib/leagues/store";
import { SCORING_FORMAT_LABELS } from "@/lib/leagues/types";
import {
  classifyScorecardFreshness,
  rankLeaderboardRows,
} from "@/lib/standings/rank";
import type {
  LeagueStandingsMeta,
  LeagueWeekBoard,
  ScoreBasisFilter,
} from "@/lib/standings/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

const SEASON_POINTS_LIMITATION =
  "Season-long league points (wins/losses, place points, dropped weeks, and tiebreakers) are not configured in FairCard yet. Weekly boards use entered scorecards and the shared scoring engine only.";

export async function getLeagueStandingsMeta(
  session: ManagerSession,
  leagueId: string
): Promise<LeagueStandingsMeta | null> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) return null;

  const events = league.events ?? [];
  const boardable = events.filter((e) =>
    ["completed", "scheduled"].includes(e.status)
  );
  const current =
    boardable.slice().reverse().find((e) => e.status === "completed") ??
    boardable[0] ??
    null;

  const weeklySupported =
    league.scoring_format === "stroke_play" ||
    league.scoring_format === "points";

  return {
    id: league.id,
    name: league.name,
    seasonYear: league.season_year,
    scoringFormat: SCORING_FORMAT_LABELS[league.scoring_format],
    scoringBasis: league.scoring_basis,
    status: league.status,
    currentWeek: current?.week_number ?? null,
    totalWeeks: league.scheduled_weeks,
    participantCount: league.registered_players,
    seasonPointsSupported: false,
    seasonPointsLimitation: SEASON_POINTS_LIMITATION,
    weeklyBoardSupported: weeklySupported,
    matchPlayLimitation:
      league.scoring_format === "match_play"
        ? "League match-play head-to-head standings are not calculated yet. Use Live Scoring and pairings for match tracking."
        : null,
  };
}

/**
 * Weekly league board from league_scorecards — reuses ranking helpers from
 * the tournament/scoring engines. Does not invent season points.
 */
export async function buildLeagueWeekBoard(
  session: ManagerSession,
  options: {
    leagueId: string;
    eventId: string;
    basis?: ScoreBasisFilter;
  }
): Promise<LeagueWeekBoard | null> {
  const league = await getLeagueForManager(session, options.leagueId);
  if (!league) return null;
  const event = (league.events ?? []).find((e) => e.id === options.eventId);
  if (!event) return null;

  if (event.status === "cancelled" || event.status === "postponed") {
    return {
      leagueId: league.id,
      eventId: event.id,
      weekNumber: event.week_number,
      eventDate: event.event_date,
      eventStatus: event.status,
      freshness: "provisional",
      basis: options.basis ?? "gross",
      rows: [],
      limitation: `Week ${event.week_number} is ${event.status} and does not affect standings.`,
    };
  }

  if (league.scoring_format === "match_play") {
    return {
      leagueId: league.id,
      eventId: event.id,
      weekNumber: event.week_number,
      eventDate: event.event_date,
      eventStatus: event.status,
      freshness: "provisional",
      basis: options.basis ?? "gross",
      rows: [],
      limitation:
        "League match-play standings are not implemented. Scores are stored but not ranked as season points.",
    };
  }

  const supabase = requireSupabase();
  const { data: cards, error } = await supabase
    .from("league_scorecards")
    .select(
      "id, golfer_id, status, gross_total, net_total, points_total, holes_completed, playing_handicap"
    )
    .eq("league_event_id", event.id)
    .eq("league_id", league.id);

  if (error) {
    if (error.code === "42P01") {
      return {
        leagueId: league.id,
        eventId: event.id,
        weekNumber: event.week_number,
        eventDate: event.event_date,
        eventStatus: event.status,
        freshness: "live",
        basis: options.basis ?? "gross",
        rows: [],
        limitation:
          "League scorecard tables are not migrated yet. Apply 20260411_live_scoring.sql.",
      };
    }
    throw new Error("Could not load league scorecards.");
  }

  const golferIds = (cards ?? [])
    .map((c) => c.golfer_id)
    .filter(Boolean)
    .map(String);
  const nameById = new Map<string, string>();
  if (golferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", golferIds);
    for (const g of golfers ?? []) {
      nameById.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Golfer"
      );
    }
  }

  const requested =
    options.basis ??
    (league.scoring_format === "points"
      ? "points"
      : league.scoring_basis === "net"
        ? "net"
        : "gross");

  const rankBasis: "gross" | "net" | "points" =
    requested === "combined"
      ? league.scoring_format === "points"
        ? "points"
        : league.scoring_basis === "net"
          ? "net"
          : "gross"
      : requested === "points"
        ? "points"
        : requested === "net"
          ? "net"
          : "gross";

  const baseRows = (cards ?? []).map((card) => {
    const id = String(card.golfer_id);
    return {
      id,
      name: nameById.get(id) ?? "Golfer",
      grossTotal:
        card.gross_total == null ? null : Number(card.gross_total),
      netTotal: card.net_total == null ? null : Number(card.net_total),
      pointsTotal:
        card.points_total == null ? null : Number(card.points_total),
      holesCompleted: Number(card.holes_completed ?? 0),
      complete: ["submitted", "reviewed", "approved", "locked"].includes(
        String(card.status)
      ),
      status: String(card.status),
      playingHandicap:
        card.playing_handicap == null
          ? null
          : Number(card.playing_handicap),
      scorecardId: String(card.id),
      reviewHref: `/dashboard/scoring?league=${league.id}&event=${event.id}`,
    };
  });

  const ranked = rankLeaderboardRows(
    baseRows.map((row) => ({
      id: row.id,
      name: row.name,
      grossTotal: row.grossTotal,
      netTotal: row.netTotal,
      pointsTotal: row.pointsTotal,
      holesCompleted: row.holesCompleted,
      complete: row.complete,
    })),
    { basis: rankBasis }
  );

  const byId = new Map(baseRows.map((r) => [r.id, r]));
  const rows = ranked.map((r) => {
    const extra = byId.get(r.id)!;
    return {
      ...r,
      status: extra.status,
      playingHandicap: extra.playingHandicap,
      scorecardId: extra.scorecardId,
      reviewHref: extra.reviewHref,
    };
  });

  const freshness = classifyScorecardFreshness(
    rows.map((r) => r.status),
    false
  );

  let limitation: string | null = null;
  if (rankBasis === "net" && rows.every((r) => r.netTotal == null)) {
    limitation =
      "Net standings need playing handicaps plus course rating and slope. Configure course setup and handicaps, or switch to Gross.";
  }
  if (rows.length === 0) {
    limitation =
      limitation ??
      "No scores entered for this week yet. Enter scores in Live Scoring.";
  }

  return {
    leagueId: league.id,
    eventId: event.id,
    weekNumber: event.week_number,
    eventDate: event.event_date,
    eventStatus: event.status,
    freshness,
    basis: requested,
    rows,
    limitation,
  };
}
