import { getSupabaseAdmin } from "@/lib/supabase";
import { rankLeaderboardRows, classifyScorecardFreshness } from "@/lib/standings/rank";
import {
  approximateToPar,
  resolveTvDisplayBadge,
  type TvDisplayBadge,
} from "@/lib/standings/tv-format";
import {
  resolveStandingsDisplayToken,
  type StandingsDisplayTokenRow,
} from "@/lib/standings/tv-tokens";
import { FORMAT_LABELS, type TournamentFormat } from "@/lib/tournaments/types";
import { SCORING_FORMAT_LABELS } from "@/lib/leagues/types";
import { sanitizePublicImageUrl } from "@/lib/security/public-url";

export type TvColumnKey =
  | "pos"
  | "name"
  | "members"
  | "thru"
  | "toPar"
  | "gross"
  | "net"
  | "points"
  | "match";

export type TvLeaderboardRow = {
  id: string;
  positionLabel: string;
  name: string;
  members: string | null;
  thru: string;
  toPar: number | null;
  gross: number | null;
  net: number | null;
  points: number | null;
  matchLabel: string | null;
  complete: boolean;
  status: string;
};

export type TvMatchRow = {
  id: string;
  playerA: string;
  playerB: string;
  statusLabel: string;
  holesRemaining: number | null;
};

export type TvBoard = {
  id: string;
  label: string;
  kind: "stroke" | "points" | "match";
  columns: TvColumnKey[];
  rows: TvLeaderboardRow[];
  matches: TvMatchRow[];
  emptyMessage: string | null;
};

export type TvDisplayPayload = {
  authorized: true;
  clubhouse: { id: string; name: string; logoUrl: string | null };
  competition: {
    type: "league" | "tournament";
    name: string;
    formatLabel: string;
    scoringBasisLabel: string;
    weekOrRoundLabel: string | null;
    eventDate: string | null;
    flightLabel: string | null;
  };
  displayBadge: TvDisplayBadge;
  boards: TvBoard[];
  updatedAt: string;
  pageRotateSeconds: number;
  generation: number;
};

export type TvDisplayDenied = {
  authorized: false;
  reason: "invalid" | "revoked" | "missing";
};

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  return supabase;
}

function basisLabel(basis: string) {
  if (basis === "net") return "Net";
  if (basis === "points") return "Points";
  if (basis === "combined") return "Gross & Net";
  return "Gross";
}

function positionLabel(rank: number, tied: boolean) {
  if (!rank || rank < 1) return "—";
  return tied ? `T${rank}` : String(rank);
}

function formatThruLocal(holes: number, complete: boolean, expected = 18) {
  if (complete || (holes > 0 && holes >= expected)) return "F";
  if (holes <= 0) return "—";
  return String(holes);
}

const IN_PROGRESS_CARD = new Set([
  "in_progress",
  "draft",
  "returned",
  "needs_review",
]);

async function loadTeamMembers(
  teamIds: string[]
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!teamIds.length) return map;
  const supabase = requireSupabase();
  if (!supabase) return map;

  const { data: regs } = await supabase
    .from("tournament_registrations")
    .select("team_id, golfer_id")
    .in("team_id", teamIds)
    .neq("status", "withdrawn");

  const golferIds = (regs ?? [])
    .map((r) => r.golfer_id)
    .filter(Boolean)
    .map(String);
  const names = new Map<string, string>();
  if (golferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", golferIds);
    for (const g of golfers ?? []) {
      names.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Golfer"
      );
    }
  }

  const byTeam = new Map<string, string[]>();
  for (const r of regs ?? []) {
    if (!r.team_id || !r.golfer_id) continue;
    const tid = String(r.team_id);
    const list = byTeam.get(tid) ?? [];
    const n = names.get(String(r.golfer_id));
    if (n) list.push(n);
    byTeam.set(tid, list);
  }
  for (const [tid, list] of byTeam) {
    map.set(tid, list.join(" · "));
  }
  return map;
}

