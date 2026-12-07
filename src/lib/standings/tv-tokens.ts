import { createHash, randomBytes } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getTournamentForManager } from "@/lib/tournaments/store";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export type StandingsDisplayKind = "league_week" | "tournament";

export type StandingsDisplayTokenRow = {
  id: string;
  clubhouseId: string;
  competitionType: StandingsDisplayKind;
  leagueId: string | null;
  leagueEventId: string | null;
  tournamentId: string | null;
  basis: string;
  divisionId: string | null;
  rotateSeconds: number;
  label: string;
  revokedAt: string | null;
};

export async function createStandingsDisplayToken(
  session: ManagerSession,
  input: {
    competitionType: StandingsDisplayKind;
    leagueId?: string;
    leagueEventId?: string;
    tournamentId?: string;
    basis?: string;
    divisionId?: string | null;
    rotateSeconds?: number;
    label?: string;
  }
): Promise<{ token: string; id: string; path: string }> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  if (input.competitionType === "league_week") {
    if (!input.leagueId || !input.leagueEventId) {
      throw new Error("League and week are required for TV display.");
    }
    const league = await getLeagueForManager(session, input.leagueId);
    if (!league) throw new Error("League not found.");
    // Permanent clubhouse UUID only — never authorize by name.
    if (
      !league.clubhouse_id ||
      String(league.clubhouse_id) !== String(clubhouse.id)
    ) {
      throw new Error("You are not authorized for this league.");
    }
    if (!(league.events ?? []).some((e) => e.id === input.leagueEventId)) {
      throw new Error("League week not found.");
    }
  } else {
    if (!input.tournamentId) {
      throw new Error("Tournament is required for TV display.");
    }
    const tournament = await getTournamentForManager(
      session,
      input.tournamentId
    );
    if (!tournament) throw new Error("Tournament not found.");
    if (
      !tournament.clubhouse_id ||
      String(tournament.clubhouse_id) !== String(clubhouse.id)
    ) {
      throw new Error("You are not authorized for this tournament.");
    }
  }

  const token = randomBytes(32).toString("base64url");
  const supabase = requireSupabase();
  const rotateSeconds = Math.min(
    Math.max(input.rotateSeconds ?? 12, 8),
    120
  );

  const { data, error } = await supabase
    .from("standings_display_tokens")
    .insert({
      clubhouse_id: clubhouse.id,
      competition_type: input.competitionType,
      league_id: input.leagueId ?? null,
      league_event_id: input.leagueEventId ?? null,
      tournament_id: input.tournamentId ?? null,
      basis: input.basis ?? "gross",
      division_id: input.divisionId ?? null,
      rotate_seconds: rotateSeconds,
      label: (input.label ?? "Clubhouse TV").slice(0, 80),
      token_hash: hashToken(token),
      created_by_manager_id: session.id,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "42P01") {
      throw new Error(
        "TV display tokens are not configured yet. In Supabase SQL Editor, run 20260414_standings_display_tokens.sql after 20260413_staff_role_enforcement.sql."
      );
    }
    throw new Error("Could not create TV display link.");
  }

  return {
    token,
    id: String(data.id),
    path: `/display/standings/${token}`,
  };
}

export async function revokeStandingsDisplayToken(
  session: ManagerSession,
  tokenId: string
): Promise<void> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("standings_display_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", tokenId)
    .eq("clubhouse_id", clubhouse.id)
    .is("revoked_at", null);
  if (error) {
    if (error.code === "42P01") {
      throw new Error(
        "TV display tokens require migration 20260414_standings_display_tokens.sql."
      );
    }
    throw new Error("Could not revoke TV display link.");
  }
}

export async function resolveStandingsDisplayToken(
  rawToken: string
): Promise<StandingsDisplayTokenRow | null> {
  if (!rawToken || rawToken.length < 20) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("standings_display_tokens")
    .select(
      "id, clubhouse_id, competition_type, league_id, league_event_id, tournament_id, basis, division_id, rotate_seconds, label, revoked_at"
    )
    .eq("token_hash", hashToken(rawToken))
    .maybeSingle();

  if (error || !data || data.revoked_at) return null;

  // Touch last_viewed_at without exposing private fields
  await supabase
    .from("standings_display_tokens")
    .update({ last_viewed_at: new Date().toISOString() })
    .eq("id", data.id);

  return {
    id: String(data.id),
    clubhouseId: String(data.clubhouse_id),
    competitionType: data.competition_type as StandingsDisplayKind,
    leagueId: data.league_id ? String(data.league_id) : null,
    leagueEventId: data.league_event_id
      ? String(data.league_event_id)
      : null,
    tournamentId: data.tournament_id ? String(data.tournament_id) : null,
    basis: String(data.basis ?? "gross"),
    divisionId: data.division_id ? String(data.division_id) : null,
    rotateSeconds: Number(data.rotate_seconds ?? 20),
    label: String(data.label ?? "Clubhouse TV"),
    revokedAt: data.revoked_at ? String(data.revoked_at) : null,
  };
}

