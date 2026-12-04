import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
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

const LOCAL_DIR = path.join(process.cwd(), ".data");
const LOCAL_FILE = path.join(LOCAL_DIR, "leagues.json");

type StoredLeague = Omit<League, "registered_players" | "events">;

type LocalDb = {
  leagues: StoredLeague[];
  events: LeagueEvent[];
  memberships: Array<{
    id: string;
    league_id: string;
    player_id: string;
    enrolled_at: string;
    eligibility_status: string;
  }>;
};

function normalizeCourse(name: string) {
  return name.trim().toLowerCase();
}

function canAccessLeague(
  league: { course_name: string; manager_id: string },
  session: ManagerSession
) {
  return (
    normalizeCourse(league.course_name) === normalizeCourse(session.course_name)
  );
}

async function readLocal(): Promise<LocalDb> {
  try {
    const raw = await fs.readFile(LOCAL_FILE, "utf8");
    return JSON.parse(raw) as LocalDb;
  } catch {
    return { leagues: [], events: [], memberships: [] };
  }
}

async function writeLocal(db: LocalDb) {
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  await fs.writeFile(LOCAL_FILE, JSON.stringify(db, null, 2), "utf8");
}

function useLocalStore() {
  return !isSupabaseConfigured();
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
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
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

function filterLeagues(
  leagues: StoredLeague[],
  filters?: LeagueListFilters
) {
  let list = leagues;
  if (filters?.status && filters.status !== "all") {
    list = list.filter((l) => l.status === filters.status);
  }
  if (filters?.season && filters.season !== "all") {
    list = list.filter((l) => l.season_year === filters.season);
  }
  if (filters?.query?.trim()) {
    const q = filters.query.trim().toLowerCase();
    list = list.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q)
    );
  }
  return list.sort(
    (a, b) =>
      b.season_year - a.season_year ||
      a.name.localeCompare(b.name) ||
      b.updated_at.localeCompare(a.updated_at)
  );
}

export function isUsingLocalLeagueStore() {
  return useLocalStore();
}

