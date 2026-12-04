import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import {
  addMinutesToTime,
  buildTeeTimeSchedule,
  calculateGroupCount,
} from "@/lib/leagues/tee-times";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type {
  League,
  LeagueEvent,
  LeaguePairing,
  LeaguePairingPlayer,
  PairingStatus,
} from "@/lib/leagues/types";

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");
  return supabase;
}

function mapPlayer(row: Record<string, unknown>): LeaguePairingPlayer {
  return {
    id: String(row.id),
    pairing_id: String(row.pairing_id),
    league_event_id: String(row.league_event_id),
    player_id: row.player_id ? String(row.player_id) : null,
    team_slot:
      row.team_slot === null || row.team_slot === undefined
        ? null
        : Number(row.team_slot),
    display_name: row.display_name ? String(row.display_name) : null,
  };
}

function mapPairing(
  row: Record<string, unknown>,
  players: LeaguePairingPlayer[]
): LeaguePairing {
  return {
    id: String(row.id),
    league_event_id: String(row.league_event_id),
    group_number: Number(row.group_number),
    starting_hole:
      row.starting_hole === null || row.starting_hole === undefined
        ? null
        : Number(row.starting_hole),
    tee_time: row.tee_time ? String(row.tee_time) : null,
    published_at: row.published_at ? String(row.published_at) : null,
    status: (row.status as PairingStatus) || "draft",
    label: row.label ? String(row.label) : null,
    updated_at: String(row.updated_at ?? row.created_at),
    created_at: String(row.created_at),
    players,
  };
}

export async function listPairingsForEvent(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<{ league: League; event: LeagueEvent; pairings: LeaguePairing[] }> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("League night not found.");

  const supabase = requireSupabase();
  const { data: pairingRows, error } = await supabase
    .from("league_pairings")
    .select("*")
    .eq("league_event_id", eventId)
    .order("group_number", { ascending: true });
  if (error) {
    console.error("listPairingsForEvent:", error);
    throw new Error("Could not load pairings.");
  }

  const pairingIds = (pairingRows ?? []).map((p) => p.id as string);
  const playersByPairing = new Map<string, LeaguePairingPlayer[]>();
  if (pairingIds.length > 0) {
    const { data: playerRows } = await supabase
      .from("league_pairing_players")
      .select("*")
      .in("pairing_id", pairingIds);
    for (const row of playerRows ?? []) {
      const mapped = mapPlayer(row as Record<string, unknown>);
      const list = playersByPairing.get(mapped.pairing_id) ?? [];
      list.push(mapped);
      playersByPairing.set(mapped.pairing_id, list);
    }
  }

  const pairings = (pairingRows ?? []).map((row) =>
    mapPairing(
      row as Record<string, unknown>,
      playersByPairing.get(String(row.id)) ?? []
    )
  );

  return { league, event, pairings };
}

export async function generatePairingsForEvent(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  options?: {
    firstTeeTime?: string;
    intervalMinutes?: number;
    groupCount?: number;
    overwrite?: boolean;
  }
): Promise<LeaguePairing[]> {
  const { league, event, pairings } = await listPairingsForEvent(
    session,
    leagueId,
    eventId
  );
  const supabase = requireSupabase();

  if (pairings.length > 0 && !options?.overwrite) {
    throw new Error(
      "Pairings already exist for this night. Confirm regenerate to overwrite."
    );
  }

  if (options?.overwrite && pairings.length > 0) {
    const ids = pairings.map((p) => p.id);
    await supabase.from("league_pairing_players").delete().in("pairing_id", ids);
    await supabase.from("league_pairings").delete().eq("league_event_id", eventId);
  }

  const firstTeeTime =
    options?.firstTeeTime ||
    event.first_tee_time ||
    event.start_time ||
    league.default_start_time;
  const intervalMinutes =
    options?.intervalMinutes ||
    event.tee_interval_minutes ||
    league.tee_interval_minutes ||
    7;
  const groupCount =
    options?.groupCount ||
    event.groups_count_override ||
    calculateGroupCount({
      participatingGolfers:
        event.participating_golfers || league.registered_players,
      competitionType: league.competition_type,
      defaultGroupSize: league.default_group_size,
      playersPerTeam: league.players_per_team,
      groupsOverride: league.groups_count_override,
    });

  const slots = buildTeeTimeSchedule({
    firstTeeTime,
    intervalMinutes,
    groupCount,
    competitionType: league.competition_type,
    playersPerTeam: league.players_per_team,
    defaultGroupSize: league.default_group_size,
    startStyle: league.start_style,
    startingHole: league.starting_hole,
  });

  const now = new Date().toISOString();
  const rows = slots.map((slot) => ({
    id: randomUUID(),
    league_event_id: eventId,
    group_number: slot.groupNumber,
    starting_hole:
      league.start_style === "shotgun"
        ? ((league.starting_hole - 1 + slot.groupNumber - 1) % 18) + 1
        : league.starting_hole,
    tee_time: slot.teeTime,
    status: "draft" as const,
    label: slot.label,
    published_at: null,
    created_at: now,
    updated_at: now,
  }));

  const { error } = await supabase.from("league_pairings").insert(rows);
  if (error) {
    console.error("generatePairingsForEvent:", error);
    throw new Error("Could not generate pairings.");
  }

  await supabase
    .from("league_events")
    .update({
      first_tee_time: firstTeeTime,
      tee_interval_minutes: intervalMinutes,
      groups_count_override: groupCount,
      updated_at: now,
    })
    .eq("id", eventId)
    .eq("league_id", leagueId);

  const refreshed = await listPairingsForEvent(session, leagueId, eventId);
  return refreshed.pairings;
}

