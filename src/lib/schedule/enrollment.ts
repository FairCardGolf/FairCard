/**
 * League schedule enrollment checks.
 * Partnership members may be scheduled only when each golfer has an active
 * league membership. Clubhouse membership alone is not enough.
 * Registered substitutes and guest substitutes stay on their existing rules.
 */
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  GOLFER_ENROLLMENT_MESSAGE,
  PARTNERSHIP_ENROLLMENT_MESSAGE,
  SCHEDULE_ENROLLMENT_MESSAGE,
  type EnrollmentGolfer,
  type LeagueEnrollmentIssue,
} from "@/lib/schedule/enrollment-types";

export type {
  EnrollmentGolfer,
  LeagueEnrollmentIssue,
} from "@/lib/schedule/enrollment-types";
export {
  GOLFER_ENROLLMENT_MESSAGE,
  PARTNERSHIP_ENROLLMENT_MESSAGE,
  SCHEDULE_ENROLLMENT_MESSAGE,
} from "@/lib/schedule/enrollment-types";

export type ScheduleEnrollmentMember = {
  id: string;
  first_name: string;
  last_name: string;
  faircard_player_id?: string | null;
};

export type ScheduleEnrollmentTeam = {
  team_number: number;
  partnership_name: string;
  members: ScheduleEnrollmentMember[];
};

export class LeagueEnrollmentError extends Error {
  readonly issue: LeagueEnrollmentIssue;

  constructor(issue: LeagueEnrollmentIssue) {
    super(issue.message);
    this.name = "LeagueEnrollmentError";
    this.issue = issue;
  }
}

function memberLabel(member: ScheduleEnrollmentMember): string {
  const name = `${member.first_name} ${member.last_name}`.trim();
  return name || "A golfer";
}

export function unenrolledScheduleMembers(
  teams: ScheduleEnrollmentTeam[],
  enrolledGolferIds: Iterable<string>
): string[] {
  const enrolled = new Set(
    [...enrolledGolferIds].map((id) => String(id)).filter(Boolean)
  );
  const messages: string[] = [];
  for (const team of teams) {
    const missing = team.members.filter((member) => !enrolled.has(member.id));
    if (missing.length === 0) continue;
    const names = missing.map(memberLabel).join(", ");
    const teamLabel = team.partnership_name
      ? `#${team.team_number} ${team.partnership_name}`
      : `#${team.team_number}`;
    messages.push(
      `${PARTNERSHIP_ENROLLMENT_MESSAGE} ${names} cannot be scheduled on team ${teamLabel}.`
    );
  }
  return messages;
}

export function golferIsActivelyEnrolled(
  golferId: string,
  enrolledGolferIds: Iterable<string>
): boolean {
  const enrolled = new Set(
    [...enrolledGolferIds].map((id) => String(id)).filter(Boolean)
  );
  return enrolled.has(golferId);
}

export function isLeagueEnrollmentError(
  error: unknown
): error is LeagueEnrollmentError {
  return error instanceof LeagueEnrollmentError;
}

export function enrollmentIssueFromUnknown(
  error: unknown
): LeagueEnrollmentIssue | null {
  if (isLeagueEnrollmentError(error)) return error.issue;
  return null;
}

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export async function loadActiveLeagueGolferIds(
  leagueId: string
): Promise<Set<string>> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("league_memberships")
    .select("golfer_id, player_id, status")
    .eq("league_id", leagueId);
  if (error) {
    throw new Error("Could not load league enrollment.");
  }
  const ids = new Set<string>();
  for (const row of data ?? []) {
    const status = row.status ? String(row.status) : "active";
    if (status !== "active") continue;
    const id = row.golfer_id ?? row.player_id;
    if (id) ids.add(String(id));
  }
  return ids;
}

async function loadGolferProfiles(
  golferIds: string[]
): Promise<Map<string, EnrollmentGolfer>> {
  const profiles = new Map<string, EnrollmentGolfer>();
  const unique = [...new Set(golferIds.filter(Boolean))];
  if (unique.length === 0) return profiles;
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("golfers")
    .select("id, first_name, last_name, faircard_player_id")
    .in("id", unique);
  if (error) throw new Error("Could not load golfer Player IDs.");
  for (const row of data ?? []) {
    profiles.set(String(row.id), {
      golferId: String(row.id),
      playerId: String(row.faircard_player_id ?? ""),
      firstName: String(row.first_name ?? ""),
      lastName: String(row.last_name ?? ""),
    });
  }
  return profiles;
}

