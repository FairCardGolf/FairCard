import { getSession } from "@/lib/auth";
import { isManagerEmailVerified } from "@/lib/auth/email-verification";
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * Authenticated + email-verified manager session for Hub operations.
 * Unverified accounts cannot access protected pages or database mutations.
 */
export async function requireVerifiedManager(): Promise<ManagerSession> {
  const session = await getSession();
  if (!session) {
    throw new Error("Sign in required.");
  }
  const verified = await isManagerEmailVerified(session.id);
  if (!verified) {
    throw new Error(
      "Verify your email before accessing Manager Hub. Check your inbox for the activation link."
    );
  }
  return session;
}

const SCORE_EDIT_ROLES = new Set([
  "owner",
  "manager",
  "course_manager",
  "league_manager",
  "tournament_manager",
  "scorekeeper",
]);

export async function requireScoreEditPermission(
  session: ManagerSession
): Promise<{ clubhouseId: string; role: string }> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) {
    throw new Error("Clubhouse not found.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { data: link } = await supabase
    .from("clubhouse_managers")
    .select("role, can_correct_finalized_results")
    .eq("clubhouse_id", clubhouse.id)
    .eq("manager_id", session.id)
    .maybeSingle();

  if (!link) {
    throw new Error("You are not authorized for this clubhouse.");
  }
  const role = String(link.role);
  if (!SCORE_EDIT_ROLES.has(role)) {
    throw new Error("You do not have permission to edit scores.");
  }
  return {
    clubhouseId: clubhouse.id,
    role,
  };
}
