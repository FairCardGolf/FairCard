import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getLeagueForManager } from "@/lib/leagues/store";
import { addMinutesToTime } from "@/lib/leagues/tee-times";
import { listPartnershipsForManager } from "@/lib/partners/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  findOverlappingPartnershipGolfers,
  validateWeekSchedule,
  type ScheduleMatchupInput,
} from "@/lib/schedule/duplicate-prevention";
import { generateSeasonMatchups } from "@/lib/schedule/round-robin";
import { formatGolferInitialLastName } from "@/lib/schedule/display-names";
import { shiftWeekDatesPreservingSpacing } from "@/lib/schedule/tee-time-adjust";
import type {
  FullSeasonScheduleView,
  LeagueTeamNumber,
  ScheduleMatchup,
  ScheduleParticipant,
  WeekScheduleView,
  WeekSettingsApplyScope,
} from "@/lib/schedule/types";

export type { WeekSettingsApplyScope };

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

async function requireClubhouse(session: ManagerSession) {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found for this manager.");
  return clubhouse;
}

function mapParticipant(row: Record<string, unknown>): ScheduleParticipant {
  return {
    id: String(row.id),
    matchup_id: String(row.matchup_id),
    league_event_id: String(row.league_event_id),
    side: row.side as "a" | "b",
    partnership_id: row.partnership_id ? String(row.partnership_id) : null,
    original_golfer_id: row.original_golfer_id
      ? String(row.original_golfer_id)
      : null,
    actual_golfer_id: row.actual_golfer_id ? String(row.actual_golfer_id) : null,
    guest_golfer_id: row.guest_golfer_id ? String(row.guest_golfer_id) : null,
    is_substitute: row.is_substitute === true,
    replaced_golfer_id: row.replaced_golfer_id
      ? String(row.replaced_golfer_id)
      : null,
    handicap_snapshot:
      row.handicap_snapshot === null || row.handicap_snapshot === undefined
        ? null
        : Number(row.handicap_snapshot),
    first_name: String(row.display_first_name ?? ""),
    last_name: String(row.display_last_name ?? ""),
  };
}

function mapMatchup(
  row: Record<string, unknown>,
  participants: ScheduleParticipant[]
): ScheduleMatchup {
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    league_event_id: String(row.league_event_id),
    pairing_id: row.pairing_id ? String(row.pairing_id) : null,
    session_index: Number(row.session_index ?? 0),
    slot_index: Number(row.slot_index),
    tee_time: row.tee_time ? String(row.tee_time) : null,
    partnership_a_id: row.partnership_a_id
      ? String(row.partnership_a_id)
      : null,
    partnership_b_id: row.partnership_b_id
      ? String(row.partnership_b_id)
      : null,
    is_bye: row.is_bye === true,
    label: row.label ? String(row.label) : null,
    participants,
  };
}

export async function ensureLeagueTeamNumbers(
  session: ManagerSession,
  leagueId: string
): Promise<LeagueTeamNumber[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const partnerships = await listPartnershipsForManager(session, {
    status: "active",
  });

  // Prefer partnerships selected for this league; fall back to all active.
  const { data: selections } = await supabase
    .from("league_partnership_selections")
    .select("partnership_id")
    .eq("league_id", leagueId);
  const selectedIds = new Set(
    (selections ?? []).map((r) => String(r.partnership_id))
  );
  const used =
    selectedIds.size > 0
      ? partnerships.filter((p) => selectedIds.has(p.id))
      : partnerships;

  const { data: existing } = await supabase
    .from("league_partnership_team_numbers")
    .select("partnership_id, team_number")
    .eq("league_id", leagueId);
  const byPartnership = new Map(
    (existing ?? []).map((r) => [
      String(r.partnership_id),
      Number(r.team_number),
    ])
  );
  let nextNum =
    (existing ?? []).reduce(
      (max, r) => Math.max(max, Number(r.team_number)),
      0
    ) + 1;

  for (const p of used) {
    if (byPartnership.has(p.id)) continue;
    const { error } = await supabase.from("league_partnership_team_numbers").insert({
      league_id: leagueId,
      partnership_id: p.id,
      team_number: nextNum,
    });
    if (error) {
      console.error("ensureLeagueTeamNumbers:", error);
      throw new Error("Could not assign stable team numbers.");
    }
    byPartnership.set(p.id, nextNum);
    nextNum += 1;
  }

  return used
    .map((p) => ({
      partnership_id: p.id,
      team_number: byPartnership.get(p.id)!,
      partnership_name: p.name,
      members: p.golfers.map((g) => ({
        id: g.id,
        first_name: g.first_name,
        last_name: g.last_name,
      })),
    }))
    .sort((a, b) => a.team_number - b.team_number);
}

