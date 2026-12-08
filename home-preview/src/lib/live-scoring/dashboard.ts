import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listTournamentsForManager } from "@/lib/tournaments/store";
import { listLeaguesForManager } from "@/lib/leagues/store";
import { FORMAT_LABELS } from "@/lib/tournaments/types";
import type {
  LiveEventCard,
  LiveScoringSummary,
  ScoringIssue,
} from "@/lib/live-scoring/types";

function requireSupabase() {
  if (!isSupabaseConfigured()) return null;
  return getSupabaseAdmin();
}

function currentTournamentRound(tournament: {
  rounds?: Array<{
    id: string;
    status: string;
    round_number: number;
    round_date: string;
    start_time: string;
  }>;
  finalized_at: string | null;
}) {
  if (tournament.finalized_at) {
    const rounds = [...(tournament.rounds ?? [])].sort(
      (a, b) => b.round_number - a.round_number
    );
    return rounds[0] ?? null;
  }
  return (
    tournament.rounds?.find((r) => r.status === "in_progress") ??
    tournament.rounds?.find((r) => r.status === "scheduled") ??
    tournament.rounds?.[0] ??
    null
  );
}

export async function getLiveScoringSummary(
  session: ManagerSession
): Promise<LiveScoringSummary> {
  const empty: LiveScoringSummary = {
    activeEvents: 0,
    golfersPlaying: 0,
    activeGroups: 0,
    submittedScorecards: 0,
    awaitingReview: 0,
    scoringIssues: 0,
  };
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return empty;
  const supabase = requireSupabase();
  if (!supabase) return empty;

  const [tournaments, leagues] = await Promise.all([
    listTournamentsForManager(session, { status: "active" }).catch(() => []),
    listLeaguesForManager(session, { status: "active" }).catch(() => []),
  ]);

  const activeTournamentIds = tournaments.map((t) => t.id);
  const activeLeagueIds = leagues.map((l) => l.id);

  let submittedScorecards = 0;
  let awaitingReview = 0;
  let scoringIssues = 0;
  let golfersPlaying = 0;
  let activeGroups = 0;

  if (activeTournamentIds.length) {
    const { data: cards } = await supabase
      .from("tournament_scorecards")
      .select("id, status, golfer_id, team_id, holes_completed, pairing_id")
      .in("tournament_id", activeTournamentIds);

    const playingGolferIds = new Set<string>();
    const activePairings = new Set<string>();
    for (const c of cards ?? []) {
      const status = String(c.status);
      if (status === "submitted" || status === "reviewed" || status === "approved") {
        submittedScorecards += 1;
      }
      if (
        status === "needs_review" ||
        status === "returned" ||
        status === "submitted"
      ) {
        awaitingReview += 1;
      }
      if (status === "needs_review" || status === "returned") {
        scoringIssues += 1;
      }
      if (status === "in_progress" || status === "returned") {
        if (c.golfer_id) playingGolferIds.add(String(c.golfer_id));
        if (c.pairing_id) activePairings.add(String(c.pairing_id));
      }
    }
    golfersPlaying += playingGolferIds.size;
    activeGroups += activePairings.size;
  }

  if (activeLeagueIds.length) {
    const { data: cards } = await supabase
      .from("league_scorecards")
      .select("id, status, golfer_id, pairing_id")
      .in("league_id", activeLeagueIds);
    if (cards) {
      const playing = new Set<string>();
      const groups = new Set<string>();
      for (const c of cards) {
        const status = String(c.status);
        if (status === "submitted" || status === "reviewed" || status === "approved") {
          submittedScorecards += 1;
        }
        if (
          status === "needs_review" ||
          status === "returned" ||
          status === "submitted"
        ) {
          awaitingReview += 1;
        }
        if (status === "needs_review" || status === "returned") {
          scoringIssues += 1;
        }
        if (status === "in_progress" || status === "returned") {
          if (c.golfer_id) playing.add(String(c.golfer_id));
          if (c.pairing_id) groups.add(String(c.pairing_id));
        }
      }
      golfersPlaying += playing.size;
      activeGroups += groups.size;
    }
  }

  return {
    activeEvents: tournaments.length + leagues.length,
    golfersPlaying,
    activeGroups,
    submittedScorecards,
    awaitingReview,
    scoringIssues,
  };
}

