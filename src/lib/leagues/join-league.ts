/**
 * Future mobile / golfer join path.
 *
 * Join codes identify a league only. They are not authentication.
 * Enrollment and private league fields require an authenticated FairCard golfer.
 */

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { normalizeJoinCode, isValidJoinCode } from "@/lib/leagues/join-codes";
import { ensureClubhouseMembership } from "@/lib/clubhouse/golfers";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";

export type GolferJoinIdentity = {
  playerId: string;
  /** Reserved for future subscription checks */
  subscriptionEligible: boolean;
};

export type LeagueJoinLookup = {
  id: string;
  name: string;
  course_name: string;
  clubhouse_id: string | null;
  manager_id: string | null;
  status: string;
  join_code: string;
};

/**
 * Public probe: is this code currently joinable?
 * Does not return league id, name, course, status, or player data.
 */
export async function isLeagueJoinCodeJoinable(rawCode: string): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const code = normalizeJoinCode(rawCode);
  if (!isValidJoinCode(code)) return false;

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  const { data, error } = await supabase
    .from("leagues")
    .select("status")
    .ilike("join_code", code)
    .maybeSingle();

  if (error) {
    console.error("isLeagueJoinCodeJoinable:", error);
    throw new Error("Could not look up that join code.");
  }
  if (!data) return false;
  // Only open competitions are joinable; drafts stay private.
  return data.status === "upcoming" || data.status === "active";
}

export async function findLeagueByJoinCode(
  rawCode: string
): Promise<LeagueJoinLookup> {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const code = normalizeJoinCode(rawCode);
  if (!isValidJoinCode(code)) {
    throw new Error(
      "Enter a valid league join code (L + 6 digits, or a legacy AAA#### code)."
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  const { data, error } = await supabase
    .from("leagues")
    .select("id, name, course_name, clubhouse_id, manager_id, status, join_code")
    .ilike("join_code", code)
    .maybeSingle();

  if (error) {
    console.error("findLeagueByJoinCode:", error);
    throw new Error("Could not look up that join code.");
  }
  if (!data) throw new Error("No league found for that join code.");
  if (data.status === "draft") {
    throw new Error("That league is not open for registration yet.");
  }
  if (data.status === "archived") {
    throw new Error("That league is archived and no longer accepting joins.");
  }
  if (data.status === "completed") {
    throw new Error(
      "That league is completed and no longer accepting new registrations."
    );
  }
  return data as LeagueJoinLookup;
}

/**
 * Enroll an authenticated golfer into a league via join code.
 * Requires a real golfer playerId — do not invent accounts here.
 * Ensures clubhouse membership without duplicating golfer accounts.
 */
export async function joinLeagueByCode(
  rawCode: string,
  golfer: GolferJoinIdentity
): Promise<{ leagueId: string; courseName: string; clubhouseId: string | null }> {
  if (!golfer.playerId) {
    throw new Error("A registered FairCard golfer account is required.");
  }
  if (!golfer.subscriptionEligible) {
    throw new Error("Golfer subscription is required before joining a league.");
  }

  const league = await findLeagueByJoinCode(rawCode);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  // Authorized clubhouse UUID only — never look up by course name
  let clubhouseId = league.clubhouse_id ? String(league.clubhouse_id) : null;
  if (!clubhouseId && league.manager_id) {
    const { data: owner } = await supabase
      .from("managers")
      .select("clubhouse_id")
      .eq("id", league.manager_id)
      .maybeSingle();
    clubhouseId = owner?.clubhouse_id ? String(owner.clubhouse_id) : null;
  }

  if (clubhouseId) {
    await ensureClubhouseMembership({
      clubhouseId,
      golferId: golfer.playerId,
      leagueName: String(league.name),
      leagueId: String(league.id),
    });
  }

  const { error } = await supabase.from("league_memberships").insert({
    league_id: league.id,
    player_id: golfer.playerId,
    eligibility_status: "eligible",
  });

  if (error) {
    if (error.code === "23505") {
      throw new Error("You are already enrolled in this league.");
    }
    console.error("joinLeagueByCode:", error);
    throw new Error("Could not join the league.");
  }

  if (clubhouseId) {
    await recordClubhouseActivity(clubhouseId, {
      activityType: "golfer_joined_league",
      title: `Golfer joined ${league.name}`,
      summary: "League enrollment via join code",
      href: `/dashboard/leagues/${league.id}`,
      golferId: golfer.playerId,
      leagueId: String(league.id),
    });
  }

  return {
    leagueId: String(league.id),
    courseName: String(league.course_name),
    clubhouseId,
  };
}
