import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { formatHandicap, handicapStatusLabel } from "@/lib/handicaps/format";
import { requiredTeamSize, isTeamFormat } from "@/lib/scoring/format-defaults";
import { getTournamentForManager } from "@/lib/tournaments/store";
import type { TournamentFormat } from "@/lib/tournaments/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type TournamentPlayerRow = {
  registrationId: string;
  golferId: string;
  firstName: string;
  lastName: string;
  displayName: string;
  playerCode: string;
  email: string | null;
  currentHandicap: number | null;
  currentHandicapLabel: string;
  tournamentHandicap: number | null;
  courseHandicap: number | null;
  playingHandicap: number | null;
  handicapLocked: boolean;
  teamId: string | null;
  teamName: string | null;
  divisionId: string | null;
  divisionName: string | null;
  status: string;
  eligibility: string;
};

export type TournamentTeamRow = {
  id: string;
  name: string;
  teamNumber: number | null;
  memberIds: string[];
};

export async function listTournamentPlayers(
  session: ManagerSession,
  tournamentId: string
): Promise<TournamentPlayerRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (!isSupabaseConfigured()) return [];

  const supabase = requireSupabase();
  const { data: regs, error } = await supabase
    .from("tournament_registrations")
    .select(
      "id, golfer_id, status, team_id, division_id, tournament_handicap, course_handicap, playing_handicap, handicap_locked"
    )
    .eq("tournament_id", tournamentId)
    .order("registered_at", { ascending: true });

  if (error) {
    if (error.code === "42P01") return [];
    console.error("listTournamentPlayers:", error);
    throw new Error("Could not load tournament players.");
  }

  const golferIds = (regs ?? []).map((r) => String(r.golfer_id));
  if (golferIds.length === 0) return [];

  const [{ data: golfers }, { data: teams }, { data: divisions }, clubhouse] =
    await Promise.all([
      supabase
        .from("golfers")
        .select(
          "id, first_name, last_name, faircard_player_id, email, faircard_handicap, handicap_status"
        )
        .in("id", golferIds),
      supabase
        .from("tournament_teams")
        .select("id, name")
        .eq("tournament_id", tournamentId),
      supabase
        .from("tournament_divisions")
        .select("id, name")
        .eq("tournament_id", tournamentId),
      resolveClubhouseForManager(session),
    ]);

  const membershipByGolfer = new Map<string, string>();
  if (clubhouse?.id) {
    const { data: memberships } = await supabase
      .from("clubhouse_memberships")
      .select("golfer_id, status")
      .eq("clubhouse_id", clubhouse.id)
      .in("golfer_id", golferIds);
    for (const m of memberships ?? []) {
      membershipByGolfer.set(String(m.golfer_id), String(m.status));
    }
  }

  const golferMap = new Map(
    (golfers ?? []).map((g) => [String(g.id), g] as const)
  );
  const teamMap = new Map(
    (teams ?? []).map((t) => [String(t.id), String(t.name)] as const)
  );
  const divisionMap = new Map(
    (divisions ?? []).map((d) => [String(d.id), String(d.name)] as const)
  );

  return (regs ?? []).map((r) => {
    const g = golferMap.get(String(r.golfer_id));
    const firstName = String(g?.first_name ?? "");
    const lastName = String(g?.last_name ?? "");
    const status = String(g?.handicap_status ?? "pending_review");
    const membership = membershipByGolfer.get(String(r.golfer_id));
    return {
      registrationId: String(r.id),
      golferId: String(r.golfer_id),
      firstName,
      lastName,
      displayName: `${firstName} ${lastName}`.trim() || "Golfer",
      playerCode: String(g?.faircard_player_id ?? ""),
      email: g?.email ? String(g.email) : null,
      currentHandicap:
        g?.faircard_handicap == null ? null : Number(g.faircard_handicap),
      currentHandicapLabel: handicapStatusLabel(
        status as "pending_review" | "manager_approved" | "faircard_calculated" | "official"
      ),
      tournamentHandicap:
        r.tournament_handicap == null ? null : Number(r.tournament_handicap),
      courseHandicap:
        r.course_handicap == null ? null : Number(r.course_handicap),
      playingHandicap:
        r.playing_handicap == null ? null : Number(r.playing_handicap),
      handicapLocked: Boolean(r.handicap_locked),
      teamId: r.team_id ? String(r.team_id) : null,
      teamName: r.team_id ? teamMap.get(String(r.team_id)) ?? null : null,
      divisionId: r.division_id ? String(r.division_id) : null,
      divisionName: r.division_id
        ? divisionMap.get(String(r.division_id)) ?? null
        : null,
      status: String(r.status),
      eligibility:
        membership === "active"
          ? "Eligible clubhouse member"
          : membership
            ? `Membership: ${membership}`
            : "No active clubhouse membership",
    };
  });
}