function golferFromMember(
  member: ScheduleEnrollmentMember,
  profile?: EnrollmentGolfer
): EnrollmentGolfer {
  return {
    golferId: member.id,
    playerId: profile?.playerId || member.faircard_player_id || "",
    firstName: profile?.firstName || member.first_name,
    lastName: profile?.lastName || member.last_name,
  };
}

export async function partnershipEnrollmentIssue(
  leagueId: string,
  members: ScheduleEnrollmentMember[]
): Promise<LeagueEnrollmentIssue | null> {
  const enrolled = await loadActiveLeagueGolferIds(leagueId);
  const missing = members.filter((member) => !enrolled.has(member.id));
  if (missing.length === 0) return null;
  const profiles = await loadGolferProfiles(missing.map((member) => member.id));
  return {
    code: "LEAGUE_ENROLLMENT_REQUIRED",
    message: PARTNERSHIP_ENROLLMENT_MESSAGE,
    golfers: missing.map((member) =>
      golferFromMember(member, profiles.get(member.id))
    ),
  };
}

export async function golferEnrollmentIssue(
  leagueId: string,
  golferId: string
): Promise<LeagueEnrollmentIssue | null> {
  const enrolled = await loadActiveLeagueGolferIds(leagueId);
  if (enrolled.has(golferId)) return null;
  const profiles = await loadGolferProfiles([golferId]);
  const profile = profiles.get(golferId);
  return {
    code: "LEAGUE_ENROLLMENT_REQUIRED",
    message: GOLFER_ENROLLMENT_MESSAGE,
    golfers: [
      profile ?? {
        golferId,
        playerId: "",
        firstName: "",
        lastName: "",
      },
    ],
  };
}

export async function teamsEnrollmentIssue(
  leagueId: string,
  teams: ScheduleEnrollmentTeam[]
): Promise<LeagueEnrollmentIssue | null> {
  const enrolled = await loadActiveLeagueGolferIds(leagueId);
  const missing: ScheduleEnrollmentMember[] = [];
  const seen = new Set<string>();
  for (const team of teams) {
    for (const member of team.members) {
      if (enrolled.has(member.id) || seen.has(member.id)) continue;
      seen.add(member.id);
      missing.push(member);
    }
  }
  if (missing.length === 0) return null;
  const profiles = await loadGolferProfiles(missing.map((member) => member.id));
  return {
    code: "LEAGUE_ENROLLMENT_REQUIRED",
    message: SCHEDULE_ENROLLMENT_MESSAGE,
    golfers: missing.map((member) =>
      golferFromMember(member, profiles.get(member.id))
    ),
  };
}

export async function leagueScheduleEnrollmentError(
  leagueId: string,
  teams: ScheduleEnrollmentTeam[]
): Promise<string | null> {
  const issue = await teamsEnrollmentIssue(leagueId, teams);
  return issue?.message ?? null;
}

export async function leagueScheduleEnrollmentIssue(
  leagueId: string,
  teams: ScheduleEnrollmentTeam[]
): Promise<LeagueEnrollmentIssue | null> {
  return teamsEnrollmentIssue(leagueId, teams);
}

export async function loadPartnershipMembers(
  partnershipId: string
): Promise<ScheduleEnrollmentMember[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("clubhouse_partnership_members")
    .select("golfer_id")
    .eq("partnership_id", partnershipId);
  if (error) throw new Error("Could not load partnership members.");
  const ids = (data ?? [])
    .map((row) => (row.golfer_id ? String(row.golfer_id) : ""))
    .filter(Boolean);
  const profiles = await loadGolferProfiles(ids);
  return ids.map((id) => {
    const profile = profiles.get(id);
    return {
      id,
      first_name: profile?.firstName ?? "",
      last_name: profile?.lastName ?? "",
      faircard_player_id: profile?.playerId ?? null,
    };
  });
}

