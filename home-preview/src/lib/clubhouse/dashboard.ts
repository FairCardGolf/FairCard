import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listPendingHandicapReviews } from "@/lib/clubhouse/golfers";
import { listRecentActivityForManager } from "@/lib/clubhouse/activity";
import { notifyClubhouseManagers } from "@/lib/clubhouse/notifications";
import { listLeaguesForManager } from "@/lib/leagues/store";
import type { League, LeagueEvent } from "@/lib/leagues/types";
import { listTournamentsForManager } from "@/lib/tournaments/store";
import {
  FORMAT_LABELS,
  type Tournament,
} from "@/lib/tournaments/types";
import type {
  DashboardBundle,
  DashboardLeagueCard,
  DashboardTournamentCard,
  NeedsAttentionItem,
  UpcomingClubhouseEvent,
} from "@/lib/clubhouse/types";

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function formatDisplayDate(isoDate: string) {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function computeCurrentWeek(league: League): number {
  const events = [...(league.events ?? [])].sort(
    (a, b) => a.week_number - b.week_number
  );
  if (events.length === 0) return 0;
  const today = todayIsoDate();
  const completed = events.filter((e) => e.status === "completed").length;
  const next = events.find(
    (e) =>
      e.status === "scheduled" &&
      e.event_date >= today
  );
  if (next) return next.week_number;
  if (completed > 0) return Math.min(completed, league.scheduled_weeks);
  return events[0]?.week_number ?? 1;
}

function nextScheduledEvent(league: League): LeagueEvent | null {
  const today = todayIsoDate();
  const upcoming = (league.events ?? [])
    .filter(
      (e) =>
        (e.status === "scheduled" || e.status === "postponed") &&
        e.event_date >= today
    )
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
  return upcoming[0] ?? null;
}

function toLeagueCard(league: League): DashboardLeagueCard {
  const next = nextScheduledEvent(league);
  return {
    id: league.id,
    name: league.name,
    status: league.status,
    currentWeek: computeCurrentWeek(league),
    totalWeeks: league.scheduled_weeks,
    nextEventDate: next?.event_date ?? null,
    firstTeeTime:
      next?.first_tee_time ?? next?.start_time ?? league.default_start_time,
    holes: league.holes,
    registeredGolfers: league.registered_players,
    joinCode: league.join_code,
  };
}

async function countCompletedRounds(
  clubhouseId: string
): Promise<number> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return 0;
  const { count, error } = await supabase
    .from("golf_rounds")
    .select("id", { count: "exact", head: true })
    .eq("clubhouse_id", clubhouseId)
    .eq("status", "completed");
  if (error) {
    console.error("countCompletedRounds:", error);
    return 0;
  }
  return count ?? 0;
}

function toTournamentCard(tournament: Tournament): DashboardTournamentCard {
  return {
    id: tournament.id,
    name: tournament.name,
    status: tournament.status,
    startDate: tournament.start_date,
    endDate: tournament.end_date,
    formatLabel: FORMAT_LABELS[tournament.tournament_format],
    roundsCount: tournament.rounds_count,
    registeredGolfers: tournament.registered_golfers,
    joinCode: tournament.join_code,
  };
}

async function buildUpcomingEvents(
  leagues: League[],
  tournaments: Tournament[]
): Promise<UpcomingClubhouseEvent[]> {
  const today = todayIsoDate();
  const items: UpcomingClubhouseEvent[] = [];

  for (const league of leagues) {
    for (const event of league.events ?? []) {
      if (event.status === "cancelled") continue;
      if (event.event_date < today) continue;
      items.push({
        id: event.id,
        leagueId: league.id,
        name: `${league.name} — Week ${event.week_number}`,
        date: event.event_date,
        startTeeTime: event.first_tee_time ?? event.start_time,
        eventType: "League",
        registeredGolfers: event.participating_golfers || league.registered_players,
        status: event.status,
        href: `/dashboard/leagues/${league.id}`,
      });
    }
  }

  for (const tournament of tournaments) {
    if (
      tournament.status === "archived" ||
      tournament.status === "completed" ||
      tournament.status === "draft"
    ) {
      continue;
    }
    if (tournament.start_date < today && !tournament.end_date) continue;
    if (tournament.end_date && tournament.end_date < today) continue;
    items.push({
      id: tournament.id,
      leagueId: tournament.id,
      name: tournament.name,
      date: tournament.start_date,
      startTeeTime: tournament.first_tee_time,
      eventType: "Tournament",
      registeredGolfers: tournament.registered_golfers,
      status: tournament.status,
      href: `/dashboard/tournaments/${tournament.id}`,
    });
  }

  return items
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTeeTime.localeCompare(b.startTeeTime))
    .slice(0, 8);
}

