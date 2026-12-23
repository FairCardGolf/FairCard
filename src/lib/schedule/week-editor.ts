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
import { applyWeekScheduleRevision } from "@/lib/schedule/atomic-week";
import {
  golferEnrollmentIssue,
  leagueScheduleEnrollmentIssue,
  partnershipEnrollmentIssue,
  type LeagueEnrollmentIssue,
} from "@/lib/schedule/enrollment";

type ScheduleMutationResult =
  | { ok: true }
  | { ok: false; message: string; enrollment?: LeagueEnrollmentIssue };

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

function mapAtomicFailure(result: {
  ok: false;
  message: string;
  enrollment?: LeagueEnrollmentIssue;
}): { ok: false; message: string; enrollment?: LeagueEnrollmentIssue } {
  return {
    ok: false,
    message: result.message,
    enrollment: result.enrollment,
  };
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
  divisionId?: string | null;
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

  const matchupId = randomUUID();
  const nextMatchups: ScheduleMatchup[] = sorted.map((m) =>
    m.slot_index > after
      ? { ...m, slot_index: m.slot_index + 1 }
      : m
  );
  nextMatchups.push({
    id: matchupId,
    league_id: options.leagueId,
    league_event_id: options.eventId,
    pairing_id: null,
    session_index: 0,
    slot_index: after + 1,
    tee_time: teeTime,
    partnership_a_id: null,
    partnership_b_id: null,
    division_id: options.divisionId ?? null,
    team_a_id: null,
    team_b_id: null,
    is_bye: false,
    label: null,
    participants: [],
  });

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    expectedRevision: week.schedule_revision,
    // Full-week payload keeps other divisions intact without divisionScope.
    matchups: nextMatchups,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!applied.ok) return mapAtomicFailure(applied);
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

  const remaining = week.matchups
    .filter((m) => m.id !== options.matchupId)
    .sort((a, b) => a.slot_index - b.slot_index);

  let nextMatchups: ScheduleMatchup[] = remaining;
  if (options.mode === "shift") {
    const interval =
      options.intervalMinutes ??
      event.tee_interval_minutes ??
      league.tee_interval_minutes ??
      7;
    const bySession = new Map<number, typeof remaining>();
    for (const m of remaining) {
      const list = bySession.get(m.session_index) ?? [];
      list.push(m);
      bySession.set(m.session_index, list);
    }
    let nextSlot = 1;
    const rebuilt: ScheduleMatchup[] = [];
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
        rebuilt.push({ ...m, slot_index: nextSlot, tee_time: time });
        nextSlot += 1;
      }
    }
    nextMatchups = rebuilt;
  } else {
    nextMatchups = remaining.map((m, i) => ({ ...m, slot_index: i + 1 }));
  }

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    expectedRevision: week.schedule_revision,
    matchups: nextMatchups,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!applied.ok) return mapAtomicFailure(applied);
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
}): Promise<ScheduleMutationResult> {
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
    const assignedTeam = teams.find(
      (candidate) => candidate.partnership_id === options.partnershipId
    );
    if (assignedTeam) {
      const enrollment = await partnershipEnrollmentIssue(
        options.leagueId,
        assignedTeam.members
      );
      if (enrollment) {
        return { ok: false, message: enrollment.message, enrollment };
      }
    }
  }

  const team = options.partnershipId
    ? teams.find((t) => t.partnership_id === options.partnershipId)
    : null;
  if (options.partnershipId && !team) {
    return { ok: false, message: "Partnership is not available for this league." };
  }

  if (options.partnershipId && team && matchup.division_id) {
    const { getSupabaseAdmin } = await import("@/lib/supabase");
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const memberIds = team.members.map((m) => m.id);
      const { data: memberships } = await supabase
        .from("league_memberships")
        .select("golfer_id, division_id")
        .eq("league_id", options.leagueId)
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
            partnershipId: team.partnership_id,
            partnershipName: team.partnership_name || `#${team.team_number}`,
            memberGolferIds: memberIds,
          },
        ],
        memberships: mapped,
      });
      if (conflicts.length > 0) {
        return { ok: false, message: conflicts[0].message };
      }
      const eligible = partnershipEligibleForDivision({
        memberGolferIds: memberIds,
        memberships: mapped,
        divisionId: matchup.division_id,
      });
      if (!eligible.ok) return { ok: false, message: eligible.message };
    }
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

  const updated = nextMatchups.find((m) => m.id === options.matchupId)!;
  const teamA = teams.find((t) => t.partnership_id === updated.partnership_a_id);
  const teamB = teams.find((t) => t.partnership_id === updated.partnership_b_id);
  const labeled = nextMatchups.map((m) => {
    if (m.id !== options.matchupId) return m;
    return {
      ...m,
      label:
        m.partnership_a_id && !m.partnership_b_id
          ? `${teamA?.team_number ?? "?"}-BYE`
          : m.partnership_a_id && m.partnership_b_id
            ? `${teamA?.team_number}-${teamB?.team_number}`
            : null,
    };
  });

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    expectedRevision: week.schedule_revision,
    matchups: labeled,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!applied.ok) return mapAtomicFailure(applied);
  return { ok: true };
}

export async function generateAndSaveWeekSchedule(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  confirmAffectsScores?: boolean;
  confirmPublishedResync?: boolean;
  divisionId?: string | null;
}): Promise<
  | { ok: true; matchupsWritten: number }
  | {
      ok: false;
      message: string;
      teeLockConflicts?: import("@/lib/schedule/tee-time-locks").TeeLockConflict[];
      enrollment?: LeagueEnrollmentIssue;
    }
