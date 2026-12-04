import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  buildJoinCodeCandidate,
  suggestCourseCodePrefix,
} from "@/lib/leagues/join-codes";
import {
  computeEndDateFromWeeks,
  generateWeeklySchedule,
  inferLeagueLifecycleStatus,
} from "@/lib/leagues/schedule";
import type {
  EventStatus,
  League,
  LeagueEvent,
  LeagueInput,
  LeagueListFilters,
  LeagueStats,
  LeagueStatus,
} from "@/lib/leagues/types";

function normalizeCourse(name: string) {
  return name.trim().toLowerCase();
}

/** Clubhouse isolation: managers only see leagues for their own course. */
function canAccessLeague(
  league: { course_name: string },
  session: ManagerSession
) {
  return (
    normalizeCourse(league.course_name) === normalizeCourse(session.course_name)
  );
}

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error(
      "Supabase is not configured. League data stays in your FairCard Supabase project."
    );
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error("Unable to connect to the database.");
  }
  return supabase;
}

function mapLeagueRow(
  row: Record<string, unknown>,
  registered_players = 0
): Omit<League, "events"> {
  return {
    id: String(row.id),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    manager_id: String(row.manager_id),
    course_name: String(row.course_name),
    name: String(row.name),
    description: String(row.description ?? ""),
    season_year: Number(row.season_year),
    status: row.status as LeagueStatus,
    start_date: String(row.start_date),
    end_date: row.end_date ? String(row.end_date) : null,
    scheduled_weeks: Number(row.scheduled_weeks),
    recurring_day: row.recurring_day as League["recurring_day"],
    default_start_time: String(row.default_start_time),
    holes: Number(row.holes),
    course_side: row.course_side as League["course_side"],
    tee_selection: row.tee_selection as League["tee_selection"],
    competition_type: row.competition_type as League["competition_type"],
    scoring_format: row.scoring_format as League["scoring_format"],
    scoring_basis: row.scoring_basis as League["scoring_basis"],
    handicap_allowance_pct: Number(row.handicap_allowance_pct),
    skins_enabled: Boolean(row.skins_enabled),
    start_style: row.start_style as League["start_style"],
    pairing_mode: row.pairing_mode as League["pairing_mode"],
    default_group_size: Number(row.default_group_size),
    join_code: String(row.join_code ?? ""),
    tee_interval_minutes: Number(row.tee_interval_minutes ?? 7),
    players_per_team: Number(row.players_per_team ?? 2),
    groups_count_override:
      row.groups_count_override === null ||
      row.groups_count_override === undefined
        ? null
        : Number(row.groups_count_override),
    starting_hole: Number(row.starting_hole ?? 1),
    archived_at: row.archived_at ? String(row.archived_at) : null,
    registered_players,
  };
}

function mapEventRow(row: Record<string, unknown>): LeagueEvent {
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    week_number: Number(row.week_number),
    event_date: String(row.event_date),
    start_time: String(row.start_time),
    holes: Number(row.holes),
    status: row.status as EventStatus,
    participating_golfers: Number(row.participating_golfers ?? 0),
    notes: String(row.notes ?? ""),
    first_tee_time: row.first_tee_time ? String(row.first_tee_time) : null,
    tee_interval_minutes:
      row.tee_interval_minutes === null ||
      row.tee_interval_minutes === undefined
        ? null
        : Number(row.tee_interval_minutes),
    groups_count_override:
      row.groups_count_override === null ||
      row.groups_count_override === undefined
        ? null
        : Number(row.groups_count_override),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function getManagerCourseCodePrefix(
  session: ManagerSession
): Promise<string> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("managers")
    .select("course_code_prefix, course_name")
    .eq("id", session.id)
    .maybeSingle();

  const saved = data?.course_code_prefix
    ? String(data.course_code_prefix).toUpperCase()
    : "";
  if (/^[A-Z]{3}$/.test(saved)) return saved;
  return suggestCourseCodePrefix(
    String(data?.course_name ?? session.course_name)
  );
}

export async function updateManagerCourseCodePrefix(
  session: ManagerSession,
  prefix: string
): Promise<string> {
  const normalized = prefix.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3);
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new Error("Clubhouse code prefix must be exactly three letters.");
  }
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("managers")
    .update({ course_code_prefix: normalized })
    .eq("id", session.id);
  if (error) {
    console.error("updateManagerCourseCodePrefix:", error);
    throw new Error("Could not save clubhouse code prefix.");
  }
  return normalized;
}