/** Load public TV payload scoped only to the approved competition. */
export async function loadPublicStandingsDisplay(rawToken: string) {
  const token = await resolveStandingsDisplayToken(rawToken);
  if (!token) return null;

  const supabase = requireSupabase();
  const { data: clubhouse } = await supabase
    .from("clubhouses")
    .select("id, name")
    .eq("id", token.clubhouseId)
    .maybeSingle();
  if (!clubhouse) return null;

  if (token.competitionType === "league_week" && token.leagueId) {
    const { data: league } = await supabase
      .from("leagues")
      .select("id, name, scoring_format, scoring_basis, status, clubhouse_id")
      .eq("id", token.leagueId)
      .eq("clubhouse_id", token.clubhouseId)
      .maybeSingle();
    if (!league) return null;

    const { data: event } = await supabase
      .from("league_events")
      .select("id, week_number, event_date, status")
      .eq("id", token.leagueEventId!)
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
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
        );
      }
    }

    const rows = (cards ?? []).map((c) => ({
      id: String(c.golfer_id),
      name: names.get(String(c.golfer_id)) ?? "Golfer",
      grossTotal: c.gross_total == null ? null : Number(c.gross_total),
      netTotal: c.net_total == null ? null : Number(c.net_total),
      pointsTotal: c.points_total == null ? null : Number(c.points_total),
      holesCompleted: Number(c.holes_completed ?? 0),
      status: String(c.status),
    }));

    return {
      token,
      clubhouseName: String(clubhouse.name),
      title: String(league.name),
      subtitle: `Week ${event.week_number} · ${event.event_date}`,
      status: String(event.status),
      basis: token.basis,
      rows,
      kind: "league_week" as const,
    };
  }

  if (token.competitionType === "tournament" && token.tournamentId) {
    const { data: tournament } = await supabase
      .from("tournaments")
      .select(
        "id, name, tournament_format, scoring_basis, status, clubhouse_id, finalized_at"
      )
      .eq("id", token.tournamentId)
      .eq("clubhouse_id", token.clubhouseId)
      .maybeSingle();
    if (!tournament) return null;

    const { data: cards } = await supabase
      .from("tournament_scorecards")
      .select(
        "golfer_id, team_id, status, gross_total, net_total, points_total, holes_completed"
      )
      .eq("tournament_id", tournament.id);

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
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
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

    const totals = new Map<
      string,
      {
        name: string;
        gross: number;
        net: number;
        points: number;
        holes: number;
      }
    >();
    for (const card of cards ?? []) {
      const id = String(card.golfer_id ?? card.team_id);
      const entry = totals.get(id) ?? {
        name: names.get(id) ?? "Competitor",
        gross: 0,
        net: 0,
        points: 0,
        holes: 0,
      };
      if (card.gross_total != null) entry.gross += Number(card.gross_total);
      if (card.net_total != null) entry.net += Number(card.net_total);
      if (card.points_total != null) entry.points += Number(card.points_total);
      entry.holes += Number(card.holes_completed ?? 0);
      totals.set(id, entry);
    }

    const rows = [...totals.entries()].map(([id, t]) => ({
      id,
      name: t.name,
      grossTotal: t.gross,
      netTotal: t.net,
      pointsTotal: t.points,
      holesCompleted: t.holes,
      status: tournament.finalized_at ? "finalized" : String(tournament.status),
    }));

    return {
      token,
      clubhouseName: String(clubhouse.name),
      title: String(tournament.name),
      subtitle: `${tournament.tournament_format} · ${tournament.scoring_basis}`,
      status: tournament.finalized_at
        ? "finalized"
        : String(tournament.status),
      basis: token.basis,
      rows,
      kind: "tournament" as const,
    };
  }

  return null;
}