export async function loadWeekSchedule(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<WeekScheduleView> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("League week not found.");

  const supabase = requireSupabase();
  const { data: matchupRows, error } = await supabase
    .from("league_event_matchups")
    .select("*")
    .eq("league_event_id", eventId)
    .order("session_index", { ascending: true })
    .order("slot_index", { ascending: true });
  if (error) {
    console.error("loadWeekSchedule:", error);
    throw new Error("Could not load week schedule.");
  }

  const matchupIds = (matchupRows ?? []).map((m) => String(m.id));
  const participantsByMatchup = new Map<string, ScheduleParticipant[]>();
  if (matchupIds.length > 0) {
    const { data: parts } = await supabase
      .from("league_event_matchup_participants")
      .select("*")
      .in("matchup_id", matchupIds);
    for (const row of parts ?? []) {
      const mapped = mapParticipant(row as Record<string, unknown>);
      const list = participantsByMatchup.get(mapped.matchup_id) ?? [];
      list.push(mapped);
      participantsByMatchup.set(mapped.matchup_id, list);
    }
  }

  return {
    event_id: event.id,
    week_number: event.week_number,
    event_date: event.event_date,
    start_time: event.start_time,
    holes: event.holes,
    status: event.status,
    matchups: (matchupRows ?? []).map((row) =>
      mapMatchup(
        row as Record<string, unknown>,
        participantsByMatchup.get(String(row.id)) ?? []
      )
    ),
  };
}

function buildValidationInputs(
  matchups: ScheduleMatchup[],
  capacity: number
): ScheduleMatchupInput[] {
  return matchups.map((m) => ({
    id: m.id,
    teeTime: m.tee_time ?? "",
    partnershipAId: m.partnership_a_id,
    partnershipBId: m.partnership_b_id,
    isBye: m.is_bye,
    capacity,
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
  }));
}

export async function previewSeasonGeneration(
  session: ManagerSession,
  leagueId: string
): Promise<{
  ok: true;
  weeks: number;
  matchupCount: number;
  warnings: string[];
  sampleLabels: string[];
  teams: LeagueTeamNumber[];
} | { ok: false; message: string; conflicts?: string[] }> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const teams = await ensureLeagueTeamNumbers(session, leagueId);
  if (teams.length < 2) {
    return {
      ok: false,
      message:
        "Select at least two clubhouse partnerships for this league before generating a schedule.",
    };
  }

  const memberMap = new Map(
    teams.map((t) => [t.partnership_id, t.members.map((m) => m.id)])
  );
  const overlaps = findOverlappingPartnershipGolfers(memberMap);
  if (overlaps.length > 0) {
    const messages = overlaps.map((o) => {
      const teamLabels = o.partnershipIds
        .map((pid) => {
          const t = teams.find((x) => x.partnership_id === pid);
          return t ? `#${t.team_number}` : pid;
        })
        .join(" and ");
      const member = teams
        .flatMap((t) => t.members)
        .find((m) => m.id === o.golferId);
      const name = member
        ? formatGolferInitialLastName(member)
        : "A golfer";
      return `${name} belongs to two selected partnerships (${teamLabels}). Resolve this conflict before generating or saving the schedule.`;
    });
    return { ok: false, message: messages[0], conflicts: messages };
  }

  const { matchups, warnings } = generateSeasonMatchups({
    partnershipIds: teams.map((t) => t.partnership_id),
    weekCount: league.scheduled_weeks,
    groupCapacity: league.default_group_size,
    playersPerPartnership: league.players_per_team ?? 2,
  });

  const byId = new Map(teams.map((t) => [t.partnership_id, t.team_number]));
  const sampleLabels = matchups.slice(0, 8).map((m) => {
    const a = byId.get(m.partnershipAId) ?? "?";
    const b = m.partnershipBId ? byId.get(m.partnershipBId) : null;
    return b == null ? `${a}-BYE` : `${a}-${b}`;
  });

  return {
    ok: true,
    weeks: league.scheduled_weeks,
    matchupCount: matchups.length,
    warnings,
    sampleLabels,
    teams,
  };
}

