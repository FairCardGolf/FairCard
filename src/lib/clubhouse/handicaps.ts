import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";
import {
  assertHandicapInRange,
  isEstablishedGlobalHandicap,
  parseHandicapInput,
  type HandicapStatus,
} from "@/lib/handicaps/format";

export type ApproveHandicapInput = {
  membershipId: string;
  startingHandicapRaw: string;
  notes?: string;
};

/**
 * Approve an initial FairCard Handicap for a clubhouse membership.
 * - Never overwrites an established global handicap (manager_approved,
 *   faircard_calculated, or official) when a golfer joins another clubhouse.
 * - Always writes handicap_history.
 * - Labels remain FairCard Handicap (not USGA Official) for manager approvals.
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

  const { data: membership, error: membershipError } = await supabase
    .from("clubhouse_memberships")
    .select("*")
    .eq("id", input.membershipId)
    .eq("clubhouse_id", clubhouse.id)
    .maybeSingle();

  if (membershipError) {
    console.error("approveMembershipHandicap membership:", membershipError);
    throw new Error("Could not load membership.");
  }
  if (!membership) {
    throw new Error("Membership not found for this clubhouse.");
  }
  if (membership.handicap_review_status !== "pending_review") {
    throw new Error("This golfer has already been reviewed.");
  }

  const { data: golfer, error: golferError } = await supabase
    .from("golfers")
    .select("*")
    .eq("id", membership.golfer_id)
    .maybeSingle();

  if (golferError || !golfer) {
    throw new Error("Golfer account not found.");
  }

  const now = new Date().toISOString();
  const notes = (input.notes ?? "").trim();
  const globalStatus = String(golfer.handicap_status) as HandicapStatus;
  const previousGlobal =
    golfer.faircard_handicap == null ? null : Number(golfer.faircard_handicap);

  const canSetGlobal =
    !isEstablishedGlobalHandicap(globalStatus) ||
    golfer.faircard_handicap == null;

  // Always store clubhouse provisional (FairCard Handicap — not USGA Official)
  const { error: membershipUpdateError } = await supabase
    .from("clubhouse_memberships")
    .update({
      provisional_handicap: starting,
      handicap_review_status: "manager_approved",
      review_notes: notes,
      reviewed_by_manager_id: session.id,
      reviewed_at: now,
      updated_at: now,
    })
    .eq("id", membership.id)
    .eq("clubhouse_id", clubhouse.id)
    .eq("handicap_review_status", "pending_review");

  if (membershipUpdateError) {
    console.error(
      "approveMembershipHandicap update membership:",
      membershipUpdateError
    );
    throw new Error("Could not save the handicap approval.");
  }

  await supabase.from("handicap_history").insert({
    golfer_id: golfer.id,
    clubhouse_id: clubhouse.id,
    previous_handicap: membership.provisional_handicap,
    new_handicap: starting,
    changed_at: now,
    manager_id: session.id,
    reason: notes || "Manager assigned initial FairCard Handicap",
    source: "manager_approval",
    scope: "clubhouse_provisional",
  });

  let updatedGlobal = false;
  if (canSetGlobal) {
    const { error: golferUpdateError } = await supabase
      .from("golfers")
      .update({
        faircard_handicap: starting,
        handicap_status: "manager_approved",
        updated_at: now,
      })
      .eq("id", golfer.id);

    if (golferUpdateError) {
      console.error(
        "approveMembershipHandicap update golfer:",
        golferUpdateError
      );
      throw new Error("Could not update the FairCard Handicap.");
    }

    await supabase.from("handicap_history").insert({
      golfer_id: golfer.id,
      clubhouse_id: clubhouse.id,
      previous_handicap: previousGlobal,
      new_handicap: starting,
      changed_at: now,
      manager_id: session.id,
      reason: notes || "Initial FairCard Handicap approved by clubhouse manager",
      source: "manager_approval",
      scope: "global",
    });
    updatedGlobal = true;
  }

  const fullName = `${golfer.first_name} ${golfer.last_name}`.trim();
  await recordClubhouseActivity(clubhouse.id, {
    activityType: "handicap_approved",
    title: `FairCard Handicap approved for ${fullName}`,
    summary: updatedGlobal
      ? "Initial FairCard Handicap set"
      : "Clubhouse provisional handicap set (global FairCard Handicap unchanged)",
    href: "/dashboard/players",
    golferId: String(golfer.id),
    managerId: session.id,
  });

  // Clear unread handicap-review notifications for this golfer
  await supabase
    .from("manager_notifications")
    .update({ read_at: now })
    .eq("clubhouse_id", clubhouse.id)
    .eq("type", "handicap_review_required")
    .eq("related_golfer_id", golfer.id)
    .is("read_at", null);

  return { updatedGlobal };
}