export async function listLiveEvents(
  session: ManagerSession,
  filters?: {
    kind?: "all" | "league" | "tournament";
    query?: string;
    date?: string;
  }
): Promise<LiveEventCard[]> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return [];
  const supabase = requireSupabase();

  const [tournaments, leagues] = await Promise.all([
    listTournamentsForManager(session).catch(() => []),
    listLeaguesForManager(session).catch(() => []),
  ]);

  const cards: LiveEventCard[] = [];

  // listTournamentsForManager omits rounds — load them in one query for live cards.
  const tournamentIds = tournaments
    .filter((t) => t.status !== "archived" && t.status !== "draft")
    .map((t) => t.id);
  const roundsByTournament = new Map<
    string,
    Array<{
      id: string;
      status: string;
      round_number: number;
      round_date: string;
      start_time: string;
    }>
  >();
  if (supabase && tournamentIds.length) {
    const { data: roundRows } = await supabase
      .from("tournament_rounds")
      .select("id, tournament_id, status, round_number, round_date, start_time")
      .in("tournament_id", tournamentIds)
      .order("round_number", { ascending: true });
    for (const row of roundRows ?? []) {
      const tid = String(row.tournament_id);
      const list = roundsByTournament.get(tid) ?? [];
      list.push({
        id: String(row.id),
        status: String(row.status),
        round_number: Number(row.round_number),
        round_date: String(row.round_date ?? ""),
        start_time: String(row.start_time ?? ""),
      });
      roundsByTournament.set(tid, list);
    }
  }

  for (const t of tournaments) {
    if (t.status === "archived" || t.status === "draft") continue;
    if (filters?.kind === "league") continue;
    const withRounds = {
      ...t,
      rounds: roundsByTournament.get(t.id) ?? t.rounds ?? [],
      finalized_at: t.finalized_at,
    };
    const round = currentTournamentRound(withRounds);
    let submitted = 0;
    let groups = 0;
    let completedGroups = 0;
    if (supabase && round) {
      const [{ count: submittedCount }, { data: pairings }, { data: cardsForRound }] =
        await Promise.all([
          supabase
            .from("tournament_scorecards")
            .select("id", { count: "exact", head: true })
            .eq("tournament_round_id", round.id)
            .in("status", ["submitted", "reviewed", "approved", "locked"]),
          supabase
            .from("tournament_pairings")
            .select("id, status")
            .eq("tournament_round_id", round.id)
            .eq("status", "published"),
          supabase
            .from("tournament_scorecards")
            .select("pairing_id, status, holes_completed")
            .eq("tournament_round_id", round.id),
        ]);
      submitted = submittedCount ?? 0;
      groups = pairings?.length ?? 0;
      const byPairing = new Map<string, { done: boolean; any: boolean }>();
      for (const c of cardsForRound ?? []) {
        if (!c.pairing_id) continue;
        const key = String(c.pairing_id);
        const entry = byPairing.get(key) ?? { done: true, any: false };
        entry.any = true;
        if (
          !["submitted", "reviewed", "approved", "locked"].includes(
            String(c.status)
          )
        ) {
          entry.done = false;
        }
        byPairing.set(key, entry);
      }
      completedGroups = [...byPairing.values()].filter((v) => v.done && v.any)
        .length;
    }

    const progressPct =
      groups > 0 ? Math.round((completedGroups / groups) * 100) : 0;

    cards.push({
      id: t.id,
      kind: "tournament",
      name: t.name,
      formatLabel: FORMAT_LABELS[t.tournament_format],
      periodLabel: round ? `Round ${round.round_number}` : "No rounds",
      eventDate: round?.round_date ?? t.start_date,
      startTime: round?.start_time ?? t.first_tee_time,
      holes: t.holes,
      participatingGolfers: t.registered_golfers,
      playingGroups: groups,
      completedGroups,
      submittedScorecards: submitted,
      status: t.finalized_at ? "finalized" : t.status,
      progressPct,
      manageHref: `/dashboard/tournaments/${t.id}`,
      roundOrEventId: round?.id ?? null,
      finalized: Boolean(t.finalized_at),
    });
  }

  for (const league of leagues) {
    if (league.status === "archived" || league.status === "draft") continue;
    if (filters?.kind === "tournament") continue;
    const events = [...(league.events ?? [])].sort(
      (a, b) => a.week_number - b.week_number
    );
    const current =
      events.find((e) => e.status === "scheduled" || e.status === "postponed") ??
      events.find((e) => e.event_date >= new Date().toISOString().slice(0, 10)) ??
      events[events.length - 1] ??
      null;

    let groups = 0;
    let submitted = 0;
    let completedGroups = 0;
    if (supabase && current) {
      const [{ data: pairings }, { count: submittedCount }, { data: cardsForEvent }] =
        await Promise.all([
          supabase
            .from("league_pairings")
            .select("id, status")
            .eq("league_event_id", current.id)
            .eq("status", "published"),
          supabase
            .from("league_scorecards")
            .select("id", { count: "exact", head: true })
            .eq("league_event_id", current.id)
            .in("status", ["submitted", "reviewed", "approved", "locked"]),
          supabase
            .from("league_scorecards")
            .select("pairing_id, status")
            .eq("league_event_id", current.id),
        ]);
      groups = pairings?.length ?? 0;
      submitted = submittedCount ?? 0;
      const byPairing = new Map<string, boolean>();
      for (const c of cardsForEvent ?? []) {
        if (!c.pairing_id) continue;
        const key = String(c.pairing_id);
        const done = ["submitted", "reviewed", "approved", "locked"].includes(
          String(c.status)
        );
        byPairing.set(key, (byPairing.get(key) ?? true) && done);
      }
      completedGroups = [...byPairing.values()].filter(Boolean).length;
    }

    const progressPct =
      groups > 0 ? Math.round((completedGroups / groups) * 100) : 0;

    cards.push({
      id: league.id,
      kind: "league",
      name: league.name,
      formatLabel: league.scoring_format.replaceAll("_", " "),
      periodLabel: current ? `Week ${current.week_number}` : "No nights",
      eventDate: current?.event_date ?? league.start_date,
      startTime:
        current?.first_tee_time ??
        current?.start_time ??
        league.default_start_time,
      holes: current?.holes ?? league.holes,
      participatingGolfers: league.registered_players,
      playingGroups: groups,
      completedGroups,
      submittedScorecards: submitted,
      status: league.status,
      progressPct,
      manageHref: `/dashboard/leagues/${league.id}`,
      roundOrEventId: current?.id ?? null,
      finalized: false,
    });
  }

  let filtered = cards;
  if (filters?.date) {
    filtered = filtered.filter((c) => c.eventDate === filters.date);
  }
  if (filters?.query?.trim()) {
    const q = filters.query.trim().toLowerCase();
    filtered = filtered.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.formatLabel.toLowerCase().includes(q)
    );
  }

  return filtered.sort((a, b) => {
    const ad = a.eventDate ?? "";
    const bd = b.eventDate ?? "";
    return bd.localeCompare(ad) || a.name.localeCompare(b.name);
  });
}