async function buildNeedsAttention(
  clubhouseId: string,
  leagues: League[],
  pendingCount: number
): Promise<NeedsAttentionItem[]> {
  const items: NeedsAttentionItem[] = [];
  const today = todayIsoDate();
  const horizon = new Date();
  horizon.setDate(horizon.getDate() + 14);
  const horizonIso = horizon.toISOString().slice(0, 10);

  if (pendingCount > 0) {
    items.push({
      id: "handicap-reviews",
      title: "New players awaiting handicap review",
      detail: `${pendingCount} golfer${pendingCount === 1 ? "" : "s"} need an initial FairCard Handicap.`,
      href: "/dashboard#handicap-review",
      kind: "handicap_review",
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return items;

  for (const league of leagues) {
    if (league.status === "archived" || league.status === "completed") continue;
    for (const event of league.events ?? []) {
      if (event.status !== "scheduled") continue;
      if (event.event_date < today || event.event_date > horizonIso) continue;

      const { data: pairings } = await supabase
        .from("league_pairings")
        .select("id, tee_time, status")
        .eq("league_event_id", event.id);

      const pairingRows = pairings ?? [];
      if (pairingRows.length === 0) {
        items.push({
          id: `pairings-${event.id}`,
          title: "League night needs pairings",
          detail: `${league.name} — Week ${event.week_number} (${formatDisplayDate(event.event_date)})`,
          href: `/dashboard/leagues/${league.id}/events/${event.id}/pairings`,
          kind: "pairings_required",
        });
        await notifyClubhouseManagers(clubhouseId, {
          type: "pairings_required",
          title: "Pairings needed",
          body: `${league.name} Week ${event.week_number} needs pairings.`,
          href: `/dashboard/leagues/${league.id}/events/${event.id}/pairings`,
          relatedLeagueId: league.id,
          relatedEventId: event.id,
        });
        continue;
      }

      const missingTee = pairingRows.some(
        (p) => !p.tee_time || String(p.tee_time).trim() === ""
      );
      if (missingTee) {
        items.push({
          id: `tees-${event.id}`,
          title: "Pairings missing tee times",
          detail: `${league.name} — Week ${event.week_number} (${formatDisplayDate(event.event_date)})`,
          href: `/dashboard/leagues/${league.id}/events/${event.id}/pairings`,
          kind: "tee_times_required",
        });
        await notifyClubhouseManagers(clubhouseId, {
          type: "tee_times_required",
          title: "Tee times needed",
          body: `${league.name} Week ${event.week_number} has pairings without tee times.`,
          href: `/dashboard/leagues/${league.id}/events/${event.id}/pairings`,
          relatedLeagueId: league.id,
          relatedEventId: event.id,
        });
      }
    }
  }

  return items.slice(0, 10);
}

export async function getDashboardBundle(
  session: ManagerSession
): Promise<DashboardBundle> {
  const empty: DashboardBundle = {
    summary: {
      activeLeagues: 0,
      clubhouseGolfers: 0,
      activeTournaments: 0,
      totalRoundsPlayed: 0,
    },
    leagues: [],
    tournaments: [],
    tournamentsAvailable: false,
    pendingReviews: [],
    standings: { leagues: [], rows: [], available: false },
    upcomingEvents: [],
    needsAttention: [],
    recentActivity: [],
  };

  if (!isSupabaseConfigured()) return empty;

  try {
    const clubhouse = await resolveClubhouseForManager(session);
    const [leagues, tournaments] = await Promise.all([
      listLeaguesForManager(session),
      listTournamentsForManager(session),
    ]);

    const activeLeagues = leagues.filter(
      (l) => l.status === "active" || l.status === "upcoming"
    );
    const leagueCards = activeLeagues
      .map(toLeagueCard)
      .sort((a, b) => a.name.localeCompare(b.name));

    const activeTournaments = tournaments.filter(
      (t) => t.status === "active" || t.status === "upcoming"
    );
    const tournamentCards = activeTournaments
      .map(toTournamentCard)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));

    const pendingReviews = await listPendingHandicapReviews(session);
    const clubhouseGolfers = clubhouse
      ? await (async () => {
          const supabase = getSupabaseAdmin();
          if (!supabase) return 0;
          const { count } = await supabase
            .from("clubhouse_memberships")
            .select("id", { count: "exact", head: true })
            .eq("clubhouse_id", clubhouse.id)
            .eq("status", "active");
          return count ?? 0;
        })()
      : 0;

    const totalRoundsPlayed = clubhouse
      ? await countCompletedRounds(clubhouse.id)
      : 0;

    const upcomingEvents = await buildUpcomingEvents(leagues, tournaments);
    const needsAttention = clubhouse
      ? await buildNeedsAttention(
          clubhouse.id,
          leagues,
          pendingReviews.length
        )
      : [];
    const recentActivity = await listRecentActivityForManager(session, 10);

    return {
      summary: {
        activeLeagues: activeLeagues.filter((l) => l.status === "active")
          .length,
        clubhouseGolfers,
        activeTournaments: activeTournaments.filter((t) => t.status === "active")
          .length,
        totalRoundsPlayed,
      },
      leagues: leagueCards,
      tournaments: tournamentCards,
      tournamentsAvailable: true,
      pendingReviews,
      standings: {
        leagues: activeLeagues.map((l) => ({ id: l.id, name: l.name })),
        rows: [],
        available: false,
      },
      upcomingEvents,
      needsAttention,
      recentActivity,
    };
  } catch (error) {
    console.error("getDashboardBundle:", error);
    return empty;
  }
}
