/**
 * League schedule enrollment checks.
 * Partnership members may be scheduled only when each golfer has an active
 * league membership. Clubhouse membership alone is not enough.
 */
import { getSupabaseAdmin } from "@/lib/supabase";

export type ScheduleEnrollmentMember = {
  id: string;
  first_name: string;
  last_name: string;
};

export type ScheduleEnrollmentTeam = {
  team_number: number;
  partnership_name: string;
  members: ScheduleEnrollmentMember[];
};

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
      `${names} ${missing.length === 1 ? "is" : "are"} not enrolled in this league and cannot be scheduled on team ${teamLabel}.`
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

export async function loadActiveLeagueGolferIds(
  leagueId: string
): Promise<Set<string>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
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

export async function leagueScheduleEnrollmentError(
  leagueId: string,
  teams: ScheduleEnrollmentTeam[]
): Promise<string | null> {
  const enrolled = await loadActiveLeagueGolferIds(leagueId);
  const messages = unenrolledScheduleMembers(teams, enrolled);
  return messages[0] ?? null;
}