export async function generateAndSaveSeasonSchedule(
  session: ManagerSession,
  leagueId: string,
  options?: {
    regenerateFutureOnly?: boolean;
    confirmAffectsScoredWeeks?: boolean;
  }
): Promise<{ ok: true; weeksWritten: number } | { ok: false; message: string }> {
  const clubhouse = await requireClubhouse(session);
  const league = await getLeagueForManager(session, leagueId);
  if (!league) return { ok: false, message: "League not found." };
  if (!league.events?.length) {
    return { ok: false, message: "League has no scheduled weeks." };
  }

  const preview = await previewSeasonGeneration(session, leagueId);
  if (!preview.ok) return { ok: false, message: preview.message };

  const supabase = requireSupabase();
  const events = [...league.events].sort(
    (a, b) => a.week_number - b.week_number
  );

  // Detect scored weeks
  const eventIds = events.map((e) => e.id);
  const { data: scored } = await supabase
    .from("league_scorecards")
    .select("league_event_id")
    .in("league_event_id", eventIds)
    .limit(500);
  const scoredEventIds = new Set(
    (scored ?? []).map((r) => String(r.league_event_id))
  );

  if (scoredEventIds.size > 0 && !options?.confirmAffectsScoredWeeks) {
    if (!options?.regenerateFutureOnly) {
      return {
        ok: false,
        message:
          "Some weeks already have scores. Confirm regeneration of future weeks only, or provide explicit confirmation to touch scored weeks.",
      };
    }
  }

  const teams = preview.teams;
  const teamByPartnership = new Map(
    teams.map((t) => [t.partnership_id, t])
  );
  const { matchups } = generateSeasonMatchups({
    partnershipIds: teams.map((t) => t.partnership_id),
    weekCount: events.length,
    groupCapacity: league.default_group_size,
    playersPerPartnership: league.players_per_team ?? 2,
  });

  const interval = league.tee_interval_minutes ?? 7;
  const firstTee =
    events[0]?.first_tee_time ||
    events[0]?.start_time ||
    league.default_start_time;

  let weeksWritten = 0;
  const writtenEventIds: string[] = [];
  for (let wi = 0; wi < events.length; wi += 1) {
    const event = events[wi];
    if (
      options?.regenerateFutureOnly &&
      scoredEventIds.has(event.id)
    ) {
      continue;
    }
    if (
      scoredEventIds.has(event.id) &&
      !options?.confirmAffectsScoredWeeks
    ) {
      continue;
    }

    // Clear existing generated matchups for this week (not scorecards)
    await supabase
      .from("league_event_matchups")
      .delete()
      .eq("league_event_id", event.id);

    const weekMatchups = matchups.filter((m) => m.weekIndex === wi);
    const rows: Array<Record<string, unknown>> = [];
    const participantRows: Array<Record<string, unknown>> = [];

    for (const m of weekMatchups) {
      const matchupId = randomUUID();
      const teeTime = addMinutesToTime(
        event.first_tee_time || event.start_time || firstTee,
        m.teeSlotIndex * interval
      );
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
        league_id: leagueId,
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
          } as Record<string, unknown>);
        }
      };

      pushMembers(teamA, "a", m.partnershipAId);
      if (teamB && m.partnershipBId) {
        pushMembers(teamB, "b", m.partnershipBId);
      }
    }

    // Validate before insert
    const draftMatchups: ScheduleMatchup[] = rows.map((r) => ({
      id: String(r.id),
      league_id: leagueId,
      league_event_id: event.id,
      pairing_id: null,
      session_index: Number(r.session_index),
      slot_index: Number(r.slot_index),
      tee_time: String(r.tee_time),
      partnership_a_id: r.partnership_a_id ? String(r.partnership_a_id) : null,
      partnership_b_id: r.partnership_b_id ? String(r.partnership_b_id) : null,
      is_bye: r.is_bye === true,
      label: r.label ? String(r.label) : null,
      participants: participantRows
        .filter((p) => p.matchup_id === r.id)
        .map((p) => ({
          id: String(p.id),
          matchup_id: String(p.matchup_id),
          league_event_id: String(p.league_event_id),
          side: p.side as "a" | "b",
          partnership_id: p.partnership_id ? String(p.partnership_id) : null,
          original_golfer_id: p.original_golfer_id
            ? String(p.original_golfer_id)
            : null,
          actual_golfer_id: p.actual_golfer_id
            ? String(p.actual_golfer_id)
            : null,
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: String(p.display_first_name ?? ""),
          last_name: String(p.display_last_name ?? ""),
        })),
    }));
    const conflicts = validateWeekSchedule(
      buildValidationInputs(draftMatchups, league.default_group_size)
    );
    if (conflicts.length > 0) {
      return {
        ok: false,
        message: conflicts[0].message,
      };
    }

    const { error: mErr } = await supabase
      .from("league_event_matchups")
      .insert(rows);
    if (mErr) {
      console.error("insert matchups:", mErr);
      return { ok: false, message: "Could not save generated matchups." };
    }
    if (participantRows.length > 0) {
      const { error: pErr } = await supabase
        .from("league_event_matchup_participants")
        .insert(participantRows);
      if (pErr) {
        console.error("insert participants:", pErr);
        return {
          ok: false,
          message:
            pErr.code === "23505"
              ? "Duplicate golfer assignment blocked while saving the schedule."
              : "Could not save schedule participants.",
        };
      }
    }
    weeksWritten += 1;
    writtenEventIds.push(event.id);
  }

  const { syncPairingsAfterScheduleChange } = await import(
    "@/lib/schedule/sync-pairings-hook"
  );
  for (const eventId of writtenEventIds) {
    const sync = await syncPairingsAfterScheduleChange({
      session,
      leagueId,
      eventId,
      confirmPublishedResync: true,
    });
    if (!sync.ok) {
      return {
        ok: false,
        message: `Schedule generated but Pairings sync failed for a week: ${sync.message}`,
      };
    }
  }

  void clubhouse;
  return { ok: true, weeksWritten };
}