export async function updatePairingGroup(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  pairingId: string,
  patch: Partial<{
    tee_time: string;
    starting_hole: number | null;
    label: string | null;
    group_number: number;
  }>
): Promise<void> {
  await listPairingsForEvent(session, leagueId, eventId);
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_pairings")
    .update({
      ...patch,
      updated_at: new Date().toISOString(),
    })
    .eq("id", pairingId)
    .eq("league_event_id", eventId);
  if (error) {
    console.error("updatePairingGroup:", error);
    throw new Error("Could not update the group.");
  }
}

export async function addPairingGroup(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<void> {
  const { league, event, pairings } = await listPairingsForEvent(
    session,
    leagueId,
    eventId
  );
  const nextNumber =
    pairings.reduce((max, p) => Math.max(max, p.group_number), 0) + 1;
  const last = pairings[pairings.length - 1];
  const interval =
    event.tee_interval_minutes || league.tee_interval_minutes || 7;
  let teeTime =
    last?.tee_time ||
    event.first_tee_time ||
    event.start_time ||
    league.default_start_time;
  if (league.start_style === "tee_times" && last?.tee_time) {
    teeTime = addMinutesToTime(last.tee_time, interval);
  }

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error } = await supabase.from("league_pairings").insert({
    id: randomUUID(),
    league_event_id: eventId,
    group_number: nextNumber,
    starting_hole: league.starting_hole,
    tee_time: teeTime,
    status: "draft",
    label: `Group ${nextNumber}`,
    published_at: null,
    created_at: now,
    updated_at: now,
  });
  if (error) {
    console.error("addPairingGroup:", error);
    throw new Error("Could not add a group.");
  }
}

export async function removePairingGroup(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  pairingId: string
): Promise<void> {
  await listPairingsForEvent(session, leagueId, eventId);
  const supabase = requireSupabase();
  await supabase.from("league_pairing_players").delete().eq("pairing_id", pairingId);
  const { error } = await supabase
    .from("league_pairings")
    .delete()
    .eq("id", pairingId)
    .eq("league_event_id", eventId);
  if (error) {
    console.error("removePairingGroup:", error);
    throw new Error("Could not remove the group.");
  }
}

/**
 * Assign a clubhouse/league member placeholder to a group.
 * Permanent golfer accounts are not fully wired yet — stores optional
 * display_name / player_id when available. Enforces one player per event.
 */
export async function assignPlayerToPairing(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  pairingId: string,
  assignment: {
    player_id?: string | null;
    display_name?: string | null;
    team_slot?: number | null;
  }
): Promise<void> {
  await listPairingsForEvent(session, leagueId, eventId);
  const supabase = requireSupabase();

  if (assignment.player_id) {
    const { data: existing } = await supabase
      .from("league_pairing_players")
      .select("id, pairing_id")
      .eq("league_event_id", eventId)
      .eq("player_id", assignment.player_id)
      .maybeSingle();
    if (existing && existing.pairing_id !== pairingId) {
      throw new Error(
        "That golfer is already assigned to another group for this night."
      );
    }
  }

  const { error } = await supabase.from("league_pairing_players").insert({
    id: randomUUID(),
    pairing_id: pairingId,
    league_event_id: eventId,
    player_id: assignment.player_id ?? null,
    display_name: assignment.display_name ?? null,
    team_slot: assignment.team_slot ?? null,
  });
  if (error) {
    console.error("assignPlayerToPairing:", error);
    if (error.code === "23505") {
      throw new Error(
        "That golfer is already assigned to a group for this night."
      );
    }
    throw new Error("Could not assign the golfer.");
  }
}

export async function removePlayerFromPairing(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  playerRowId: string
): Promise<void> {
  await listPairingsForEvent(session, leagueId, eventId);
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_pairing_players")
    .delete()
    .eq("id", playerRowId)
    .eq("league_event_id", eventId);
  if (error) {
    console.error("removePlayerFromPairing:", error);
    throw new Error("Could not remove the golfer from the group.");
  }
}

export async function setPairingsPublishState(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  publish: boolean
): Promise<void> {
  await listPairingsForEvent(session, leagueId, eventId);
  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("league_pairings")
    .update({
      status: publish ? "published" : "draft",
      published_at: publish ? now : null,
      updated_at: now,
    })
    .eq("league_event_id", eventId);
  if (error) {
    console.error("setPairingsPublishState:", error);
    throw new Error(
      publish
        ? "Could not publish pairings."
        : "Could not save pairings as draft."
    );
  }

  if (publish) {
    try {
      const { resolveClubhouseForManager } = await import(
        "@/lib/clubhouse/resolve"
      );
      const { recordClubhouseActivity } = await import(
        "@/lib/clubhouse/activity"
      );
      const clubhouse = await resolveClubhouseForManager(session);
      if (clubhouse) {
        await recordClubhouseActivity(clubhouse.id, {
          activityType: "pairings_updated",
          title: "Pairings published",
          summary: "League night pairings are ready for golfers",
          href: `/dashboard/leagues/${leagueId}/events/${eventId}/pairings`,
          leagueId,
          relatedEventId: eventId,
          managerId: session.id,
        });
      }
    } catch (activityError) {
      console.error("setPairingsPublishState activity:", activityError);
    }
  }
}

/**
 * Future mobile scoring authorization helper.
 * Only golfers in the same published group may enter scores for each other.
 * Permanent golfer auth is not implemented yet — this encodes the rule.
 */
export function canEnterScoresForGroupMate(options: {
  pairingPublished: boolean;
  scorerPlayerId: string;
  targetPlayerId: string;
  groupPlayerIds: string[];
}): boolean {
  if (!options.pairingPublished) return false;
  if (!options.groupPlayerIds.includes(options.scorerPlayerId)) return false;
  if (!options.groupPlayerIds.includes(options.targetPlayerId)) return false;
  return true;
}