async function allocateUniqueJoinCode(
  prefix: string,
  excludeLeagueId?: string
): Promise<string> {
  const supabase = requireSupabase();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = buildJoinCodeCandidate(prefix);
    let query = supabase
      .from("leagues")
      .select("id")
      .ilike("join_code", candidate)
      .limit(1);
    if (excludeLeagueId) {
      query = query.neq("id", excludeLeagueId);
    }
    const { data, error } = await query;
    if (error) {
      console.error("allocateUniqueJoinCode lookup:", error);
      throw new Error("Could not verify join code uniqueness.");
    }
    if (!data || data.length === 0) return candidate;
  }
  throw new Error("Could not generate a unique league join code. Try again.");
}

/** Backfill missing join codes without changing other league fields. */
export async function ensureLeagueJoinCodesForManager(
  session: ManagerSession
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = requireSupabase();
  const prefix = await getManagerCourseCodePrefix(session);
  const { data } = await supabase
    .from("leagues")
    .select("id, join_code")
    .eq("course_name", session.course_name);

  for (const row of data ?? []) {
    if (row.join_code) continue;
    const code = await allocateUniqueJoinCode(prefix, String(row.id));
    await supabase
      .from("leagues")
      .update({ join_code: code })
      .eq("id", row.id)
      .eq("course_name", session.course_name)
      .is("join_code", null);
  }
}

export async function regenerateLeagueJoinCode(
  session: ManagerSession,
  leagueId: string
): Promise<string> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const prefix = await getManagerCourseCodePrefix(session);
  const code = await allocateUniqueJoinCode(prefix, leagueId);
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("leagues")
    .update({ join_code: code, updated_at: new Date().toISOString() })
    .eq("id", leagueId)
    .eq("course_name", session.course_name);
  if (error) {
    console.error("regenerateLeagueJoinCode:", error);
    throw new Error("Could not regenerate the join code.");
  }
  return code;
}

function buildEventsFromInput(
  leagueId: string,
  input: LeagueInput,
  now: string
): LeagueEvent[] {
  const proposed = generateWeeklySchedule({
    startDate: input.start_date,
    recurringDay: input.recurring_day,
    startTime: input.default_start_time,
    holes: input.holes,
    weekCount: input.scheduled_weeks,
    endDate: input.end_date,
  });

  const overrides = new Map(
    (input.schedule_overrides ?? []).map((o) => [o.week_number, o])
  );

  return proposed.map((p) => {
    const o = overrides.get(p.week_number);
    return {
      id: randomUUID(),
      league_id: leagueId,
      week_number: p.week_number,
      event_date: o?.event_date ?? p.event_date,
      start_time: o?.start_time ?? p.start_time,
      holes: o?.holes ?? p.holes,
      status: (o?.status ?? "scheduled") as EventStatus,
      participating_golfers: 0,
      notes: o?.notes ?? "",
      first_tee_time: o?.start_time ?? p.start_time,
      tee_interval_minutes: null,
      groups_count_override: null,
      created_at: now,
      updated_at: now,
    };
  });
}

function resolveStatus(input: LeagueInput): LeagueStatus {
  return inferLeagueLifecycleStatus({
    explicit: input.status,
    startDate: input.start_date,
    endDate:
      input.end_date ??
      computeEndDateFromWeeks(
        input.start_date,
        input.recurring_day,
        input.scheduled_weeks
      ),
  });
}

export function isLeagueDatabaseConfigured() {
  return isSupabaseConfigured();
}