export async function searchClubhouseGolfersForTournament(
  session: ManagerSession,
  query: string
): Promise<
  Array<{
    id: string;
    displayName: string;
    playerCode: string;
    email: string | null;
    handicapLabel: string;
  }>
> {
  if (!isSupabaseConfigured()) return [];
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse?.id) return [];
  const supabase = requireSupabase();
  const q = query.trim().toLowerCase();

  const { data: memberships, error } = await supabase
    .from("clubhouse_memberships")
    .select("golfer_id")
    .eq("clubhouse_id", clubhouse.id)
    .eq("status", "active");
  if (error) {
    console.error("searchClubhouseGolfersForTournament:", error);
    return [];
  }
  const ids = (memberships ?? []).map((m) => String(m.golfer_id));
  if (ids.length === 0) return [];

  const { data: golfers } = await supabase
    .from("golfers")
    .select(
      "id, first_name, last_name, faircard_player_id, email, faircard_handicap, handicap_status"
    )
    .in("id", ids);

  return (golfers ?? [])
    .map((g) => {
      const displayName =
        `${String(g.first_name ?? "")} ${String(g.last_name ?? "")}`.trim();
      return {
        id: String(g.id),
        displayName,
        playerCode: String(g.faircard_player_id ?? ""),
        email: g.email ? String(g.email) : null,
        handicapLabel: formatHandicap(
          g.faircard_handicap == null ? null : Number(g.faircard_handicap)
        ),
        _search: `${displayName} ${g.faircard_player_id ?? ""} ${g.email ?? ""}`.toLowerCase(),
      };
    })
    .filter((g) => !q || g._search.includes(q))
    .slice(0, 40)
    .map(({ _search, ...rest }) => {
      void _search;
      return rest;
    });
}

export async function registerGolferForTournament(
  session: ManagerSession,
  tournamentId: string,
  golferId: string
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.status === "completed" || tournament.status === "archived") {
    throw new Error("Cannot add players after the tournament has ended.");
  }
  if (tournament.started_at && tournament.status === "active") {
    // Allow adds only before start lock — once started, registrations should be frozen for handicap integrity
  }
  if (tournament.handicaps_locked_at) {
    throw new Error(
      "Handicaps are locked. Remove Start Tournament lock before changing the field."
    );
  }

  const supabase = requireSupabase();
  const clubhouse = await resolveClubhouseForManager(session);
  if (clubhouse?.id) {
    const { data: membership } = await supabase
      .from("clubhouse_memberships")
      .select("id, status")
      .eq("clubhouse_id", clubhouse.id)
      .eq("golfer_id", golferId)
      .maybeSingle();
    if (!membership || membership.status !== "active") {
      throw new Error(
        "Golfer must have an active FairCard membership at this clubhouse."
      );
    }
  }

  const { data: golfer } = await supabase
    .from("golfers")
    .select("id, faircard_handicap")
    .eq("id", golferId)
    .maybeSingle();
  if (!golfer) throw new Error("Golfer account not found.");

  const { error } = await supabase.from("tournament_registrations").upsert(
    {
      tournament_id: tournamentId,
      golfer_id: golferId,
      status: "registered",
      tournament_handicap:
        golfer.faircard_handicap == null
          ? null
          : Number(golfer.faircard_handicap),
      handicap_locked: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "tournament_id,golfer_id" }
  );

  if (error) {
    // Unique index name may differ — try plain insert
    if (error.code === "42P10" || /onConflict/i.test(error.message)) {
      const { error: insertError } = await supabase
        .from("tournament_registrations")
        .insert({
          tournament_id: tournamentId,
          golfer_id: golferId,
          status: "registered",
          tournament_handicap:
            golfer.faircard_handicap == null
              ? null
              : Number(golfer.faircard_handicap),
        });
      if (insertError) {
        if (insertError.code === "23505") {
          throw new Error("That golfer is already registered.");
        }
        console.error("registerGolferForTournament:", insertError);
        throw new Error("Could not register the golfer.");
      }
      return;
    }
    if (error.code === "23505") {
      throw new Error("That golfer is already registered.");
    }
    console.error("registerGolferForTournament:", error);
    throw new Error("Could not register the golfer.");
  }
}