export async function buildFullSeasonView(
  session: ManagerSession,
  leagueId: string
): Promise<FullSeasonScheduleView> {
  const clubhouse = await requireClubhouse(session);
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const teams = await ensureLeagueTeamNumbers(session, leagueId);
  const events = [...(league.events ?? [])].sort(
    (a, b) => a.week_number - b.week_number
  );

  const supabase = requireSupabase();
  const { data: matchups } = await supabase
    .from("league_event_matchups")
    .select("*")
    .eq("league_id", leagueId)
    .order("slot_index", { ascending: true });

  const byEvent = new Map<string, typeof matchups>();
  for (const m of matchups ?? []) {
    const eid = String(m.league_event_id);
    const list = byEvent.get(eid) ?? [];
    list.push(m);
    byEvent.set(eid, list);
  }

  const teeTimeSet = new Set<string>();
  for (const m of matchups ?? []) {
    if (m.tee_time) teeTimeSet.add(String(m.tee_time));
  }
  const tee_times = [...teeTimeSet].sort();

  return {
    clubhouse_name: clubhouse.name,
    league_name: league.name,
    season_year: league.season_year,
    schedule_notes: league.schedule_notes ?? "",
    tee_times,
    weeks: events.map((event) => {
      const cells = (byEvent.get(event.id) ?? []).map((m) => ({
        event_id: event.id,
        matchup_id: String(m.id),
        tee_time: String(m.tee_time ?? ""),
        label: String(m.label ?? ""),
      }));
      return {
        event_id: event.id,
        week_number: event.week_number,
        event_date: event.event_date,
        cells,
      };
    }),
    teams,
  };
}

export async function updateLeagueScheduleNotes(
  session: ManagerSession,
  leagueId: string,
  notes: string
): Promise<void> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("leagues")
    .update({ schedule_notes: notes, updated_at: new Date().toISOString() })
    .eq("id", leagueId);
  if (error) {
    console.error("updateLeagueScheduleNotes:", error);
    throw new Error("Could not save schedule notes.");
  }
}

