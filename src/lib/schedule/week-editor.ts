/**
 * Manual weekly tee-sheet mutations: add/remove slots, assign partnerships,
 * generate a single week. Preserves scored-week protections and duplicate rules.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { addMinutesToTime } from "@/lib/leagues/tee-times";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { validateWeekSchedule } from "@/lib/schedule/duplicate-prevention";
import { generateSeasonMatchups } from "@/lib/schedule/round-robin";
import {
  ensureLeagueTeamNumbers,
  loadWeekSchedule,
} from "@/lib/schedule/store";
import type {
  LeagueTeamNumber,
  ScheduleMatchup,
} from "@/lib/schedule/types";
export { computeUnassignedGolferIds } from "@/lib/schedule/unassigned";

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

async function eventHasScores(
  eventId: string
): Promise<boolean> {
  const supabase = requireSupabase();
  const { count } = await supabase
    .from("league_scorecards")
    .select("id", { count: "exact", head: true })
    .eq("league_event_id", eventId);
  return Boolean(count && count > 0);
}

async function matchupHasProtectedScores(
  matchupId: string,
  eventId: string
): Promise<boolean> {
  const supabase = requireSupabase();
  const protectedStatus = new Set([
    "submitted",
    "needs_review",
    "returned",
    "reviewed",
    "approved",
    "locked",
  ]);

  const { data: parts } = await supabase
    .from("league_event_matchup_participants")
    .select("id, actual_golfer_id, original_golfer_id")
    .eq("matchup_id", matchupId);
  const partIds = (parts ?? []).map((p) => String(p.id));
  const golferIds = [
    ...new Set(
      (parts ?? [])
        .flatMap((p) => [p.actual_golfer_id, p.original_golfer_id])
        .filter((id): id is string => Boolean(id))
        .map(String)
    ),
  ];

  if (golferIds.length > 0) {
    const { data: cards } = await supabase
      .from("league_scorecards")
      .select("id, status")
      .eq("league_event_id", eventId)
      .in("golfer_id", golferIds)
      .limit(40);
    if ((cards ?? []).some((c) => protectedStatus.has(String(c.status)))) {
      return true;
    }
  }

  if (partIds.length === 0) return false;

  const { count: guestRounds } = await supabase
    .from("guest_golf_rounds")
    .select("id", { count: "exact", head: true })
    .in("matchup_participant_id", partIds);
  if (guestRounds && guestRounds > 0) return true;

  const { count: pairingLinks } = await supabase
    .from("league_pairing_players")
    .select("id", { count: "exact", head: true })
    .in("matchup_participant_id", partIds);
  return Boolean(pairingLinks && pairingLinks > 0);
}

function suggestNextTeeTime(
  matchups: ScheduleMatchup[],
  firstTee: string,
  interval: number
): string {
  if (matchups.length === 0) return firstTee.slice(0, 5);
  const sorted = [...matchups].sort((a, b) => a.slot_index - b.slot_index);
  const last = sorted[sorted.length - 1];
  const base = (last.tee_time ?? firstTee).slice(0, 5);
  return addMinutesToTime(base, interval);
}

export async function addEmptyTeeTimeSlot(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  /** Insert after this slot_index (1-based). Omit to append. */
  afterSlotIndex?: number | null;
  teeTime?: string | null;
  confirmPublishedResync?: boolean;
}): Promise<{ ok: true; matchupId: string } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "League week not found." };

  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );
  const interval =
    event.tee_interval_minutes ?? league.tee_interval_minutes ?? 7;
  const firstTee = (
    event.first_tee_time ||
    event.start_time ||
    "17:00"
  ).slice(0, 5);

  const sorted = [...week.matchups].sort(
    (a, b) => a.slot_index - b.slot_index
  );
  const after =
    options.afterSlotIndex == null
      ? sorted.length
        ? sorted[sorted.length - 1].slot_index
        : 0
      : options.afterSlotIndex;

  const teeTime =
    options.teeTime?.slice(0, 5) ||
    suggestNextTeeTime(
      sorted.filter((m) => m.slot_index <= after),
      firstTee,
      interval
    );

  const supabase = requireSupabase();
  // Shift later slots up by 1 to make room when inserting mid-list.
  const toShift = sorted.filter((m) => m.slot_index > after);
  for (const m of [...toShift].sort((a, b) => b.slot_index - a.slot_index)) {
    const { error } = await supabase
      .from("league_event_matchups")
      .update({
        slot_index: m.slot_index + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", m.id)
      .eq("league_event_id", options.eventId);
    if (error) {
      console.error("addEmptyTeeTimeSlot shift:", error);
      return { ok: false, message: "Could not insert tee time." };
    }
  }

  const matchupId = randomUUID();
  const { error } = await supabase.from("league_event_matchups").insert({
    id: matchupId,
    league_id: options.leagueId,
    league_event_id: options.eventId,
    session_index: 0,
    slot_index: after + 1,
    tee_time: teeTime,
    partnership_a_id: null,
    partnership_b_id: null,
    is_bye: false,
    label: null,
  });
  if (error) {
    console.error("addEmptyTeeTimeSlot:", error);
    return {
      ok: false,
      message:
        error.code === "23505"
          ? "Tee time slot conflict — refresh and try again."
          : "Could not add tee time.",
    };
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  const sync = await syncPairingsAfterScheduleChange({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!sync.ok) {
    return {
      ok: false,
      message: sync.message,
    };
  }
  return { ok: true, matchupId };
}

export async function removeTeeTimeSlot(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchupId: string;
  mode: "keep" | "shift";
  intervalMinutes?: number;
  confirmPublishedResync?: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "League week not found." };

  if (await matchupHasProtectedScores(options.matchupId, options.eventId)) {
    return {
      ok: false,
      message:
        "This tee time has protected scorecards or historical competition records. Use the audited correction workflow instead of removing it.",
    };
  }

  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );
  const target = week.matchups.find((m) => m.id === options.matchupId);
  if (!target) return { ok: false, message: "Tee time not found." };

  const supabase = requireSupabase();
  const { error: delErr } = await supabase
    .from("league_event_matchups")
    .delete()
    .eq("id", options.matchupId)
    .eq("league_event_id", options.eventId)
    .eq("league_id", options.leagueId);
  if (delErr) {
    console.error("removeTeeTimeSlot:", delErr);
    return { ok: false, message: "Could not remove tee time." };
  }

  const remaining = week.matchups
    .filter((m) => m.id !== options.matchupId)
    .sort((a, b) => a.slot_index - b.slot_index);

  if (options.mode === "shift") {
    const interval =
      options.intervalMinutes ??
      event.tee_interval_minutes ??
      league.tee_interval_minutes ??
      7;
    // Preserve intentional session breaks: cascade only within the same session.
    const bySession = new Map<number, typeof remaining>();
    for (const m of remaining) {
      const list = bySession.get(m.session_index) ?? [];
      list.push(m);
      bySession.set(m.session_index, list);
    }
    let nextSlot = 1;
    const sessions = [...bySession.keys()].sort((a, b) => a - b);
    for (const session of sessions) {
      const slots = (bySession.get(session) ?? []).sort(
        (a, b) => a.slot_index - b.slot_index
      );
      const anchor = (
        slots[0]?.tee_time ||
        event.first_tee_time ||
        event.start_time ||
        "17:00"
      ).slice(0, 5);
      for (let i = 0; i < slots.length; i += 1) {
        const m = slots[i];
        const time =
          session === target.session_index
            ? addMinutesToTime(anchor, i * interval)
            : (m.tee_time ?? anchor).slice(0, 5);
        const { error } = await supabase
          .from("league_event_matchups")
          .update({
            slot_index: nextSlot,
            tee_time: time,
            updated_at: new Date().toISOString(),
          })
          .eq("id", m.id);
        if (error) {
          console.error("removeTeeTimeSlot shift update:", error);
          return {
            ok: false,
            message:
              "Removed tee time but could not shift remaining times.",
          };
        }
        nextSlot += 1;
      }
    }
  } else {
    for (let i = 0; i < remaining.length; i += 1) {
      const m = remaining[i];
      if (m.slot_index === i + 1) continue;
      await supabase
        .from("league_event_matchups")
        .update({
          slot_index: i + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", m.id);
    }
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  const sync = await syncPairingsAfterScheduleChange({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!sync.ok) return { ok: false, message: sync.message };
  return { ok: true };
}

export async function assignPartnershipToMatchupSide(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchupId: string;
  side: "a" | "b";
  partnershipId: string | null;
  confirmPublishedResync?: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const teams = await ensureLeagueTeamNumbers(
    options.session,
    options.leagueId
  );
  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );
  const matchup = week.matchups.find((m) => m.id === options.matchupId);
  if (!matchup) return { ok: false, message: "Tee time not found." };

  if (options.partnershipId) {
    const already = week.matchups.some(
      (m) =>
        m.id !== options.matchupId &&
        (m.partnership_a_id === options.partnershipId ||
          m.partnership_b_id === options.partnershipId)
    );
    if (already) {
      return {
        ok: false,
        message:
          "That partnership is already assigned to another tee time this week.",
      };
    }
    const otherSide =
      options.side === "a"
        ? matchup.partnership_b_id
        : matchup.partnership_a_id;
    if (otherSide && otherSide === options.partnershipId) {
      return {
        ok: false,
        message: "A partnership cannot compete against itself.",
      };
    }
  }

  const team = options.partnershipId
    ? teams.find((t) => t.partnership_id === options.partnershipId)
    : null;
  if (options.partnershipId && !team) {
    return { ok: false, message: "Partnership is not available for this league." };
  }

  // Build draft for validation
  const nextMatchups = week.matchups.map((m) => {
    if (m.id !== options.matchupId) return m;
    const partnership_a_id =
      options.side === "a" ? options.partnershipId : m.partnership_a_id;
    const partnership_b_id =
      options.side === "b" ? options.partnershipId : m.partnership_b_id;
    const otherParticipants = m.participants.filter(
      (p) => p.side !== options.side
    );
    const newParts = team
      ? team.members.map((member) => ({
          id: randomUUID(),
          matchup_id: m.id,
          league_event_id: options.eventId,
          side: options.side,
          partnership_id: team.partnership_id,
          original_golfer_id: member.id,
          actual_golfer_id: member.id,
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: member.first_name,
          last_name: member.last_name,
        }))
      : [];
    return {
      ...m,
      partnership_a_id,
      partnership_b_id,
      is_bye: Boolean(partnership_a_id && !partnership_b_id),
      participants: [...otherParticipants, ...newParts],
    };
  });

  const conflicts = validateWeekSchedule(
    nextMatchups.map((m) => ({
      id: m.id,
      teeTime: m.tee_time ?? "",
      partnershipAId: m.partnership_a_id,
      partnershipBId: m.partnership_b_id,
      isBye: m.is_bye,
      capacity: league.default_group_size,
      participants: m.participants.map((p) => ({
        golferId: p.actual_golfer_id,
        guestId: p.guest_golfer_id,
        partnershipId: p.partnership_id,
        matchupId: m.id,
        side: p.side,
        isSubstitute: p.is_substitute,
        replacesGolferId: p.replaced_golfer_id,
        teeTime: m.tee_time,
      })),
    }))
  );
  if (conflicts.length > 0) {
    return { ok: false, message: conflicts[0].message };
  }

  const supabase = requireSupabase();
  // Delete existing side participants
  await supabase
    .from("league_event_matchup_participants")
    .delete()
    .eq("matchup_id", options.matchupId)
    .eq("side", options.side);

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (options.side === "a") patch.partnership_a_id = options.partnershipId;
  else patch.partnership_b_id = options.partnershipId;

  const updated = nextMatchups.find((m) => m.id === options.matchupId)!;
  patch.is_bye = updated.is_bye;
  const teamA = teams.find((t) => t.partnership_id === updated.partnership_a_id);
  const teamB = teams.find((t) => t.partnership_id === updated.partnership_b_id);
  patch.label =
    updated.partnership_a_id && !updated.partnership_b_id
      ? `${teamA?.team_number ?? "?"}-BYE`
      : updated.partnership_a_id && updated.partnership_b_id
        ? `${teamA?.team_number}-${teamB?.team_number}`
        : null;

  const { error: updErr } = await supabase
    .from("league_event_matchups")
    .update(patch)
    .eq("id", options.matchupId)
    .eq("league_event_id", options.eventId);
  if (updErr) {
    console.error("assignPartnership update:", updErr);
    return { ok: false, message: "Could not update matchup." };
  }

  if (team) {
    const rows = team.members.map((member) => ({
      id: randomUUID(),
      matchup_id: options.matchupId,
      league_event_id: options.eventId,
      side: options.side,
      partnership_id: team.partnership_id,
      original_golfer_id: member.id,
      actual_golfer_id: member.id,
      guest_golfer_id: null,
      is_substitute: false,
      replaced_golfer_id: null,
      handicap_snapshot: null,
      display_first_name: member.first_name,
      display_last_name: member.last_name,
    }));
    const { error: insErr } = await supabase
      .from("league_event_matchup_participants")
      .insert(rows);
    if (insErr) {
      console.error("assignPartnership insert:", insErr);
      return {
        ok: false,
        message:
          insErr.code === "23505"
            ? "A golfer in that partnership is already assigned this week."
            : "Could not assign partnership golfers.",
      };
    }
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  const sync = await syncPairingsAfterScheduleChange({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!sync.ok) return { ok: false, message: sync.message };
  return { ok: true };
}

export async function generateAndSaveWeekSchedule(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  confirmAffectsScores?: boolean;
  confirmPublishedResync?: boolean;
}): Promise<{ ok: true; matchupsWritten: number } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const events = [...(league.events ?? [])].sort(
    (a, b) => a.week_number - b.week_number
  );
  const eventIndex = events.findIndex((e) => e.id === options.eventId);
  if (eventIndex < 0) return { ok: false, message: "League week not found." };
  const event = events[eventIndex];

  if ((await eventHasScores(event.id)) && !options.confirmAffectsScores) {
    return {
      ok: false,
      message:
        "This week already has scores. Confirm before regenerating the schedule for a scored week.",
    };
  }

  const teams = await ensureLeagueTeamNumbers(
    options.session,
    options.leagueId
  );
  if (teams.length < 2) {
    return {
      ok: false,
      message:
        "Select at least two clubhouse partnerships for this league before generating a schedule.",
    };
  }

  const { matchups } = generateSeasonMatchups({
    partnershipIds: teams.map((t) => t.partnership_id),
    weekCount: events.length,
    groupCapacity: league.default_group_size,
    playersPerPartnership: league.players_per_team ?? 2,
  });
  const weekMatchups = matchups.filter((m) => m.weekIndex === eventIndex);
  const interval =
    event.tee_interval_minutes ?? league.tee_interval_minutes ?? 7;
  const firstTee = (
    event.first_tee_time ||
    event.start_time ||
    "17:00"
  ).slice(0, 5);
  const teamByPartnership = new Map(
    teams.map((t) => [t.partnership_id, t] as const)
  );

  const supabase = requireSupabase();
  await supabase
    .from("league_event_matchups")
    .delete()
    .eq("league_event_id", event.id);

  const rows: Array<Record<string, unknown>> = [];
  const participantRows: Array<Record<string, unknown>> = [];
  for (const m of weekMatchups) {
    const matchupId = randomUUID();
    const teeTime = addMinutesToTime(firstTee, m.teeSlotIndex * interval);
    const teamA = teamByPartnership.get(m.partnershipAId);
    const teamB = m.partnershipBId
      ? teamByPartnership.get(m.partnershipBId)
      : null;
    const label =
      m.isBye || !teamB
        ? `${teamA?.team_number ?? "?"}-BYE`
        : `${teamA?.team_number}-${teamB.team_number}`;
    rows.push({
      id: matchupId,
      league_id: options.leagueId,
      league_event_id: event.id,
      session_index: 0,
      slot_index: m.teeSlotIndex + 1,
      tee_time: teeTime,
      partnership_a_id: m.partnershipAId,
      partnership_b_id: m.partnershipBId,
      is_bye: m.isBye,
      label,
    });
    const pushMembers = (
      team: LeagueTeamNumber | undefined,
      side: "a" | "b",
      partnershipId: string
    ) => {
      if (!team) return;
      for (const member of team.members) {
        participantRows.push({
          id: randomUUID(),
          matchup_id: matchupId,
          league_event_id: event.id,
          side,
          partnership_id: partnershipId,
          original_golfer_id: member.id,
          actual_golfer_id: member.id,
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          display_first_name: member.first_name,
          display_last_name: member.last_name,
        });
      }
    };
    pushMembers(teamA, "a", m.partnershipAId);
    if (teamB && m.partnershipBId) {
      pushMembers(teamB, "b", m.partnershipBId);
    }
  }

  if (rows.length) {
    const { error } = await supabase.from("league_event_matchups").insert(rows);
    if (error) {
      console.error("generate week matchups:", error);
      return { ok: false, message: "Could not save generated week schedule." };
    }
  }
  if (participantRows.length) {
    const { error } = await supabase
      .from("league_event_matchup_participants")
      .insert(participantRows);
    if (error) {
      console.error("generate week participants:", error);
      return {
        ok: false,
        message:
          error.code === "23505"
            ? "Duplicate golfer assignment blocked while saving the schedule."
            : "Could not save schedule participants.",
      };
    }
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  const sync = await syncPairingsAfterScheduleChange({
    session: options.session,
    leagueId: options.leagueId,
    eventId: event.id,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!sync.ok) return { ok: false, message: sync.message };

  return { ok: true, matchupsWritten: rows.length };
}

export async function listWeekAssignableTeams(
  session: ManagerSession,
  leagueId: string
): Promise<LeagueTeamNumber[]> {
  return ensureLeagueTeamNumbers(session, leagueId);
}

/**
 * Assign a single enrolled golfer to a matchup side without creating or
 * altering permanent partnerships. Refuses if the side already has a
 * partnership (clear the partnership first) or the golfer is already assigned.
 */
export async function assignIndividualGolferToMatchupSide(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchupId: string;
  side: "a" | "b";
  golferId: string;
  firstName: string;
  lastName: string;
  confirmPublishedResync?: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };

  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );
  const matchup = week.matchups.find((m) => m.id === options.matchupId);
  if (!matchup) return { ok: false, message: "Tee time not found." };

  const sidePartnership =
    options.side === "a" ? matchup.partnership_a_id : matchup.partnership_b_id;
  if (sidePartnership) {
    return {
      ok: false,
      message:
        "This side already has a partnership. Clear the partnership first — individual selection will not silently split it.",
    };
  }

  const already = week.matchups.some((m) =>
    m.participants.some((p) => p.actual_golfer_id === options.golferId)
  );
  if (already) {
    return {
      ok: false,
      message: "That golfer is already assigned to a tee time this week.",
    };
  }

  const sideCount = matchup.participants.filter(
    (p) => p.side === options.side
  ).length;
  const perSideCap = Math.max(
    1,
    Math.floor((league.default_group_size || 4) / 2)
  );
  if (sideCount >= perSideCap) {
    return {
      ok: false,
      message: `This side already has ${sideCount} golfer(s) (capacity ${perSideCap}).`,
    };
  }

  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_event_matchup_participants")
    .insert({
      id: randomUUID(),
      matchup_id: options.matchupId,
      league_event_id: options.eventId,
      side: options.side,
      partnership_id: null,
      original_golfer_id: options.golferId,
      actual_golfer_id: options.golferId,
      guest_golfer_id: null,
      is_substitute: false,
      replaced_golfer_id: null,
      handicap_snapshot: null,
      display_first_name: options.firstName,
      display_last_name: options.lastName,
    });
  if (error) {
    console.error("assignIndividualGolfer:", error);
    return {
      ok: false,
      message:
        error.code === "23505"
          ? "That golfer is already assigned this week."
          : "Could not assign golfer.",
    };
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  const sync = await syncPairingsAfterScheduleChange({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!sync.ok) return { ok: false, message: sync.message };
  return { ok: true };
}

/** Remove all participants on a matchup side (returns them to unassigned). */
export async function clearMatchupSide(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchupId: string;
  side: "a" | "b";
  confirmPublishedResync?: boolean;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };

  const supabase = requireSupabase();
  await supabase
    .from("league_event_matchup_participants")
    .delete()
    .eq("matchup_id", options.matchupId)
    .eq("side", options.side);

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    is_bye: false,
    label: null,
  };
  if (options.side === "a") patch.partnership_a_id = null;
  else patch.partnership_b_id = null;

  const { error } = await supabase
    .from("league_event_matchups")
    .update(patch)
    .eq("id", options.matchupId)
    .eq("league_event_id", options.eventId);
  if (error) {
    console.error("clearMatchupSide:", error);
    return { ok: false, message: "Could not clear assignment." };
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  const sync = await syncPairingsAfterScheduleChange({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!sync.ok) return { ok: false, message: sync.message };
  return { ok: true };
}