export async function withdrawGolferFromTournament(
  session: ManagerSession,
  tournamentId: string,
  golferId: string
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.handicaps_locked_at || tournament.finalized_at) {
    throw new Error("Cannot remove players after handicaps are locked or finalized.");
  }
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("tournament_registrations")
    .update({ status: "withdrawn", updated_at: new Date().toISOString() })
    .eq("tournament_id", tournamentId)
    .eq("golfer_id", golferId);
  if (error) {
    console.error("withdrawGolferFromTournament:", error);
    throw new Error("Could not remove the golfer.");
  }
}

export async function listTournamentTeams(
  session: ManagerSession,
  tournamentId: string
): Promise<TournamentTeamRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();
  const { data: teams, error } = await supabase
    .from("tournament_teams")
    .select("id, name, team_number")
    .eq("tournament_id", tournamentId)
    .order("team_number", { ascending: true });
  if (error) {
    if (error.code === "42P01") return [];
    throw new Error("Could not load teams.");
  }
  const { data: regs } = await supabase
    .from("tournament_registrations")
    .select("golfer_id, team_id")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered");

  return (teams ?? []).map((t) => ({
    id: String(t.id),
    name: String(t.name),
    teamNumber: t.team_number == null ? null : Number(t.team_number),
    memberIds: (regs ?? [])
      .filter((r) => r.team_id === t.id)
      .map((r) => String(r.golfer_id)),
  }));
}

export async function createTournamentTeam(
  session: ManagerSession,
  tournamentId: string,
  name: string
): Promise<TournamentTeamRow> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (!isTeamFormat(tournament.tournament_format as TournamentFormat)) {
    throw new Error("This tournament format does not use teams.");
  }
  const supabase = requireSupabase();
  const { count } = await supabase
    .from("tournament_teams")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId);
  const { data, error } = await supabase
    .from("tournament_teams")
    .insert({
      tournament_id: tournamentId,
      name: name.trim() || `Team ${(count ?? 0) + 1}`,
      team_number: (count ?? 0) + 1,
    })
    .select("id, name, team_number")
    .single();
  if (error || !data) {
    console.error("createTournamentTeam:", error);
    throw new Error("Could not create team.");
  }
  return {
    id: String(data.id),
    name: String(data.name),
    teamNumber: data.team_number == null ? null : Number(data.team_number),
    memberIds: [],
  };
}

export async function assignGolferToTeam(
  session: ManagerSession,
  tournamentId: string,
  golferId: string,
  teamId: string | null
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.started_at || tournament.handicaps_locked_at) {
    throw new Error("Team assignments are locked after the tournament starts.");
  }
  const supabase = requireSupabase();

  if (teamId) {
    const size = requiredTeamSize(
      tournament.tournament_format as TournamentFormat
    );
    const { data: members } = await supabase
      .from("tournament_registrations")
      .select("golfer_id")
      .eq("tournament_id", tournamentId)
      .eq("team_id", teamId)
      .eq("status", "registered");
    const current = (members ?? []).filter((m) => m.golfer_id !== golferId);
    if (current.length >= size) {
      throw new Error(
        `This team already has ${size} golfers (required for this format).`
      );
    }
  }

  const { error } = await supabase
    .from("tournament_registrations")
    .update({ team_id: teamId, updated_at: new Date().toISOString() })
    .eq("tournament_id", tournamentId)
    .eq("golfer_id", golferId)
    .eq("status", "registered");
  if (error) {
    console.error("assignGolferToTeam:", error);
    throw new Error("Could not assign team.");
  }
}