export async function assignSubstitute(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchupParticipantId: string;
  replacementGolferId?: string | null;
  guestGolferId?: string | null;
  handicapSnapshot?: number | null;
  confirmHistorical?: boolean;
  /** Required when confirming a retroactive (scored) substitute correction. */
  correctionReason?: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { session } = options;
  const clubhouse = await requireClubhouse(session);
  const league = await getLeagueForManager(session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const supabase = requireSupabase();

  const { data: eventPhase } = await supabase
    .from("league_events")
    .select("finalized_at, competition_phase")
    .eq("id", options.eventId)
    .maybeSingle();
  if (
    (eventPhase?.finalized_at ||
      eventPhase?.competition_phase === "finalized") &&
    !options.confirmHistorical
  ) {
    return {
      ok: false,
      message:
        "This week is finalized. Use the audited substitute correction workflow (with confirmation) to change who played.",
    };
  }

  const { data: part } = await supabase
    .from("league_event_matchup_participants")
    .select("*")
    .eq("id", options.matchupParticipantId)
    .eq("league_event_id", options.eventId)
    .maybeSingle();
  if (!part) return { ok: false, message: "Participant not found." };

  if (!options.replacementGolferId && !options.guestGolferId) {
    return { ok: false, message: "Select a substitute golfer or guest." };
  }
  if (options.replacementGolferId && options.guestGolferId) {
    return { ok: false, message: "Choose either a registered golfer or a guest, not both." };
  }

  // Clubhouse membership check for registered substitute (enrollment not required)
  if (options.replacementGolferId) {
    const { data: membership } = await supabase
      .from("clubhouse_memberships")
      .select("id")
      .eq("clubhouse_id", clubhouse.id)
      .eq("golfer_id", options.replacementGolferId)
      .eq("status", "active")
      .maybeSingle();
    if (!membership) {
      return {
        ok: false,
        message: "Substitute must be an active golfer in this clubhouse.",
      };
    }
    if (options.replacementGolferId === String(part.original_golfer_id)) {
      return { ok: false, message: "A golfer cannot substitute for themselves." };
    }
  }

  if (options.guestGolferId) {
    const { data: guest } = await supabase
      .from("clubhouse_guest_golfers")
      .select("*")
      .eq("id", options.guestGolferId)
      .eq("clubhouse_id", clubhouse.id)
      .eq("status", "active")
      .maybeSingle();
    if (!guest) {
      return { ok: false, message: "Guest golfer not found in this clubhouse." };
    }
  }

  // Existing scorecards warning
  const { count } = await supabase
    .from("league_scorecards")
    .select("id", { count: "exact", head: true })
    .eq("league_event_id", options.eventId);
  if ((count ?? 0) > 0 && !options.confirmHistorical) {
    return {
      ok: false,
      message:
        "This week has existing scores. Confirm the retroactive substitute to transfer score ownership and recalculate affected handicaps.",
    };
  }
  if (
    (count ?? 0) > 0 &&
    options.confirmHistorical &&
    (!options.correctionReason || options.correctionReason.trim().length < 3)
  ) {
    return {
      ok: false,
      message:
        "A correction reason is required for retroactive substitute handicap corrections.",
    };
  }

  let displayFirst = "";
  let displayLast = "";
  let handicapSnap = options.handicapSnapshot ?? null;

  if (options.replacementGolferId) {
    const { data: g } = await supabase
      .from("golfers")
      .select("first_name, last_name, faircard_handicap")
      .eq("id", options.replacementGolferId)
      .maybeSingle();
    displayFirst = String(g?.first_name ?? "");
    displayLast = String(g?.last_name ?? "");
    if (handicapSnap == null && g?.faircard_handicap != null) {
      handicapSnap = Number(g.faircard_handicap);
    }
  } else if (options.guestGolferId) {
    const { data: g } = await supabase
      .from("clubhouse_guest_golfers")
      .select("first_name, last_name, handicap")
      .eq("id", options.guestGolferId)
      .maybeSingle();
    displayFirst = String(g?.first_name ?? "");
    displayLast = String(g?.last_name ?? "");
    if (handicapSnap == null && g?.handicap != null) {
      handicapSnap = Number(g.handicap);
    }
  }

  const { error } = await supabase
    .from("league_event_matchup_participants")
    .update({
      actual_golfer_id: options.replacementGolferId ?? null,
      guest_golfer_id: options.guestGolferId ?? null,
      is_substitute: true,
      replaced_golfer_id: part.original_golfer_id,
      handicap_snapshot: handicapSnap,
      display_first_name: displayFirst,
      display_last_name: displayLast,
      updated_at: new Date().toISOString(),
    })
    .eq("id", options.matchupParticipantId)
    .eq("league_event_id", options.eventId);

  if (error) {
    console.error("assignSubstitute:", error);
    return {
      ok: false,
      message:
        error.code === "23505"
          ? "That substitute is already scheduled at another tee time this week."
          : "Could not assign substitute.",
    };
  }

  const transfer =
    (count ?? 0) > 0 && options.confirmHistorical === true
      ? await transferScoreOwnershipForSubstitute({
          session,
          clubhouseId: clubhouse.id,
          leagueId: options.leagueId,
          eventId: options.eventId,
          originalGolferId: part.original_golfer_id
            ? String(part.original_golfer_id)
            : null,
          replacementGolferId: options.replacementGolferId ?? null,
          guestGolferId: options.guestGolferId ?? null,
          handicapSnapshot: handicapSnap,
          matchupParticipantId: options.matchupParticipantId,
          reason: options.correctionReason,
        })
      : { transferred: 0, guestRoundId: null as string | null, notes: [] as string[] };

  await supabase.from("league_schedule_corrections").insert({
    id: randomUUID(),
    clubhouse_id: clubhouse.id,
    league_id: options.leagueId,
    league_event_id: options.eventId,
    matchup_participant_id: options.matchupParticipantId,
    correction_type:
      (count ?? 0) > 0 ? "retroactive_substitute" : "assign_substitute",
    original_golfer_id: part.original_golfer_id,
    replacement_golfer_id: options.replacementGolferId ?? null,
    guest_golfer_id: options.guestGolferId ?? null,
    related_guest_round_id: transfer.guestRoundId,
    summary: `Substitute assigned for week participant ${options.matchupParticipantId}`,
    details: {
      confirmHistorical: options.confirmHistorical === true,
      hadScores: (count ?? 0) > 0,
      transferredScorecards: transfer.transferred,
      notes: transfer.notes,
    },
    manager_id: session.id,
  });

  // Sync Pairings only when week is not protected by scores (audited path
  // already transferred scorecards). For scored weeks, update linked pairing
  // player row in place when matchup_participant_id is present.
  if ((count ?? 0) === 0) {
    const { syncPairingsAfterScheduleChange } = await import(
      "@/lib/schedule/sync-pairings-hook"
    );
    await syncPairingsAfterScheduleChange({
      session,
      leagueId: options.leagueId,
      eventId: options.eventId,
      confirmPublishedResync: true,
    });
  } else {
    await supabase
      .from("league_pairing_players")
      .update({
        player_id: options.replacementGolferId ?? null,
        guest_golfer_id: options.guestGolferId ?? null,
        is_substitute: true,
        replaced_golfer_id: part.original_golfer_id,
        original_golfer_id: part.original_golfer_id,
        handicap_snapshot: handicapSnap,
        display_name: `${displayFirst} ${displayLast}`.trim() || "Substitute",
      })
      .eq("matchup_participant_id", options.matchupParticipantId)
      .eq("league_event_id", options.eventId);
  }

  return { ok: true };
}

/**
 * Transfer league scorecard ownership and chronologically correct FairCard
 * Handicap history (void incorrect golf_rounds, recreate for the substitute,
 * recalculate affected registered golfers). Competition locks are preserved.
 */
async function transferScoreOwnershipForSubstitute(options: {
  session: ManagerSession;
  clubhouseId: string;
  leagueId: string;
  eventId: string;
  originalGolferId: string | null;
  replacementGolferId: string | null;
  guestGolferId: string | null;
  handicapSnapshot: number | null;
  matchupParticipantId: string;
  reason?: string;
}): Promise<{
  transferred: number;
  guestRoundId: string | null;
  notes: string[];
}> {
  const { applyRetroactiveSubstituteCorrection } = await import(
    "@/lib/handicaps/retroactive-correction"
  );

  // Preserve partnership ownership on the participant row (never rewrite).
  const supabase = requireSupabase();
  const { data: participant } = await supabase
    .from("league_event_matchup_participants")
    .select("partnership_id")
    .eq("id", options.matchupParticipantId)
    .maybeSingle();

  const result = await applyRetroactiveSubstituteCorrection({
    session: options.session,
    clubhouseId: options.clubhouseId,
    leagueId: options.leagueId,
    eventId: options.eventId,
    originalGolferId: options.originalGolferId,
    replacementGolferId: options.replacementGolferId,
    guestGolferId: options.guestGolferId,
    handicapSnapshot: options.handicapSnapshot,
    matchupParticipantId: options.matchupParticipantId,
    partnershipId: participant?.partnership_id
      ? String(participant.partnership_id)
      : null,
    reason:
      options.reason?.trim() ||
      "Retroactive substitute: transfer score ownership and recalculate handicaps",
  });

  return {
    transferred: result.transferredScorecards,
    guestRoundId: result.guestRoundId,
    notes: result.notes,
  };
}

export async function saveWeekMatchupTeeTimes(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchups: Array<{ id: string; tee_time: string; slot_index: number; session_index: number }>;
  confirmPublishedResync?: boolean;
}): Promise<
  | { ok: true; syncMessage?: string; unpublishedForReview?: boolean }
  | {
      ok: false;
      message: string;
      requiresPublishedConfirm?: boolean;
    }
> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "League week not found." };
  const supabase = requireSupabase();

  for (const m of options.matchups) {
    const { error } = await supabase
      .from("league_event_matchups")
      .update({
        tee_time: m.tee_time,
        slot_index: m.slot_index,
        session_index: m.session_index,
        updated_at: new Date().toISOString(),
      })
      .eq("id", m.id)
      .eq("league_event_id", options.eventId)
      .eq("league_id", options.leagueId);
    if (error) {
      console.error("saveWeekMatchupTeeTimes:", error);
      return { ok: false, message: "Could not save tee times." };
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
  if (!sync.ok) {
    return {
      ok: false,
      message: sync.message,
      requiresPublishedConfirm: sync.requiresPublishedConfirm,
    };
  }
  return {
    ok: true,
    syncMessage: sync.message,
    unpublishedForReview: sync.unpublishedForReview,
  };
}

export async function removeSubstitute(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  matchupParticipantId: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const clubhouse = await requireClubhouse(options.session);
  const supabase = requireSupabase();

  const { data: eventPhase } = await supabase
    .from("league_events")
    .select("finalized_at, competition_phase")
    .eq("id", options.eventId)
    .maybeSingle();
  if (
    eventPhase?.finalized_at ||
    eventPhase?.competition_phase === "finalized"
  ) {
    return {
      ok: false,
      message:
        "This week is finalized. Restoring the original golfer requires the audited correction workflow so scorecard identities stay intact.",
    };
  }

  const { data: part } = await supabase
    .from("league_event_matchup_participants")
    .select("*")
    .eq("id", options.matchupParticipantId)
    .eq("league_event_id", options.eventId)
    .maybeSingle();
  if (!part) return { ok: false, message: "Participant not found." };
  if (!part.original_golfer_id) {
    return { ok: false, message: "No original golfer to restore." };
  }

  const { data: g } = await supabase
    .from("golfers")
    .select("first_name, last_name")
    .eq("id", part.original_golfer_id)
    .maybeSingle();

  const { error } = await supabase
    .from("league_event_matchup_participants")
    .update({
      actual_golfer_id: part.original_golfer_id,
      guest_golfer_id: null,
      is_substitute: false,
      replaced_golfer_id: null,
      handicap_snapshot: null,
      display_first_name: String(g?.first_name ?? ""),
      display_last_name: String(g?.last_name ?? ""),
      updated_at: new Date().toISOString(),
    })
    .eq("id", options.matchupParticipantId);

  if (error) {
    return {
      ok: false,
      message:
        error.code === "23505"
          ? "Original golfer is already assigned elsewhere this week."
          : "Could not remove substitute.",
    };
  }

  await supabase.from("league_schedule_corrections").insert({
    id: randomUUID(),
    clubhouse_id: clubhouse.id,
    league_id: options.leagueId,
    league_event_id: options.eventId,
    matchup_participant_id: options.matchupParticipantId,
    correction_type: "remove_substitute",
    original_golfer_id: part.original_golfer_id,
    replacement_golfer_id: part.actual_golfer_id,
    guest_golfer_id: part.guest_golfer_id,
    summary: "Substitute removed; original golfer restored.",
    details: {},
    manager_id: options.session.id,
  });

  const { count: cards } = await supabase
    .from("league_scorecards")
    .select("id", { count: "exact", head: true })
    .eq("league_event_id", options.eventId);
  if ((cards ?? 0) === 0) {
    const { syncPairingsAfterScheduleChange } = await import(
      "@/lib/schedule/sync-pairings-hook"
    );
    await syncPairingsAfterScheduleChange({
      session: options.session,
      leagueId: options.leagueId,
      eventId: options.eventId,
      confirmPublishedResync: true,
    });
  } else {
    await supabase
      .from("league_pairing_players")
      .update({
        player_id: part.original_golfer_id,
        guest_golfer_id: null,
        is_substitute: false,
        replaced_golfer_id: null,
        handicap_snapshot: null,
        display_name: `${g?.first_name ?? ""} ${g?.last_name ?? ""}`.trim(),
      })
      .eq("matchup_participant_id", options.matchupParticipantId)
      .eq("league_event_id", options.eventId);
  }

  return { ok: true };
}

/**
 * Preview + apply week settings (date / start time / interval / holes)
 * to this week, this+following, or all weeks. Date changes preserve
 * existing weekly spacing. Substitutions are never bulk-copied.
 */
export async function previewWeekSettingsApply(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  patch: {
    event_date?: string;
    start_time?: string;
    tee_interval_minutes?: number | null;
    holes?: number;
    first_tee_time?: string | null;
  },
  scope: WeekSettingsApplyScope
): Promise<
  | {
      ok: true;
      affected: Array<{
        eventId: string;
        weekNumber: number;
        fromDate: string;
        toDate: string;
        status: string;
        hasScores: boolean;
      }>;
    }
  | { ok: false; message: string }
> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const events = [...(league.events ?? [])].sort(
    (a, b) => a.week_number - b.week_number
  );
  const startIndex = events.findIndex((e) => e.id === eventId);
  if (startIndex < 0) return { ok: false, message: "League week not found." };

  const dates = events.map((e) => e.event_date);
  const nextDates =
    patch.event_date != null
      ? shiftWeekDatesPreservingSpacing({
          dates,
          startIndex,
          newDate: patch.event_date,
          scope,
        })
      : dates;

  const from =
    scope === "all" ? 0 : scope === "following" ? startIndex : startIndex;
  const to = scope === "this" ? startIndex : events.length - 1;

  const supabase = requireSupabase();
  const affected = [];
  for (let i = from; i <= to; i += 1) {
    const ev = events[i];
    const { count } = await supabase
      .from("league_scorecards")
      .select("id", { count: "exact", head: true })
      .eq("league_event_id", ev.id);
    affected.push({
      eventId: ev.id,
      weekNumber: ev.week_number,
      fromDate: ev.event_date,
      toDate: nextDates[i],
      status: ev.status,
      hasScores: (count ?? 0) > 0,
    });
  }
  return { ok: true, affected };
}

