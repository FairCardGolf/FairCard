/**
 * Future mobile / golfer join path.
 *
 * Dependencies not yet in production:
 * - Permanent FairCard golfer accounts table (player_id UUID)
 * - Clubhouse memberships separate from league enrollment
 * - Golfer authentication (not manager sessions)
 *
 * When those exist, call joinLeagueByCode() from an authenticated golfer API.
 * Join codes never grant manager access or unrestricted DB access.
 */

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { normalizeJoinCode, isValidJoinCode } from "@/lib/leagues/join-codes";

export type GolferJoinIdentity = {
  playerId: string;
  /** Reserved for future subscription checks */
  subscriptionEligible: boolean;
};

export async function findLeagueByJoinCode(rawCode: string) {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const code = normalizeJoinCode(rawCode);
  if (!isValidJoinCode(code)) {
    throw new Error("Enter a valid 7-character league join code.");
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  const { data, error } = await supabase
    .from("leagues")
    .select("id, name, course_name, status, join_code")
    .ilike("join_code", code)
    .maybeSingle();

  if (error) {
    console.error("findLeagueByJoinCode:", error);
    throw new Error("Could not look up that join code.");
  }
  if (!data) throw new Error("No league found for that join code.");
  if (data.status === "archived") {
    throw new Error("That league is archived and no longer accepting joins.");
  }
  return data;
}

/**
 * Enroll an authenticated golfer into a league via join code.
 * Requires a real golfer playerId — do not invent accounts here.
 * Enforces unique membership via league_memberships unique constraint.
 */
export async function joinLeagueByCode(
  rawCode: string,
  golfer: GolferJoinIdentity
): Promise<{ leagueId: string; courseName: string }> {
  if (!golfer.playerId) {
    throw new Error("A registered FairCard golfer account is required.");
  }
  if (!golfer.subscriptionEligible) {
    throw new Error("Golfer subscription is required before joining a league.");
  }

  const league = await findLeagueByJoinCode(rawCode);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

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

  return {
    leagueId: String(league.id),
    courseName: String(league.course_name),
  };
}
