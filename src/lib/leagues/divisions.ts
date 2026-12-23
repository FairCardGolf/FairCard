/**
 * Parent-league divisions (optional) and league-scoped team identity.
 * Display names are never used as database identifiers.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type LeagueDivision = {
  id: string;
  league_id: string;
  name: string;
  sort_order: number;
  default_start_time: string | null;
  tee_interval_minutes: number | null;
  starting_hole: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  golfer_count: number;
  team_count: number;
};

export type LeagueTeam = {
  id: string;
  league_id: string;
  division_id: string | null;
  partnership_id: string;
  team_number: number;
  display_name: string | null;
  archived_at: string | null;
};

function mapDivision(
  row: Record<string, unknown>,
  counts?: { golfers: number; teams: number }
): LeagueDivision {
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    name: String(row.name),
    sort_order: Number(row.sort_order ?? 0),
    default_start_time: row.default_start_time
      ? String(row.default_start_time)
      : null,
    tee_interval_minutes:
      row.tee_interval_minutes == null
        ? null
        : Number(row.tee_interval_minutes),
    starting_hole:
      row.starting_hole == null ? null : Number(row.starting_hole),
    archived_at: row.archived_at ? String(row.archived_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    golfer_count: counts?.golfers ?? 0,
    team_count: counts?.teams ?? 0,
  };
}

export async function listLeagueDivisions(
  session: ManagerSession,
  leagueId: string,
  options?: { includeArchived?: boolean }
): Promise<LeagueDivision[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  let q = supabase
    .from("league_divisions")
    .select("*")
    .eq("league_id", leagueId)
    .order("sort_order", { ascending: true });
  if (!options?.includeArchived) {
    q = q.is("archived_at", null);
  }
  const { data, error } = await q;
  if (error) {
    if (error.code === "42P01") return [];
    console.error("listLeagueDivisions:", error);
    throw new Error("Could not load divisions.");
  }

  const ids = (data ?? []).map((d) => String(d.id));
  const golferCounts = new Map<string, number>();
  const teamCounts = new Map<string, number>();
  if (ids.length) {
    const { data: memberships } = await supabase
      .from("league_memberships")
      .select("division_id")
      .eq("league_id", leagueId)
      .in("division_id", ids)
      .eq("status", "active");
    for (const m of memberships ?? []) {
      if (!m.division_id) continue;
      const id = String(m.division_id);
      golferCounts.set(id, (golferCounts.get(id) ?? 0) + 1);
    }
    const { data: teams } = await supabase
      .from("league_teams")
      .select("division_id")
      .eq("league_id", leagueId)
      .in("division_id", ids)
      .is("archived_at", null);
    for (const t of teams ?? []) {
      if (!t.division_id) continue;
      const id = String(t.division_id);
      teamCounts.set(id, (teamCounts.get(id) ?? 0) + 1);
    }
  }

  return (data ?? []).map((row) =>
    mapDivision(row as Record<string, unknown>, {
      golfers: golferCounts.get(String(row.id)) ?? 0,
      teams: teamCounts.get(String(row.id)) ?? 0,
    })
  );
}

export async function setLeagueDivisionsEnabled(
  session: ManagerSession,
  leagueId: string,
  enabled: boolean
): Promise<void> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("leagues")
    .update({
      divisions_enabled: enabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", leagueId);
  if (error) {
    console.error("setLeagueDivisionsEnabled:", error);
    throw new Error("Could not update division settings.");
  }
}

export async function createLeagueDivision(
  session: ManagerSession,
  leagueId: string,
  input: {
    name: string;
    default_start_time?: string | null;
    tee_interval_minutes?: number | null;
    starting_hole?: number | null;
  }
): Promise<LeagueDivision> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  if (!league.divisions_enabled) {
    throw new Error("Enable divisions in league settings first.");
  }
  const name = input.name.trim();
  if (!name) throw new Error("Division name is required.");
  if (name.length > 80) throw new Error("Keep the division name under 80 characters.");

  const supabase = requireSupabase();
  const { count } = await supabase
    .from("league_divisions")
    .select("id", { count: "exact", head: true })
    .eq("league_id", leagueId)
    .is("archived_at", null);

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("league_divisions")
    .insert({
      id: randomUUID(),
      league_id: leagueId,
      name,
      sort_order: (count ?? 0) + 1,
      default_start_time:
        input.default_start_time?.trim() ||
        league.default_start_time ||
        null,
      tee_interval_minutes:
        input.tee_interval_minutes ?? league.tee_interval_minutes ?? null,
      starting_hole: input.starting_hole ?? league.starting_hole ?? null,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("A division with that name already exists.");
    }
    console.error("createLeagueDivision:", error);
    throw new Error("Could not create division.");
  }
  return mapDivision(data as Record<string, unknown>);
}

export async function renameLeagueDivision(
  session: ManagerSession,
  leagueId: string,
  divisionId: string,
  name: string
): Promise<LeagueDivision> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Division name is required.");
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("league_divisions")
    .update({ name: trimmed, updated_at: new Date().toISOString() })
    .eq("id", divisionId)
    .eq("league_id", leagueId)
    .is("archived_at", null)
    .select("*")
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("A division with that name already exists.");
    }
    throw new Error("Could not rename division.");
  }
  return mapDivision(data as Record<string, unknown>);
}

export async function updateLeagueDivisionSettings(
  session: ManagerSession,
  leagueId: string,
  divisionId: string,
  patch: {
    default_start_time?: string | null;
    tee_interval_minutes?: number | null;
    starting_hole?: number | null;
  }
): Promise<LeagueDivision> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const body: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.default_start_time !== undefined) {
    body.default_start_time = patch.default_start_time;
  }
  if (patch.tee_interval_minutes !== undefined) {
    body.tee_interval_minutes = patch.tee_interval_minutes;
  }
  if (patch.starting_hole !== undefined) {
    body.starting_hole = patch.starting_hole;
  }
  const { data, error } = await supabase
    .from("league_divisions")
    .update(body)
    .eq("id", divisionId)
    .eq("league_id", leagueId)
    .select("*")
    .single();
  if (error || !data) throw new Error("Could not update division settings.");
  return mapDivision(data as Record<string, unknown>);
}

export async function archiveLeagueDivision(
  session: ManagerSession,
  leagueId: string,
  divisionId: string,
  options?: { force?: boolean }
): Promise<void> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();

  // Block archive when this division still has unfinished competition work.
  const eventIds = (league.events ?? []).map((e) => e.id);
  if (eventIds.length && !options?.force) {
    const { data: activeMatchups } = await supabase
      .from("league_event_matchups")
      .select("id, league_event_id")
      .eq("division_id", divisionId)
      .in("league_event_id", eventIds);
    const touchedEventIds = [
      ...new Set((activeMatchups ?? []).map((m) => String(m.league_event_id))),
    ];
    if (touchedEventIds.length) {
      const { data: events } = await supabase
        .from("league_events")
        .select("id, week_number, competition_phase, started_at, finalized_at")
        .in("id", touchedEventIds);
      const blockers = (events ?? []).filter(
        (e) =>
          e.started_at &&
          !e.finalized_at &&
          e.competition_phase !== "finalized"
      );
      if (blockers.length) {
        const weeks = blockers.map((e) => e.week_number).join(", ");
        throw new Error(
          `Cannot archive this division while week(s) ${weeks} are still in progress. Finalize or resolve scoring first.`
        );
      }
      const { count: openPayouts } = await supabase
        .from("league_payout_records")
        .select("id", { count: "exact", head: true })
        .eq("division_id", divisionId)
        .in("status", ["calculated", "approved"]);
      if ((openPayouts ?? 0) > 0) {
        throw new Error(
          "Cannot archive this division while calculated/approved payouts are unresolved."
        );
      }
    }
  }

  const { error } = await supabase
    .from("league_divisions")
    .update({
      archived_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      archive_blocked_reason: null,
    })
    .eq("id", divisionId)
    .eq("league_id", leagueId)
    .is("archived_at", null);
  if (error) throw new Error("Could not archive division.");
}

export async function restoreLeagueDivision(
  session: ManagerSession,
  leagueId: string,
  divisionId: string
): Promise<void> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_divisions")
    .update({ archived_at: null, updated_at: new Date().toISOString() })
    .eq("id", divisionId)
    .eq("league_id", leagueId);
  if (error) {
    if (error.code === "23505") {
      throw new Error("A division with that name already exists.");
    }
    throw new Error("Could not restore division.");
  }
}

export async function assignGolferToDivision(
  session: ManagerSession,
  leagueId: string,
  golferId: string,
  divisionId: string | null
): Promise<void> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  if (divisionId && league.divisions_enabled) {
    const supabase = requireSupabase();
    const { data: div } = await supabase
      .from("league_divisions")
      .select("id")
      .eq("id", divisionId)
      .eq("league_id", leagueId)
      .is("archived_at", null)
      .maybeSingle();
    if (!div) throw new Error("Division not found.");
  }
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_memberships")
    .update({ division_id: divisionId })
    .eq("league_id", leagueId)
    .eq("golfer_id", golferId);
  if (error) throw new Error("Could not assign golfer to division.");
}

export async function assignPartnershipToDivision(
  session: ManagerSession,
  leagueId: string,
  partnershipId: string,
  divisionId: string | null
): Promise<LeagueTeam> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();

  if (divisionId) {
    const { data: div } = await supabase
      .from("league_divisions")
      .select("id")
      .eq("id", divisionId)
      .eq("league_id", leagueId)
      .is("archived_at", null)
      .maybeSingle();
    if (!div) throw new Error("Division not found.");
  }

  // Never assign a partnership whose golfers already sit in different divisions.
  const { data: partnerGolfers } = await supabase
    .from("clubhouse_partnership_members")
    .select("golfer_id")
    .eq("partnership_id", partnershipId);
  const memberIds = (partnerGolfers ?? [])
    .map((r) => (r.golfer_id ? String(r.golfer_id) : ""))
    .filter(Boolean);
  if (memberIds.length > 0) {
    const { assertPartnershipsEnrolled, loadPartnershipMembers, partnershipEnrollmentIssue, LeagueEnrollmentError } =
      await import("@/lib/schedule/enrollment");
    const members = await loadPartnershipMembers(partnershipId);
    const enrollmentIssue = await partnershipEnrollmentIssue(leagueId, members);
    if (enrollmentIssue) throw new LeagueEnrollmentError(enrollmentIssue);
    await assertPartnershipsEnrolled(leagueId, [partnershipId]);
    const { data: memberships } = await supabase
      .from("league_memberships")
      .select("golfer_id, division_id")
      .eq("league_id", leagueId)
      .in("golfer_id", memberIds);
    const { findCrossDivisionPartnershipConflicts, partnershipEligibleForDivision } =
      await import("@/lib/leagues/cross-division-partnerships");
    const mapped = (memberships ?? []).map((m) => ({
      golferId: String(m.golfer_id),
      divisionId: m.division_id ? String(m.division_id) : null,
    }));
    const conflicts = findCrossDivisionPartnershipConflicts({
      partnerships: [
        {
          partnershipId,
          partnershipName: "This partnership",
          memberGolferIds: memberIds,
        },
      ],
      memberships: mapped,
    });
    if (conflicts.length > 0) {
      throw new Error(conflicts[0].message);
    }
    if (divisionId) {
      const eligible = partnershipEligibleForDivision({
        memberGolferIds: memberIds,
        memberships: mapped,
        divisionId,
      });
      if (!eligible.ok) throw new Error(eligible.message);
    }
  }

  await supabase.from("league_partnership_selections").upsert(
    {
      league_id: leagueId,
      partnership_id: partnershipId,
      division_id: divisionId,
      created_by_manager_id: session.id,
    },
    { onConflict: "league_id,partnership_id" }
  );

  const { data: existing } = await supabase
    .from("league_teams")
    .select("*")
    .eq("league_id", leagueId)
    .eq("partnership_id", partnershipId)
    .is("archived_at", null)
    .maybeSingle();

  if (existing) {
    const { data, error } = await supabase
      .from("league_teams")
      .update({
        division_id: divisionId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error || !data) {
      if (error?.code === "23505") {
        throw new Error(
          "That partnership is already assigned in this division."
        );
      }
      throw new Error("Could not assign partnership to division.");
    }
    return {
      id: String(data.id),
      league_id: String(data.league_id),
      division_id: data.division_id ? String(data.division_id) : null,
      partnership_id: String(data.partnership_id),
      team_number: Number(data.team_number),
      display_name: data.display_name ? String(data.display_name) : null,
      archived_at: data.archived_at ? String(data.archived_at) : null,
    };
  }

  const { data: nums } = await supabase
    .from("league_teams")
    .select("team_number")
    .eq("league_id", leagueId)
    .is("archived_at", null);
  const next =
    (nums ?? []).reduce((m, r) => Math.max(m, Number(r.team_number)), 0) + 1;

  const { data, error } = await supabase
    .from("league_teams")
    .insert({
      id: randomUUID(),
      league_id: leagueId,
      division_id: divisionId,
      partnership_id: partnershipId,
      team_number: next,
    })
    .select("*")
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("That partnership is already assigned in this division.");
    }
    throw new Error("Could not create league team identity.");
  }

  // Keep legacy team-number table in sync for undivided / shared tooling.
  await supabase.from("league_partnership_team_numbers").upsert(
    {
      league_id: leagueId,
      partnership_id: partnershipId,
      team_number: next,
    },
    { onConflict: "league_id,partnership_id" }
  );

  return {
    id: String(data.id),
    league_id: String(data.league_id),
    division_id: data.division_id ? String(data.division_id) : null,
    partnership_id: String(data.partnership_id),
    team_number: Number(data.team_number),
    display_name: data.display_name ? String(data.display_name) : null,
    archived_at: data.archived_at ? String(data.archived_at) : null,
  };
}

export async function listLeagueTeams(
  session: ManagerSession,
  leagueId: string,
  divisionId?: string | null
): Promise<LeagueTeam[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  let q = supabase
    .from("league_teams")
    .select("*")
    .eq("league_id", leagueId)
    .is("archived_at", null)
    .order("team_number", { ascending: true });
  if (divisionId === null) {
    q = q.is("division_id", null);
  } else if (divisionId) {
    q = q.eq("division_id", divisionId);
  }
  const { data, error } = await q;
  if (error) {
    if (error.code === "42P01") return [];
    throw new Error("Could not load league teams.");
  }
  return (data ?? []).map((row) => ({
    id: String(row.id),
    league_id: String(row.league_id),
    division_id: row.division_id ? String(row.division_id) : null,
    partnership_id: String(row.partnership_id),
    team_number: Number(row.team_number),
    display_name: row.display_name ? String(row.display_name) : null,
    archived_at: row.archived_at ? String(row.archived_at) : null,
  }));
}