export async function applyWeekSettingsBulk(
  session: ManagerSession,
  leagueId: string,
  eventId: string,
  patch: {
    event_date?: string;
    start_time?: string;
    tee_interval_minutes?: number | null;
    holes?: number;
    first_tee_time?: string | null;
  },
  scope: WeekSettingsApplyScope,
  options?: { confirmAffectsScores?: boolean }
): Promise<
  | { ok: true; updated: number }
  | { ok: false; message: string; requiresScoreConfirm?: boolean }
> {
  const preview = await previewWeekSettingsApply(
    session,
    leagueId,
    eventId,
    patch,
    scope
  );
  if (!preview.ok) return preview;

  const scored = preview.affected.filter((a) => a.hasScores);
  if (scored.length > 0 && !options?.confirmAffectsScores) {
    return {
      ok: false,
      requiresScoreConfirm: true,
      message: `${scored.length} week(s) already have scores (weeks ${scored
        .map((s) => s.weekNumber)
        .join(", ")}). Confirm before applying schedule changes that may affect historical results. Scores are not deleted.`,
    };
  }

  const league = await getLeagueForManager(session, leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const events = [...(league.events ?? [])].sort(
    (a, b) => a.week_number - b.week_number
  );
  const startIndex = events.findIndex((e) => e.id === eventId);
  const dates = events.map((e) => e.event_date);
  const nextDates =
    patch.event_date != null
      ? shiftWeekDatesPreservingSpacing({
          dates,
          startIndex,
          newDate: patch.event_date,
          scope,
        })
      : dates;

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  let updated = 0;
  for (const row of preview.affected) {
    const idx = events.findIndex((e) => e.id === row.eventId);
    const body: Record<string, unknown> = { updated_at: now };
    if (patch.event_date != null) body.event_date = nextDates[idx];
    if (patch.start_time != null) body.start_time = patch.start_time;
    if (patch.tee_interval_minutes !== undefined) {
      body.tee_interval_minutes = patch.tee_interval_minutes;
    }
    if (patch.holes != null) body.holes = patch.holes;
    if (patch.first_tee_time !== undefined) {
      body.first_tee_time = patch.first_tee_time;
    }
    const { error } = await supabase
      .from("league_events")
      .update(body)
      .eq("id", row.eventId)
      .eq("league_id", leagueId);
    if (error) {
      console.error("applyWeekSettingsBulk:", error);
      return { ok: false, message: "Could not update one or more weeks." };
    }
    updated += 1;
  }
  return { ok: true, updated };
}