export async function listScoringIssues(
  session: ManagerSession
): Promise<ScoringIssue[]> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return [];
  const supabase = requireSupabase();
  if (!supabase) return [];

  const issues: ScoringIssue[] = [];
  const tournaments = await listTournamentsForManager(session).catch(() => []);
  const active = tournaments.filter(
    (t) => t.status === "active" || t.status === "upcoming"
  );

  for (const t of active) {
    const { data: cards } = await supabase
      .from("tournament_scorecards")
      .select(
        "id, status, golfer_id, team_id, holes_completed, tournament_round_id"
      )
      .eq("tournament_id", t.id)
      .in("status", ["needs_review", "returned", "submitted"]);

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
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
        );
      }
    }

    for (const c of cards ?? []) {
      const status = String(c.status);
      let detail = "Scorecard awaiting review";
      if (status === "returned") detail = "Returned for correction";
      if (status === "needs_review") detail = "Flagged for manager review";
      if (status === "submitted" && Number(c.holes_completed ?? 0) < t.holes) {
        detail = "Submitted with missing holes";
      }
      issues.push({
        id: String(c.id),
        kind: "tournament",
        competitionId: t.id,
        competitionName: t.name,
        scorecardId: String(c.id),
        displayName: c.golfer_id
          ? nameById.get(String(c.golfer_id)) ?? "Golfer"
          : "Team scorecard",
        status,
        detail,
        eventDate: t.start_date,
        href: `/dashboard/scoring?kind=tournament&id=${t.id}&round=${c.tournament_round_id}&scorecard=${c.id}`,
      });
    }
  }

  const leagues = await listLeaguesForManager(session).catch(() => []);
  for (const league of leagues.filter(
    (l) => l.status === "active" || l.status === "upcoming"
  )) {
    const { data: cards } = await supabase
      .from("league_scorecards")
      .select("id, status, golfer_id, holes_completed, league_event_id")
      .eq("league_id", league.id)
      .in("status", ["needs_review", "returned", "submitted"]);
    if (!cards?.length) continue;

    const golferIds = cards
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
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
        );
      }
    }

    for (const c of cards) {
      const status = String(c.status);
      let detail = "Scorecard awaiting review";
      if (status === "returned") detail = "Returned for correction";
      if (status === "needs_review") detail = "Flagged for manager review";
      if (
        status === "submitted" &&
        Number(c.holes_completed ?? 0) < league.holes
      ) {
        detail = "Submitted with missing holes";
      }
      issues.push({
        id: String(c.id),
        kind: "league",
        competitionId: league.id,
        competitionName: league.name,
        scorecardId: String(c.id),
        displayName: c.golfer_id
          ? nameById.get(String(c.golfer_id)) ?? "Golfer"
          : "Golfer",
        status,
        detail,
        eventDate: league.start_date,
        href: `/dashboard/scoring?kind=league&id=${league.id}&round=${c.league_event_id}&scorecard=${c.id}&golfer=${c.golfer_id}`,
      });
    }
  }

  return issues;
}