export async function partnershipIdsEnrollmentIssue(
  leagueId: string,
  partnershipIds: string[]
): Promise<LeagueEnrollmentIssue | null> {
  const members: ScheduleEnrollmentMember[] = [];
  for (const partnershipId of partnershipIds) {
    members.push(...(await loadPartnershipMembers(partnershipId)));
  }
  const issue = await partnershipEnrollmentIssue(leagueId, members);
  if (!issue) return null;
  if (partnershipIds.length === 1) return issue;
  return { ...issue, message: SCHEDULE_ENROLLMENT_MESSAGE };
}

export async function eventScheduleEnrollmentIssue(
  leagueId: string,
  eventId: string
): Promise<LeagueEnrollmentIssue | null> {
  const supabase = requireSupabase();
  const enrolled = await loadActiveLeagueGolferIds(leagueId);
  const { data, error } = await supabase
    .from("league_event_matchup_participants")
    .select("actual_golfer_id, is_substitute, guest_golfer_id")
    .eq("league_event_id", eventId);
  if (error) throw new Error("Could not load scheduled golfers.");

  const missingIds: string[] = [];
  for (const row of data ?? []) {
    if (row.guest_golfer_id || row.is_substitute === true) continue;
    const golferId = row.actual_golfer_id ? String(row.actual_golfer_id) : "";
    if (!golferId || enrolled.has(golferId) || missingIds.includes(golferId)) {
      continue;
    }
    missingIds.push(golferId);
  }

  if (missingIds.length === 0) {
    const { data: pairingRows, error: pairingError } = await supabase
      .from("league_pairing_players")
      .select("player_id, is_substitute, guest_golfer_id")
      .eq("league_event_id", eventId);
    if (pairingError) throw new Error("Could not load pairing golfers.");
    for (const row of pairingRows ?? []) {
      if (row.guest_golfer_id || row.is_substitute === true) continue;
      const golferId = row.player_id ? String(row.player_id) : "";
      if (!golferId || enrolled.has(golferId) || missingIds.includes(golferId)) {
        continue;
      }
      missingIds.push(golferId);
    }
  }

  if (missingIds.length === 0) return null;
  const profiles = await loadGolferProfiles(missingIds);
  return {
    code: "LEAGUE_ENROLLMENT_REQUIRED",
    message: SCHEDULE_ENROLLMENT_MESSAGE,
    golfers: missingIds.map(
      (id) =>
        profiles.get(id) ?? {
          golferId: id,
          playerId: "",
          firstName: "",
          lastName: "",
        }
    ),
  };
}

export async function leagueExistingEnrollmentIssue(
  leagueId: string
): Promise<LeagueEnrollmentIssue | null> {
  const supabase = requireSupabase();
  const { data: selections, error } = await supabase
    .from("league_partnership_selections")
    .select("partnership_id")
    .eq("league_id", leagueId);
  if (error) throw new Error("Could not load league partnerships.");
  const partnershipIssue = await partnershipIdsEnrollmentIssue(
    leagueId,
    (selections ?? []).map((row) => String(row.partnership_id))
  );

  const { data: events, error: eventError } = await supabase
    .from("league_events")
    .select("id")
    .eq("league_id", leagueId);
  if (eventError) throw new Error("Could not load league weeks.");

  const golfers = new Map<string, EnrollmentGolfer>();
  for (const golfer of partnershipIssue?.golfers ?? []) {
    golfers.set(golfer.golferId, golfer);
  }
  for (const event of events ?? []) {
    const issue = await eventScheduleEnrollmentIssue(leagueId, String(event.id));
    for (const golfer of issue?.golfers ?? []) {
      golfers.set(golfer.golferId, golfer);
    }
  }
  if (golfers.size === 0) return null;
  return {
    code: "LEAGUE_ENROLLMENT_REQUIRED",
    message: SCHEDULE_ENROLLMENT_MESSAGE,
    golfers: [...golfers.values()],
  };
}

export async function assertPartnershipsEnrolled(
  leagueId: string,
  partnershipIds: string[]
): Promise<void> {
  const issue = await partnershipIdsEnrollmentIssue(leagueId, partnershipIds);
  if (issue) throw new LeagueEnrollmentError(issue);
}

export async function assertEventGolfersEnrolled(
  leagueId: string,
  eventId: string
): Promise<void> {
  const issue = await eventScheduleEnrollmentIssue(leagueId, eventId);
  if (issue) throw new LeagueEnrollmentError(issue);
}