export async function listLeaguesForManager(
  session: ManagerSession,
  filters?: LeagueListFilters
): Promise<League[]> {
  if (!isSupabaseConfigured()) return [];

  await ensureLeagueJoinCodesForManager(session);
  const supabase = requireSupabase();

  let query = supabase
    .from("leagues")
    .select("*")
    .eq("course_name", session.course_name)
    .order("season_year", { ascending: false })
    .order("name", { ascending: true });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }
  if (filters?.season && filters.season !== "all") {
    query = query.eq("season_year", filters.season);
  }

  const { data, error } = await query;
  if (error) {
    console.error("listLeaguesForManager:", error);
    throw new Error("Could not load leagues.");
  }

  const rows = (data ?? []).filter((row) =>
    canAccessLeague(row as { course_name: string }, session)
  );

  const ids = rows.map((r) => r.id as string);
  const membershipCounts = new Map<string, number>();
  const eventsByLeague = new Map<string, LeagueEvent[]>();

  if (ids.length > 0) {
    const { data: memberships } = await supabase
      .from("league_memberships")
      .select("league_id")
      .in("league_id", ids);
    for (const m of memberships ?? []) {
      const id = String(m.league_id);
      membershipCounts.set(id, (membershipCounts.get(id) ?? 0) + 1);
    }

    const { data: events } = await supabase
      .from("league_events")
      .select("*")
      .in("league_id", ids)
      .order("week_number", { ascending: true });
    for (const e of events ?? []) {
      const mapped = mapEventRow(e as Record<string, unknown>);
      const list = eventsByLeague.get(mapped.league_id) ?? [];
      list.push(mapped);
      eventsByLeague.set(mapped.league_id, list);
    }
  }

  let leagues = rows.map((row) => {
    const id = String(row.id);
    return {
      ...mapLeagueRow(
        row as Record<string, unknown>,
        membershipCounts.get(id) ?? 0
      ),
      events: eventsByLeague.get(id) ?? [],
    };
  });

  if (filters?.query?.trim()) {
    const q = filters.query.trim().toLowerCase();
    leagues = leagues.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q)
    );
  }

  return leagues;
}

export async function getLeagueStatsForManager(
  session: ManagerSession
): Promise<LeagueStats> {
  const leagues = await listLeaguesForManager(session);
  const uniquePlayers = new Set<string>();
  const supabase = isSupabaseConfigured() ? getSupabaseAdmin() : null;
  const ids = leagues.map((l) => l.id);
  if (supabase && ids.length > 0) {
    const { data } = await supabase
      .from("league_memberships")
      .select("player_id, league_id")
      .in("league_id", ids);
    for (const m of data ?? []) uniquePlayers.add(String(m.player_id));
  }

  return {
    total: leagues.filter((l) => l.status !== "archived").length,
    active: leagues.filter((l) => l.status === "active").length,
    upcoming: leagues.filter((l) => l.status === "upcoming").length,
    uniquePlayers: uniquePlayers.size,
  };
}

export async function getLeagueForManager(
  session: ManagerSession,
  leagueId: string
): Promise<League | null> {
  if (!isSupabaseConfigured()) return null;

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("leagues")
    .select("*")
    .eq("id", leagueId)
    .eq("course_name", session.course_name)
    .maybeSingle();

  if (error) {
    console.error("getLeagueForManager:", error);
    throw new Error("Could not load the league.");
  }
  if (!data || !canAccessLeague(data as { course_name: string }, session)) {
    return null;
  }

  const { data: memberships } = await supabase
    .from("league_memberships")
    .select("id")
    .eq("league_id", leagueId);
  const { data: events } = await supabase
    .from("league_events")
    .select("*")
    .eq("league_id", leagueId)
    .order("week_number", { ascending: true });

  return {
    ...mapLeagueRow(data as Record<string, unknown>, memberships?.length ?? 0),
    events: (events ?? []).map((e) => mapEventRow(e as Record<string, unknown>)),
  };
}

