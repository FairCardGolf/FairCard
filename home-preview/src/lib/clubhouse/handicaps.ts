import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";
import {
  assertHandicapInRange,
  parseHandicapInput,
} from "@/lib/handicaps/format";

export type ApproveHandicapInput = {
  membershipId: string;
  startingHandicapRaw: string;
  notes?: string;
};

/**
 * Approve an initial FairCard Handicap for a clubhouse membership.
 * Uses a single Postgres transaction (faircard_approve_membership_handicap):
 * - Locks membership + golfer rows
 * - Rejects duplicate approvals (status must still be pending_review)
 * - Writes append-only handicap_history
 * - Never overwrites an established global FairCard Handicap
 */
export async function approveMembershipHandicap(
  session: ManagerSession,
  input: ApproveHandicapInput
): Promise<{ updatedGlobal: boolean }> {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found for this manager.");

  const starting = parseHandicapInput(input.startingHandicapRaw);
  if (starting === null) {
    throw new Error(
      "Enter a valid handicap (decimals and plus handicaps like +2.5 are supported)."
    );
  }
  assertHandicapInRange(starting);

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { data, error } = await supabase.rpc(
    "faircard_approve_membership_handicap",
    {
      p_manager_id: session.id,
      p_membership_id: input.membershipId,
      p_starting_handicap: starting,
      p_notes: (input.notes ?? "").trim(),
    }
  );

  if (error) {
    const message = error.message || "Could not approve handicap.";
    if (/already been reviewed/i.test(message)) {
      throw new Error("This golfer has already been reviewed.");
    }
    if (/not found for this clubhouse/i.test(message)) {
      throw new Error("Membership not found for this clubhouse.");
    }
    if (/Manager clubhouse not found/i.test(message)) {
      throw new Error("Clubhouse not found for this manager.");
    }
    console.error("approveMembershipHandicap rpc:", error);
    throw new Error("Could not approve the FairCard Handicap.");
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error("Could not approve the FairCard Handicap.");
  }

  // Defense in depth: RPC already scopes by manager clubhouse_id
  if (String(row.clubhouse_id) !== clubhouse.id) {
    throw new Error("You do not have access to this clubhouse.");
  }

  const updatedGlobal = Boolean(row.updated_global);
  const golferId = String(row.golfer_id);

  const { data: golfer } = await supabase
    .from("golfers")
    .select("first_name, last_name")
    .eq("id", golferId)
    .maybeSingle();

  const fullName = golfer
    ? `${golfer.first_name} ${golfer.last_name}`.trim()
    : "Golfer";

  await recordClubhouseActivity(clubhouse.id, {
    activityType: "handicap_approved",
    title: `FairCard Handicap approved for ${fullName}`,
    summary: updatedGlobal
      ? "Initial FairCard Handicap set"
      : "Clubhouse provisional handicap set (global FairCard Handicap unchanged)",
    href: "/dashboard/players",
    golferId,
    managerId: session.id,
  });

  return { updatedGlobal };
}