function isTeamFormat(format: string) {
  return (
    format === "best_ball_2" ||
    format === "scramble_2" ||
    format === "scramble_3" ||
    format === "scramble_4" ||
    format === "alternate_shot"
  );
}

async function buildLeagueBoards(
  token: StandingsDisplayTokenRow
): Promise<Omit<TvDisplayPayload, "authorized" | "generation" | "pageRotateSeconds" | "updatedAt"> | null> {
  const supabase = requireSupabase();
  if (!supabase || !token.leagueId || !token.leagueEventId) return null;

  const { data: clubhouse } = await supabase
    .from("clubhouses")
    .select("id, name, logo_url")
    .eq("id", token.clubhouseId)
    .maybeSingle();
  if (!clubhouse) return null;

  const { data: league } = await supabase
    .from("leagues")
    .select(
      "id, name, scoring_format, scoring_basis, status, clubhouse_id, season_year, holes"
    )
    .eq("id", token.leagueId)
    .eq("clubhouse_id", token.clubhouseId)
    .maybeSingle();
  if (!league) return null;

  const { data: event } = await supabase
    .from("league_events")
    .select("id, week_number, event_date, status, holes")
    .eq("id", token.leagueEventId)
    .eq("league_id", token.leagueId)
    .maybeSingle();
  if (!event) return null;

  const { data: cards } = await supabase
    .from("league_scorecards")
    .select(
      "golfer_id, status, gross_total, net_total, points_total, holes_completed"
    )
    .eq("league_event_id", event.id)
    .eq("league_id", league.id);

  const golferIds = (cards ?? [])
    .map((c) => c.golfer_id)
    .filter(Boolean)
    .map(String);
  const names = new Map<string, string>();
  if (golferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", golferIds);
    for (const g of golfers ?? []) {
      names.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Golfer"
      );
    }
  }

  const expectedHoles = Number(event.holes ?? league.holes ?? 18);
  const rankBasis: "gross" | "net" | "points" =
    league.scoring_format === "points"
      ? "points"
      : token.basis === "net" || league.scoring_basis === "net"
        ? "net"
        : "gross";

  const baseRows = (cards ?? []).map((card) => {
    const id = String(card.golfer_id);
    const gross =
      card.gross_total == null ? null : Number(card.gross_total);
    const holes = Number(card.holes_completed ?? 0);
    const complete = ["submitted", "reviewed", "approved", "locked"].includes(
      String(card.status)
    );
    return {
      id,
      name: names.get(id) ?? "Golfer",
      grossTotal: gross,
      netTotal: card.net_total == null ? null : Number(card.net_total),
      pointsTotal:
        card.points_total == null ? null : Number(card.points_total),
      holesCompleted: holes,
      complete,
      status: String(card.status),
      toPar: null as number | null,
    };
  });

  const ranked = rankLeaderboardRows(
    baseRows.map((r) => ({
      id: r.id,
      name: r.name,
      grossTotal: r.grossTotal,
      netTotal: r.netTotal,
      pointsTotal: r.pointsTotal,
      holesCompleted: r.holesCompleted,
      complete: r.complete,
    })),
    { basis: rankBasis }
  );

  const byId = new Map(baseRows.map((r) => [r.id, r]));
  const weeklyRows: TvLeaderboardRow[] = ranked.map((r) => {
    const extra = byId.get(r.id)!;
    return {
      id: r.id,
      positionLabel: positionLabel(r.rank, r.tied),
      name: r.name.toUpperCase(),
      members: null,
      thru: formatThruLocal(extra.holesCompleted, extra.complete, expectedHoles),
      toPar: extra.toPar,
      gross: extra.grossTotal,
      net: extra.netTotal,
      points: extra.pointsTotal,
      matchLabel: null,
      complete: extra.complete,
      status: extra.status,
    };
  });

  const pointsMode = rankBasis === "points";
  const weeklyColumns: TvColumnKey[] = pointsMode
    ? ["pos", "name", "thru", "points"]
    : rankBasis === "net"
      ? ["pos", "name", "thru", "net", "gross"]
      : ["pos", "name", "thru", "toPar", "gross"];

  const boards: TvBoard[] = [
    {
      id: "weekly",
      label: `Week ${event.week_number} Standings`,
      kind: pointsMode ? "points" : "stroke",
      columns: weeklyColumns,
      rows: weeklyRows,
      matches: [],
      emptyMessage:
        weeklyRows.length === 0
          ? league.scoring_format === "match_play"
            ? "League match-play standings are not ranked as stroke totals. Use Live Scoring for match tracking."
            : event.status === "scheduled"
              ? "No scores entered for this week yet."
              : "No standings available for this week."
          : null,
    },
  ];

  // Season scorecard totals when multiple weeks have data (not place-points).
  const { data: seasonCards } = await supabase
    .from("league_scorecards")
    .select(
      "golfer_id, status, gross_total, net_total, points_total, holes_completed, league_event_id"
    )
    .eq("league_id", league.id);

  const eventIds = new Set(
    (seasonCards ?? []).map((c) => String(c.league_event_id)).filter(Boolean)
  );
  if (eventIds.size > 1 || league.status === "completed") {
    const seasonNames = new Map(names);
    const missing = (seasonCards ?? [])
      .map((c) => String(c.golfer_id))
      .filter((id) => !seasonNames.has(id));
    if (missing.length) {
      const { data: golfers } = await supabase
        .from("golfers")
        .select("id, first_name, last_name")
        .in("id", [...new Set(missing)]);
      for (const g of golfers ?? []) {
        seasonNames.set(
          String(g.id),
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Golfer"
        );
      }
    }

    const totals = new Map<
      string,
      {
        name: string;
        gross: number;
        net: number;
        points: number;
        holes: number;
        cards: number;
        scored: boolean;
      }
    >();
    for (const card of seasonCards ?? []) {
      const id = String(card.golfer_id);
      const entry = totals.get(id) ?? {
        name: seasonNames.get(id) ?? "Golfer",
        gross: 0,
        net: 0,
        points: 0,
        holes: 0,
        cards: 0,
        scored: false,
      };
      entry.cards += 1;
      if (card.gross_total != null) {
        entry.gross += Number(card.gross_total);
        entry.scored = true;
      }
      if (card.net_total != null) entry.net += Number(card.net_total);
      if (card.points_total != null) {
        entry.points += Number(card.points_total);
        entry.scored = true;
      }
      entry.holes += Number(card.holes_completed ?? 0);
      totals.set(id, entry);
    }

    const seasonBase = [...totals.entries()].map(([id, t]) => ({
      id,
      name: t.name,
      grossTotal: t.scored ? t.gross : null,
      netTotal: t.scored ? t.net : null,
      pointsTotal: t.scored ? t.points : null,
      holesCompleted: t.holes,
      complete: false,
    }));

    const seasonRanked = rankLeaderboardRows(seasonBase, { basis: rankBasis });
    const seasonRows: TvLeaderboardRow[] = seasonRanked.map((r) => {
      const t = totals.get(r.id)!;
      return {
        id: r.id,
        positionLabel: positionLabel(r.rank, r.tied),
        name: r.name.toUpperCase(),
        members: null,
        thru: "—",
        toPar: null,
        gross: t.scored ? t.gross : null,
        net: t.scored ? t.net : null,
        points: t.scored ? t.points : null,
        matchLabel: null,
        complete: false,
        status: "season",
      };
    });

    boards.push({
      id: "season",
      label: "Season Totals",
      kind: pointsMode ? "points" : "stroke",
      columns: pointsMode
        ? ["pos", "name", "points"]
        : rankBasis === "net"
          ? ["pos", "name", "net", "gross"]
          : ["pos", "name", "gross"],
      rows: seasonRows,
      matches: [],
      emptyMessage:
        seasonRows.length === 0
          ? "No season scorecard totals yet. Place-point league tables are not configured."
          : null,
    });
  }

  const statuses = (cards ?? []).map((c) => String(c.status));
  const hasInProgress = statuses.some((s) => IN_PROGRESS_CARD.has(s));
  const hasAnyScores = (cards ?? []).some(
    (c) =>
      c.gross_total != null ||
      c.net_total != null ||
      c.points_total != null ||
      Number(c.holes_completed ?? 0) > 0
  );

  const displayBadge = resolveTvDisplayBadge({
    competitionFinalized: league.status === "completed",
    competitionStatus: String(league.status),
    roundInProgress: false,
    hasInProgressScorecards: hasInProgress,
    hasAnyScores,
    eventStatus: String(event.status),
  });

  const formatKey = String(league.scoring_format) as keyof typeof SCORING_FORMAT_LABELS;

  return {
    clubhouse: {
      id: String(clubhouse.id),
      name: String(clubhouse.name),
      logoUrl: sanitizePublicImageUrl(
        clubhouse.logo_url ? String(clubhouse.logo_url) : null
      ),
    },
    competition: {
      type: "league",
      name: String(league.name),
      formatLabel:
        SCORING_FORMAT_LABELS[formatKey] ?? String(league.scoring_format),
      scoringBasisLabel: basisLabel(
        token.basis === "gross" || token.basis === "net" || token.basis === "points"
          ? token.basis
          : String(league.scoring_basis)
      ),
      weekOrRoundLabel: `Week ${event.week_number}`,
      eventDate: String(event.event_date),
      flightLabel: null,
    },
    displayBadge,
    boards,
  };
}