export async function createLeagueForManager(
  session: ManagerSession,
  input: LeagueInput
): Promise<League> {
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const status = resolveStatus(input);
  const end_date =
    input.end_date ??
    computeEndDateFromWeeks(
      input.start_date,
      input.recurring_day,
      input.scheduled_weeks
    );
  const prefix = await getManagerCourseCodePrefix(session);
  const { resolveClubhouseForManager } = await import("@/lib/clubhouse/resolve");
  const clubhouse = await resolveClubhouseForManager(session);

  let leagueRow: Record<string, unknown> | null = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const join_code = await allocateUniqueJoinCode(prefix);
    const insertRow: Record<string, unknown> = {
      manager_id: session.id,
      course_name: session.course_name,
      name: input.name,
      description: input.description,
      season_year: input.season_year,
      status,
      start_date: input.start_date,
      end_date,
      scheduled_weeks: input.scheduled_weeks,
      recurring_day: input.recurring_day,
      default_start_time: input.default_start_time,
      holes: input.holes,
      course_side: input.course_side,
      tee_selection: input.tee_selection,
      competition_type: input.competition_type,
      scoring_format: input.scoring_format,
      scoring_basis: input.scoring_basis,
      handicap_allowance_pct: input.handicap_allowance_pct,
      skins_enabled: input.skins_enabled,
      start_style: input.start_style,
      pairing_mode: input.pairing_mode,
      default_group_size: input.default_group_size,
      join_code,
      tee_interval_minutes: input.tee_interval_minutes,
      players_per_team: input.players_per_team,
      groups_count_override: input.groups_count_override,
      starting_hole: input.starting_hole,
    };
    if (clubhouse?.id) insertRow.clubhouse_id = clubhouse.id;

    const { data, error } = await supabase
      .from("leagues")
      .insert(insertRow)
      .select("*")
      .single();

    if (!error && data) {
      leagueRow = data as Record<string, unknown>;
      break;
    }
    lastError = error;
    // Retry only on unique join_code collisions
    if (error?.code !== "23505") break;
  }

  if (!leagueRow) {
    console.error("createLeague:", lastError);
    throw new Error("Could not create the league.");
  }

  const events = buildEventsFromInput(String(leagueRow.id), input, now);
  const { error: eventError } = await supabase.from("league_events").insert(
    events.map((e) => ({
      id: e.id,
      league_id: e.league_id,
      week_number: e.week_number,
      event_date: e.event_date,
      start_time: e.start_time,
      holes: e.holes,
      status: e.status,
      participating_golfers: 0,
      notes: e.notes,
      first_tee_time: input.default_start_time,
      tee_interval_minutes: input.tee_interval_minutes,
      groups_count_override: input.groups_count_override,
    }))
  );

  if (eventError) {
    console.error("createLeague events:", eventError);
    await supabase
      .from("leagues")
      .delete()
      .eq("id", leagueRow.id)
      .eq("course_name", session.course_name);
    throw new Error("Could not create the league schedule.");
  }

  if (clubhouse) {
    const { recordClubhouseActivity } = await import(
      "@/lib/clubhouse/activity"
    );
    await recordClubhouseActivity(clubhouse.id, {
      activityType: "league_created",
      title: `League created: ${input.name}`,
      summary: `${input.scheduled_weeks}-week ${input.competition_type} league`,
      href: `/dashboard/leagues/${leagueRow.id}`,
      leagueId: String(leagueRow.id),
      managerId: session.id,
    });
  }

  return {
    ...mapLeagueRow(leagueRow, 0),
    events,
  };
}

export async function updateLeagueForManager(
  session: ManagerSession,
  leagueId: string,
  input: LeagueInput
): Promise<League> {
  const existing = await getLeagueForManager(session, leagueId);
  if (!existing) throw new Error("League not found.");
  if (existing.status === "archived") {
    throw new Error(
      "Archived leagues cannot be edited. Duplicate to reuse settings."
    );
  }

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const status =
    existing.status === "completed" ? "completed" : resolveStatus(input);
  const end_date =
    input.end_date ??
    computeEndDateFromWeeks(
      input.start_date,
      input.recurring_day,
      input.scheduled_weeks
    );

  const { error } = await supabase
    .from("leagues")
    .update({
      name: input.name,
      description: input.description,
      season_year: input.season_year,
      status,
      start_date: input.start_date,
      end_date,
      scheduled_weeks: input.scheduled_weeks,
      recurring_day: input.recurring_day,
      default_start_time: input.default_start_time,
      holes: input.holes,
      course_side: input.course_side,
      tee_selection: input.tee_selection,
      competition_type: input.competition_type,
      scoring_format: input.scoring_format,
      scoring_basis: input.scoring_basis,
      handicap_allowance_pct: input.handicap_allowance_pct,
      skins_enabled: input.skins_enabled,
      start_style: input.start_style,
      pairing_mode: input.pairing_mode,
      default_group_size: input.default_group_size,
      tee_interval_minutes: input.tee_interval_minutes,
      players_per_team: input.players_per_team,
      groups_count_override: input.groups_count_override,
      starting_hole: input.starting_hole,
      updated_at: now,
    })
    .eq("id", leagueId)
    .eq("course_name", session.course_name);

  if (error) {
    console.error("updateLeague:", error);
    throw new Error("Could not update the league.");
  }

  const { data: existingEvents } = await supabase
    .from("league_events")
    .select("*")
    .eq("league_id", leagueId);

  const preserved = (existingEvents ?? []).filter(
    (e) => e.status === "completed" || e.status === "cancelled"
  );
  const maxPreservedWeek = preserved.reduce(
    (max, e) => Math.max(max, Number(e.week_number)),
    0
  );

  await supabase
    .from("league_events")
    .delete()
    .eq("league_id", leagueId)
    .not("status", "in", '("completed","cancelled")');

  const fresh = buildEventsFromInput(leagueId, input, now).filter(
    (e) => e.week_number > maxPreservedWeek
  );
  if (fresh.length > 0) {
    const { error: insertError } = await supabase.from("league_events").insert(
      fresh.map((e) => ({
        id: e.id,
        league_id: e.league_id,
        week_number: e.week_number,
        event_date: e.event_date,
        start_time: e.start_time,
        holes: e.holes,
        status: e.status,
        participating_golfers: 0,
        notes: e.notes,
      }))
    );
    if (insertError) {
      console.error("updateLeague events:", insertError);
      throw new Error("Could not update the league schedule.");
    }
  }

  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found after update.");
  return league;
}