export async function listLeaguesForManager(
  session: ManagerSession,
  filters?: LeagueListFilters
): Promise<League[]> {
  if (useLocalStore()) {
    const db = await readLocal();
    const mine = db.leagues.filter((l) => canAccessLeague(l, session));
    const filtered = filterLeagues(mine, filters);
    return filtered.map((league) => {
      const registered_players = db.memberships.filter(
        (m) => m.league_id === league.id
      ).length;
      const events = db.events
        .filter((e) => e.league_id === league.id)
        .sort((a, b) => a.week_number - b.week_number);
      return { ...league, registered_players, events };
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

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
    canAccessLeague(row as { course_name: string; manager_id: string }, session)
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
      ...mapLeagueRow(row as Record<string, unknown>, membershipCounts.get(id) ?? 0),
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

  if (useLocalStore()) {
    const db = await readLocal();
    for (const m of db.memberships) {
      if (leagues.some((l) => l.id === m.league_id)) {
        uniquePlayers.add(m.player_id);
      }
    }
  } else {
    const supabase = getSupabaseAdmin();
    const ids = leagues.map((l) => l.id);
    if (supabase && ids.length > 0) {
      const { data } = await supabase
        .from("league_memberships")
        .select("player_id, league_id")
        .in("league_id", ids);
      for (const m of data ?? []) uniquePlayers.add(String(m.player_id));
    }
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
  const leagues = await listLeaguesForManager(session);
  return leagues.find((l) => l.id === leagueId) ?? null;
}

export async function createLeagueForManager(
  session: ManagerSession,
  input: LeagueInput
): Promise<League> {
  const now = new Date().toISOString();
  const status = resolveStatus(input);
  const end_date =
    input.end_date ??
    computeEndDateFromWeeks(
      input.start_date,
      input.recurring_day,
      input.scheduled_weeks
    );

  if (useLocalStore()) {
    const db = await readLocal();
    const id = randomUUID();
    const league = {
      id,
      created_at: now,
      updated_at: now,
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
      archived_at: null as string | null,
    };
    const events = buildEventsFromInput(id, input, now);
    db.leagues.push(league);
    db.events.push(...events);
    await writeLocal(db);
    return { ...league, registered_players: 0, events };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");

  const { data: leagueRow, error } = await supabase
    .from("leagues")
    .insert({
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
    })
    .select("*")
    .single();

  if (error || !leagueRow) {
    console.error("createLeague:", error);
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
    }))
  );

  if (eventError) {
    console.error("createLeague events:", eventError);
    await supabase.from("leagues").delete().eq("id", leagueRow.id);
    throw new Error("Could not create the league schedule.");
  }

  return {
    ...mapLeagueRow(leagueRow as Record<string, unknown>, 0),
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
    throw new Error("Archived leagues cannot be edited. Duplicate to reuse settings.");
  }

  const now = new Date().toISOString();
  const status =
    existing.status === "completed"
      ? "completed"
      : resolveStatus(input);
  const end_date =
    input.end_date ??
    computeEndDateFromWeeks(
      input.start_date,
      input.recurring_day,
      input.scheduled_weeks
    );

  if (useLocalStore()) {
    const db = await readLocal();
    const idx = db.leagues.findIndex((l) => l.id === leagueId);
    if (idx < 0 || !canAccessLeague(db.leagues[idx], session)) {
      throw new Error("League not found.");
    }
    db.leagues[idx] = {
      ...db.leagues[idx],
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
      updated_at: now,
    };

    // Preserve completed/cancelled history; rebuild only open future weeks.
    const preserved = db.events.filter(
      (e) =>
        e.league_id === leagueId &&
        (e.status === "completed" || e.status === "cancelled")
    );
    const preservedIds = new Set(preserved.map((e) => e.id));
    const maxPreservedWeek = preserved.reduce(
      (max, e) => Math.max(max, e.week_number),
      0
    );
    db.events = db.events.filter(
      (e) => e.league_id !== leagueId || preservedIds.has(e.id)
    );

    const fresh = buildEventsFromInput(leagueId, input, now).filter(
      (e) => e.week_number > maxPreservedWeek
    );
    db.events.push(...fresh);
    await writeLocal(db);
    const league = await getLeagueForManager(session, leagueId);
    if (!league) throw new Error("League not found after update.");
    return league;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");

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
  };

  return createLeagueForManager(session, input);
}

export async function archiveLeagueForManager(
  session: ManagerSession,
  leagueId: string
): Promise<void> {
  const existing = await getLeagueForManager(session, leagueId);
  if (!existing) throw new Error("League not found.");
  const now = new Date().toISOString();

  if (useLocalStore()) {
    const db = await readLocal();
    const idx = db.leagues.findIndex((l) => l.id === leagueId);
    if (idx < 0 || !canAccessLeague(db.leagues[idx], session)) {
      throw new Error("League not found.");
    }
    db.leagues[idx] = {
      ...db.leagues[idx],
      status: "archived",
      archived_at: now,
      updated_at: now,
    };
    await writeLocal(db);
    return;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");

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
  }>
): Promise<LeagueEvent> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("Schedule event not found.");

  // Do not wipe completed history via cancel of unrelated fields — allow status changes.
  const now = new Date().toISOString();
  const next: LeagueEvent = {
    ...event,
    event_date: patch.event_date ?? event.event_date,
    start_time: patch.start_time ?? event.start_time,
    holes: patch.holes ?? event.holes,
    status: patch.status ?? event.status,
    notes: patch.notes ?? event.notes,
    updated_at: now,
  };

  if (useLocalStore()) {
    const db = await readLocal();
    const idx = db.events.findIndex((e) => e.id === eventId);
    if (idx < 0) throw new Error("Schedule event not found.");
    db.events[idx] = next;
    await writeLocal(db);
    return next;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");

  const { data, error } = await supabase
    .from("league_events")
    .update({
      event_date: next.event_date,
      start_time: next.start_time,
      holes: next.holes,
      status: next.status,
      notes: next.notes,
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
