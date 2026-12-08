/**
 * Future mobile / golfer tournament join path.
 *
 * Join codes identify a tournament only. They are not authentication.
 * Enrollment and private tournament fields require an authenticated golfer.
 */

import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  normalizeJoinCode,
  isTournamentJoinCode,
} from "@/lib/join-codes";
import { ensureClubhouseMembership } from "@/lib/clubhouse/golfers";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";
import type { GolferJoinIdentity } from "@/lib/leagues/join-league";

export type TournamentJoinLookup = {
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
 * Does not return tournament id, name, course, status, or player data.
 */
export async function isTournamentJoinCodeJoinable(
  rawCode: string
): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const code = normalizeJoinCode(rawCode);
  if (!isTournamentJoinCode(code)) return false;

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  const { data, error } = await supabase
    .from("tournaments")
    .select("status")
    .ilike("join_code", code)
    .maybeSingle();

  if (error) {
    console.error("isTournamentJoinCodeJoinable:", error);
    throw new Error("Could not look up that join code.");
  }
  if (!data) return false;
  // Only open competitions are joinable; drafts stay private.
  return data.status === "upcoming" || data.status === "active";
}

export async function findTournamentByJoinCode(
  rawCode: string
): Promise<TournamentJoinLookup> {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const code = normalizeJoinCode(rawCode);
  if (!isTournamentJoinCode(code)) {
    throw new Error(
      "Enter a valid tournament join code (T + 6 digits, or a legacy AAA#### code)."
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  const { data, error } = await supabase
    .from("tournaments")
    .select("id, name, course_name, clubhouse_id, manager_id, status, join_code")
    .ilike("join_code", code)
    .maybeSingle();

  if (error) {
    console.error("findTournamentByJoinCode:", error);
    throw new Error("Could not look up that join code.");
  }
  if (!data) throw new Error("No tournament found for that join code.");
  if (data.status === "draft") {
    throw new Error("That tournament is not open for registration yet.");
  }
  if (data.status === "archived") {
    throw new Error(
      "That tournament is archived and no longer accepting joins."
    );
  }
  if (data.status === "completed") {
    throw new Error(
      "That tournament is completed and no longer accepting new registrations."
    );
  }
  return data as TournamentJoinLookup;
}

export async function joinTournamentByCode(
  rawCode: string,
  golfer: GolferJoinIdentity
): Promise<{
  tournamentId: string;
  courseName: string;
  clubhouseId: string | null;
}> {
  if (!golfer.playerId) {
    throw new Error("A registered FairCard golfer account is required.");
  }
  if (!golfer.subscriptionEligible) {
    throw new Error(
      "Golfer subscription is required before joining a tournament."
    );
  }

  const tournament = await findTournamentByJoinCode(rawCode);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Unable to connect to the database.");

  let clubhouseId = tournament.clubhouse_id
    ? String(tournament.clubhouse_id)
    : null;
  if (!clubhouseId && tournament.manager_id) {
    const { data: owner } = await supabase
      .from("managers")
      .select("clubhouse_id")
      .eq("id", tournament.manager_id)
      .maybeSingle();
    clubhouseId = owner?.clubhouse_id ? String(owner.clubhouse_id) : null;
  }

  if (clubhouseId) {
    await ensureClubhouseMembership({
      clubhouseId,
      golferId: golfer.playerId,
      leagueName: String(tournament.name),
    });
  }

  const { error } = await supabase.from("tournament_registrations").insert({
    tournament_id: tournament.id,
    golfer_id: golfer.playerId,
    status: "registered",
  });

  if (error) {
    if (error.code === "23505") {
      throw new Error("You are already registered for this tournament.");
    }
    console.error("joinTournamentByCode:", error);
    throw new Error("Could not join the tournament.");
  }

  if (clubhouseId) {
    await recordClubhouseActivity(clubhouseId, {
      activityType: "general",
      title: `Golfer joined ${tournament.name}`,
      summary: "Tournament enrollment via join code",
      href: `/dashboard/tournaments/${tournament.id}`,
      golferId: golfer.playerId,
    });
  }

  return {
    tournamentId: String(tournament.id),
    courseName: String(tournament.course_name),
    clubhouseId,
  };
}