async function buildTournamentBoards(
  token: StandingsDisplayTokenRow
): Promise<Omit<TvDisplayPayload, "authorized" | "generation" | "pageRotateSeconds" | "updatedAt"> | null> {
  const supabase = requireSupabase();
  if (!supabase || !token.tournamentId) return null;

  const { data: clubhouse } = await supabase
    .from("clubhouses")
    .select("id, name, logo_url")
    .eq("id", token.clubhouseId)
    .maybeSingle();
  if (!clubhouse) return null;

  const { data: tournament } = await supabase
    .from("tournaments")
    .select(
      "id, name, tournament_format, scoring_basis, status, clubhouse_id, finalized_at, start_date, end_date, tee_par, rounds_count"
    )
    .eq("id", token.tournamentId)
    .eq("clubhouse_id", token.clubhouseId)
    .maybeSingle();
  if (!tournament) return null;

  const tournamentRow = tournament;
  const format = String(tournamentRow.tournament_format) as TournamentFormat;
  const teamMode = isTeamFormat(format);

  const { data: rounds } = await supabase
    .from("tournament_rounds")
    .select("id, round_number, status, round_date")
    .eq("tournament_id", tournamentRow.id)
    .order("round_number", { ascending: true });

  const currentRound =
    (rounds ?? []).find((r) => r.status === "in_progress") ??
    (rounds ?? []).find((r) => r.status === "completed") ??
    (rounds ?? [])[0] ??
    null;

  const { data: cards } = await supabase
    .from("tournament_scorecards")
    .select(
      "golfer_id, team_id, status, gross_total, net_total, points_total, holes_completed, tournament_round_id"
    )
    .eq("tournament_id", tournamentRow.id);

  const golferIds = (cards ?? [])
    .map((c) => c.golfer_id)
    .filter(Boolean)
    .map(String);
  const teamIds = (cards ?? [])
    .map((c) => c.team_id)
    .filter(Boolean)
    .map(String);

  const names = new Map<string, string>();
  if (golferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", golferIds);
    for (const g of golfers ?? []) {
      names.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Golfer"
      );
    }
  }
  if (teamIds.length) {
    const { data: teams } = await supabase
      .from("tournament_teams")
      .select("id, name")
      .in("id", teamIds);
    for (const t of teams ?? []) {
      names.set(String(t.id), String(t.name));
    }
  }

  const membersByTeam = teamMode ? await loadTeamMembers(teamIds) : new Map();

  const { data: holes } = await supabase
    .from("tournament_holes")
    .select("hole_number, par")
    .eq("tournament_id", tournamentRow.id)
    .order("hole_number", { ascending: true });
  const holePars = (holes ?? []).map((h) => Number(h.par));
  const coursePar =
    holePars.length > 0
      ? holePars.reduce((a, b) => a + b, 0)
      : tournamentRow.tee_par != null
        ? Number(tournamentRow.tee_par)
        : null;
  const courseHoles = holePars.length || 18;

  const totals = new Map<
    string,
    {
      name: string;
      members: string | null;
      gross: number;
      net: number;
      points: number;
      holes: number;
      cards: number;
      completeCards: number;
      scored: boolean;
      status: string;
    }
  >();

  for (const card of cards ?? []) {
    const id = String(card.golfer_id ?? card.team_id);
    const entry = totals.get(id) ?? {
      name: names.get(id) ?? "Competitor",
      members: teamMode ? membersByTeam.get(id) ?? null : null,
      gross: 0,
      net: 0,
      points: 0,
      holes: 0,
      cards: 0,
      completeCards: 0,
      scored: false,
      status: String(card.status),
    };
    entry.cards += 1;
    if (card.gross_total != null) {
      entry.gross += Number(card.gross_total);
      entry.scored = true;
    }
    if (card.net_total != null) entry.net += Number(card.net_total);
    if (card.points_total != null) {
      entry.points += Number(card.points_total);
      entry.scored = true;
    }
    entry.holes += Number(card.holes_completed ?? 0);
    if (
      ["submitted", "reviewed", "approved", "locked"].includes(
        String(card.status)
      )
    ) {
      entry.completeCards += 1;
    }
    if (IN_PROGRESS_CARD.has(String(card.status))) {
      entry.status = String(card.status);
    }
    totals.set(id, entry);
  }

  const roundsCount = Number(tournamentRow.rounds_count ?? 1);
  const tournamentStatus = String(tournamentRow.status);

  function buildStrokeBoard(
    id: string,
    label: string,
    basis: "gross" | "net" | "points",
    filterIds?: Set<string>
  ): TvBoard {
    let entries = [...totals.entries()];
    if (filterIds) {
      entries = entries.filter(([eid]) => filterIds.has(eid));
    }

    const base = entries.map(([eid, t]) => ({
      id: eid,
      name: t.name,
      grossTotal: t.scored ? t.gross : null,
      netTotal: t.scored ? t.net : null,
      pointsTotal: t.scored ? t.points : null,
      holesCompleted: t.holes,
      complete: t.completeCards >= roundsCount && t.cards > 0,
    }));

    const ranked = rankLeaderboardRows(base, { basis });
    const rows: TvLeaderboardRow[] = ranked.map((r) => {
      const t = totals.get(r.id)!;
      const complete = t.completeCards >= roundsCount && t.cards > 0;
      const toPar =
        basis === "points"
          ? null
          : approximateToPar(
              basis === "net" ? t.net : t.gross,
              t.holes,
              coursePar,
              courseHoles
            );
      return {
        id: r.id,
        positionLabel: positionLabel(r.rank, r.tied),
        name: t.name.toUpperCase(),
        members: t.members,
        thru: formatThruLocal(t.holes, complete, courseHoles * roundsCount),
        toPar,
        gross: t.scored ? t.gross : null,
        net: t.scored ? t.net : null,
        points: t.scored ? t.points : null,
        matchLabel: null,
        complete,
        status: t.status,
      };
    });

    const columns: TvColumnKey[] =
      basis === "points"
        ? teamMode
          ? ["pos", "name", "members", "thru", "points"]
          : ["pos", "name", "thru", "points"]
        : basis === "net"
          ? teamMode
            ? ["pos", "name", "members", "thru", "toPar", "net"]
            : ["pos", "name", "thru", "toPar", "net"]
          : teamMode
            ? ["pos", "name", "members", "thru", "toPar", "gross"]
            : ["pos", "name", "thru", "toPar", "gross"];

    return {
      id,
      label,
      kind: basis === "points" ? "points" : "stroke",
      columns,
      rows,
      matches: [],
      emptyMessage:
        rows.length === 0
          ? tournamentStatus === "upcoming"
            ? "Tournament has not started yet."
            : "No scores entered yet."
          : null,
    };
  }

  const boards: TvBoard[] = [];

  if (format === "match_play") {
    let matchQuery = supabase
      .from("tournament_matches")
      .select(
        "id, tournament_round_id, player_a_golfer_id, player_b_golfer_id, status, result_label, holes_up, holes_remaining"
      )
      .eq("tournament_id", tournamentRow.id)
      .order("created_at", { ascending: true });
    if (currentRound) {
      matchQuery = matchQuery.eq("tournament_round_id", currentRound.id);
    }
    const { data: matches } = await matchQuery;
    const matchGolferIds = new Set<string>();
    for (const m of matches ?? []) {
      if (m.player_a_golfer_id) matchGolferIds.add(String(m.player_a_golfer_id));
      if (m.player_b_golfer_id) matchGolferIds.add(String(m.player_b_golfer_id));
    }
    const matchNames = new Map(names);
    const need = [...matchGolferIds].filter((id) => !matchNames.has(id));
    if (need.length) {
      const { data: golfers } = await supabase
        .from("golfers")
        .select("id, first_name, last_name")
        .in("id", need);
      for (const g of golfers ?? []) {
        matchNames.set(
          String(g.id),
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Golfer"
        );
      }
    }

    const matchRows: TvMatchRow[] = (matches ?? []).map((m) => ({
      id: String(m.id),
      playerA: m.player_a_golfer_id
        ? (matchNames.get(String(m.player_a_golfer_id)) ?? "Player A").toUpperCase()
        : "TBD",
      playerB: m.player_b_golfer_id
        ? (matchNames.get(String(m.player_b_golfer_id)) ?? "Player B").toUpperCase()
        : "TBD",
      statusLabel: m.result_label
        ? String(m.result_label)
        : String(m.status).replaceAll("_", " "),
      holesRemaining:
        m.holes_remaining == null ? null : Number(m.holes_remaining),
    }));

    boards.push({
      id: "match",
      label: currentRound
        ? `Match Play · Round ${currentRound.round_number}`
        : "Match Play",
      kind: "match",
      columns: ["match"],
      rows: [],
      matches: matchRows,
      emptyMessage:
        matchRows.length === 0 ? "No matches posted for this round yet." : null,
    });
  } else if (format === "stableford") {
    boards.push(buildStrokeBoard("points", "Stableford Points", "points"));
  } else {
    const defaultBasis =
      token.basis === "net" || tournamentRow.scoring_basis === "net"
        ? "net"
        : "gross";
    boards.push(
      buildStrokeBoard(
        "primary",
        defaultBasis === "net" ? "Net Leaderboard" : "Gross Leaderboard",
        defaultBasis
      )
    );

    const netAvailable =
      tournamentRow.tee_par != null ||
      [...totals.values()].some((t) => t.net !== 0);
    if (defaultBasis === "gross" && netAvailable) {
      const netBoard = buildStrokeBoard("net", "Net Leaderboard", "net");
      if (netBoard.rows.some((r) => r.net != null)) {
        boards.push(netBoard);
      }
    } else if (defaultBasis === "net") {
      boards.push(buildStrokeBoard("gross", "Gross Leaderboard", "gross"));
    }
  }

  // Flight / division boards
  const { data: divisions } = await supabase
    .from("tournament_divisions")
    .select("id, name")
    .eq("tournament_id", tournamentRow.id)
    .order("sort_order", { ascending: true });

  if ((divisions ?? []).length > 0 && format !== "match_play") {
    for (const div of divisions ?? []) {
      if (token.divisionId && String(div.id) !== String(token.divisionId)) {
        continue;
      }
      const { data: regs } = await supabase
        .from("tournament_registrations")
        .select("golfer_id, team_id")
        .eq("tournament_id", tournamentRow.id)
        .eq("division_id", div.id);
      const allowed = new Set<string>();
      for (const r of regs ?? []) {
        if (r.golfer_id) allowed.add(String(r.golfer_id));
        if (r.team_id) allowed.add(String(r.team_id));
      }
      if (allowed.size === 0) continue;
      const basis: "gross" | "net" | "points" =
        format === "stableford"
          ? "points"
          : token.basis === "net" || tournamentRow.scoring_basis === "net"
            ? "net"
            : "gross";
      boards.push(
        buildStrokeBoard(
          `div-${div.id}`,
          `${div.name}`,
          basis,
          allowed
        )
      );
    }
  }

  const statuses = (cards ?? []).map((c) => String(c.status));
  const hasInProgress = statuses.some((s) => IN_PROGRESS_CARD.has(s));
  const roundInProgress = (rounds ?? []).some((r) => r.status === "in_progress");
  const hasAnyScores = (cards ?? []).some(
    (c) =>
      c.gross_total != null ||
      c.points_total != null ||
      Number(c.holes_completed ?? 0) > 0
  );

  const displayBadge = resolveTvDisplayBadge({
    competitionFinalized: Boolean(tournamentRow.finalized_at),
    competitionStatus: String(tournamentRow.status),
    roundInProgress,
    hasInProgressScorecards: hasInProgress,
    hasAnyScores,
  });

  // Freshness kept for consistency with shared classifier (unused badge path).
  void classifyScorecardFreshness(statuses, Boolean(tournamentRow.finalized_at));

  return {
    clubhouse: {
      id: String(clubhouse.id),
      name: String(clubhouse.name),
      logoUrl: sanitizePublicImageUrl(
        clubhouse.logo_url ? String(clubhouse.logo_url) : null
      ),
    },
    competition: {
      type: "tournament",
      name: String(tournamentRow.name),
      formatLabel: FORMAT_LABELS[format] ?? format,
      scoringBasisLabel: basisLabel(
        token.basis || String(tournamentRow.scoring_basis)
      ),
      weekOrRoundLabel: currentRound
        ? `Round ${currentRound.round_number}`
        : tournamentRow.rounds_count > 1
          ? `${tournamentRow.rounds_count} Rounds`
          : null,
      eventDate: String(
        currentRound?.round_date ??
          tournamentRow.start_date ??
          tournamentRow.end_date ??
          ""
      ),
      flightLabel: token.divisionId
        ? (divisions ?? []).find((d) => String(d.id) === String(token.divisionId))
            ?.name ?? null
        : null,
    },
    displayBadge,
    boards,
  };
}

let generationCounter = 0;

/** Authoritative TV payload for a display token. Read-only; no scoring mutation. */
export async function loadTvDisplayPayload(
  rawToken: string
): Promise<TvDisplayPayload | TvDisplayDenied> {
  const token = await resolveStandingsDisplayToken(rawToken);
  if (!token) {
    return { authorized: false, reason: "invalid" };
  }

  const partial =
    token.competitionType === "league_week"
      ? await buildLeagueBoards(token)
      : await buildTournamentBoards(token);

  if (!partial) {
    return { authorized: false, reason: "missing" };
  }

  generationCounter += 1;
  return {
    authorized: true,
    ...partial,
    updatedAt: new Date().toISOString(),
    pageRotateSeconds: 12,
    generation: generationCounter,
  };
}