export async function duplicateLeagueForManager(
  session: ManagerSession,
  leagueId: string
): Promise<League> {
  const source = await getLeagueForManager(session, leagueId);
  if (!source) throw new Error("League not found.");

  const input: LeagueInput = {
    name: `${source.name} (Copy)`,
    description: source.description,
    season_year: source.season_year,
    status: "draft",
    start_date: source.start_date,
    end_date: source.end_date,
    scheduled_weeks: source.scheduled_weeks,
    recurring_day: source.recurring_day,
    default_start_time: source.default_start_time,
    holes: source.holes as 9 | 18,
    course_side: source.course_side,
    tee_selection: source.tee_selection,
    competition_type: source.competition_type,
    scoring_format: source.scoring_format,
    scoring_basis: source.scoring_basis,
    handicap_allowance_pct: source.handicap_allowance_pct,
    skins_enabled: source.skins_enabled,
    start_style: source.start_style,
    pairing_mode: source.pairing_mode,
    default_group_size: source.default_group_size,
    tee_interval_minutes: source.tee_interval_minutes,
    players_per_team: source.players_per_team,
    groups_count_override: source.groups_count_override,
    starting_hole: source.starting_hole,
  };

  return createLeagueForManager(session, input);
}

export async function archiveLeagueForManager(
  session: ManagerSession,
  leagueId: string
): Promise<void> {
  const existing = await getLeagueForManager(session, leagueId);
  if (!existing) throw new Error("League not found.");
  const supabase = requireSupabase();
  const now = new Date().toISOString();

  const { error } = await supabase
    .from("leagues")
    .update({ status: "archived", archived_at: now, updated_at: now })
    .eq("id", leagueId)
    .eq("course_name", session.course_name);

  if (error) {
    console.error("archiveLeague:", error);
    throw new Error("Could not archive the league.");
  }
}

export async function updateLeagueEventForManager(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  patch: Partial<{
    event_date: string;
    start_time: string;
    holes: number;
    status: EventStatus;
    notes: string;
    first_tee_time: string | null;
    tee_interval_minutes: number | null;
    groups_count_override: number | null;
  }>
): Promise<LeagueEvent> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("Schedule event not found.");

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const next: LeagueEvent = {
    ...event,
    event_date: patch.event_date ?? event.event_date,
    start_time: patch.start_time ?? event.start_time,
    holes: patch.holes ?? event.holes,
    status: patch.status ?? event.status,
    notes: patch.notes ?? event.notes,
    first_tee_time:
      patch.first_tee_time !== undefined
        ? patch.first_tee_time
        : event.first_tee_time,
    tee_interval_minutes:
      patch.tee_interval_minutes !== undefined
        ? patch.tee_interval_minutes
        : event.tee_interval_minutes,
    groups_count_override:
      patch.groups_count_override !== undefined
        ? patch.groups_count_override
        : event.groups_count_override,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from("league_events")
    .update({
      event_date: next.event_date,
      start_time: next.start_time,
      holes: next.holes,
      status: next.status,
      notes: next.notes,
      first_tee_time: next.first_tee_time,
      tee_interval_minutes: next.tee_interval_minutes,
      groups_count_override: next.groups_count_override,
      updated_at: now,
    })
    .eq("id", eventId)
    .eq("league_id", leagueId)
    .select("*")
    .single();

  if (error || !data) {
    console.error("updateLeagueEvent:", error);
    throw new Error("Could not update the schedule.");
  }

  return mapEventRow(data as Record<string, unknown>);
}