> {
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
    options.leagueId,
    { divisionId: options.divisionId }
  );
  if (teams.length < 2) {
    return {
      ok: false,
      message: options.divisionId
        ? "Select at least two partnerships in this division before generating a schedule."
        : "Select at least two clubhouse partnerships for this league before generating a schedule.",
    };
  }

  const enrollment = await leagueScheduleEnrollmentIssue(
    options.leagueId,
    teams
  );
  if (enrollment) {
    return { ok: false, message: enrollment.message, enrollment };
  }

  const { matchups } = generateSeasonMatchups({
    partnershipIds: teams.map((t) => t.partnership_id),
    weekCount: events.length,
    groupCapacity: league.default_group_size,
    playersPerPartnership: league.players_per_team ?? 2,
  });
  let weekMatchups = matchups.filter((m) => m.weekIndex === eventIndex);
  try {
    const { listTeeTimeLocks, applyTeeLocksToWeekMatchups } = await import(
      "@/lib/schedule/tee-time-locks"
    );
    const locks = await listTeeTimeLocks(
      options.session,
      options.leagueId,
      options.divisionId ?? null
    );
    if (locks.length > 0) {
      const partnershipToTeamId = new Map(
        teams
          .filter((t) => t.league_team_id)
          .map((t) => [t.partnership_id, t.league_team_id!] as const)
      );
      const locked = applyTeeLocksToWeekMatchups({
        matchups: weekMatchups,
        locks: locks.filter((l) => l.active),
        partnershipToTeamId,
        weekNumber: event.week_number,
        currentWeekNumber: event.week_number,
        weekDate: event.event_date ?? null,
        divisionId: options.divisionId ?? null,
      });
      const hard = locked.conflicts.filter(
        (c) =>
          c.code === "same_position" ||
          c.code === "incompatible_locks" ||
          c.code === "too_many_locks" ||
          c.code === "position_out_of_range"
      );
      if (hard.length > 0) {
        return {
          ok: false,
          message: hard[0].message,
          teeLockConflicts: hard,
        };
      }
      weekMatchups = locked.matchups;
    }
  } catch (err) {
    console.warn("tee time locks unavailable for week generate:", err);
  }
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

  const currentWeek = await loadWeekSchedule(
    options.session,
    options.leagueId,
    event.id
  );

  const nextMatchups: ScheduleMatchup[] = [];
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
    const participants: ScheduleMatchup["participants"] = [];
    const pushMembers = (
      team: LeagueTeamNumber | undefined,
      side: "a" | "b",
      partnershipId: string
    ) => {
      if (!team) return;
      for (const member of team.members) {
        participants.push({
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
          first_name: member.first_name,
          last_name: member.last_name,
        });
      }
    };
    pushMembers(teamA, "a", m.partnershipAId);
    if (teamB && m.partnershipBId) {
      pushMembers(teamB, "b", m.partnershipBId);
    }
    const resolvedDivisionId =
      options.divisionId ??
      teamA?.division_id ??
      teamB?.division_id ??
      null;
    nextMatchups.push({
      id: matchupId,
      league_id: options.leagueId,
      league_event_id: event.id,
      pairing_id: null,
      session_index: 0,
      slot_index: m.teeSlotIndex + 1,
      tee_time: teeTime,
      partnership_a_id: m.partnershipAId,
      partnership_b_id: m.partnershipBId,
      division_id: resolvedDivisionId,
      team_a_id: teamA?.league_team_id ?? null,
      team_b_id: teamB?.league_team_id ?? null,
      is_bye: m.isBye,
      label,
      participants,
    });
  }

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: event.id,
    expectedRevision: currentWeek.schedule_revision,
    matchups: nextMatchups,
    confirmPublishedResync: options.confirmPublishedResync,
    divisionScope: options.divisionId ?? null,
  });
  if (!applied.ok) return mapAtomicFailure(applied);

  return { ok: true, matchupsWritten: nextMatchups.length };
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
}): Promise<ScheduleMutationResult> {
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

  const enrollment = await golferEnrollmentIssue(
    options.leagueId,
    options.golferId
  );
  if (enrollment) {
    return { ok: false, message: enrollment.message, enrollment };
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

  const nextMatchups = week.matchups.map((m) => {
    if (m.id !== options.matchupId) return m;
    return {
      ...m,
      participants: [
        ...m.participants,
        {
          id: randomUUID(),
          matchup_id: m.id,
          league_event_id: options.eventId,
          side: options.side,
          partnership_id: null,
          original_golfer_id: options.golferId,
          actual_golfer_id: options.golferId,
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: options.firstName,
          last_name: options.lastName,
        },
      ],
    };
  });

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    expectedRevision: week.schedule_revision,
    matchups: nextMatchups,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!applied.ok) return mapAtomicFailure(applied);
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

  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );
  const nextMatchups = week.matchups.map((m) => {
    if (m.id !== options.matchupId) return m;
    return {
      ...m,
      partnership_a_id: options.side === "a" ? null : m.partnership_a_id,
      partnership_b_id: options.side === "b" ? null : m.partnership_b_id,
      division_id: null,
      team_a_id: null,
      team_b_id: null,
      is_bye: false,
      label: null,
      participants: m.participants.filter((p) => p.side !== options.side),
    };
  });

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    expectedRevision: week.schedule_revision,
    matchups: nextMatchups,
    confirmPublishedResync: options.confirmPublishedResync,
  });
  if (!applied.ok) return mapAtomicFailure(applied);
  return { ok: true };
}
