import { getSession } from "@/lib/auth";
import { isManagerEmailVerified } from "@/lib/auth/email-verification";
import {
  denialMessage,
  normalizeClubhouseRole,
  roleHasCapability,
  type ClubhouseCapability,
} from "@/lib/auth/capabilities";
import { staffCapabilityMigrationMessage } from "@/lib/auth/db-security";
import { managerNeedsTermsAcceptance } from "@/lib/legal/service";
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getSupabaseAdmin } from "@/lib/supabase";

export type RequireVerifiedManagerOptions = {
  /**
   * Skip active-Terms gate (only for the legal acceptance action itself).
   * Hub mutations default to enforcing acceptance when Terms are active.
   */
  skipTermsGate?: boolean;
};

/**
 * Authenticated + email-verified manager session for Hub operations.
 * Unverified accounts cannot access protected pages or database mutations.
 * When an active Terms version exists, acceptance is required unless skipped.
 */
export async function requireVerifiedManager(
  options: RequireVerifiedManagerOptions = {}
): Promise<ManagerSession> {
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
  if (!options.skipTermsGate) {
    if (await managerNeedsTermsAcceptance(session.id)) {
      throw new Error(
        "Accept the current FairCard Terms and Conditions before using Manager Hub."
      );
    }
  }
  return session;
}

export type ClubhousePermission = {
  clubhouseId: string;
  role: string;
};

async function loadClubhouseRole(
  session: ManagerSession
): Promise<ClubhousePermission> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) {
    throw new Error("Clubhouse not found.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { data: link, error } = await supabase
    .from("clubhouse_managers")
    .select("role, can_correct_finalized_results")
    .eq("clubhouse_id", clubhouse.id)
    .eq("manager_id", session.id)
    .maybeSingle();

  if (error) {
    console.error("loadClubhouseRole:", error.code ?? "error");
    throw new Error("Could not verify clubhouse permissions.");
  }
  if (!link) {
    throw new Error("You are not authorized for this clubhouse.");
  }

  return {
    clubhouseId: clubhouse.id,
    role: normalizeClubhouseRole(String(link.role)),
  };
}

/**
 * Server + database capability check for clubhouse mutations.
 * Fails closed for readonly and unknown roles.
 */
export async function requireClubhouseCapability(
  session: ManagerSession,
  capability: ClubhouseCapability
): Promise<ClubhousePermission> {
  const permission = await loadClubhouseRole(session);

  if (!roleHasCapability(permission.role, capability)) {
    throw new Error(denialMessage(capability));
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  // Second line of defense: Postgres capability function (migration 20260413).
  const { error } = await supabase.rpc("assert_clubhouse_capability", {
    p_manager_id: session.id,
    p_clubhouse_id: permission.clubhouseId,
    p_capability: capability,
  });

  if (error) {
    const missingFn =
      error.code === "PGRST202" ||
      error.code === "42883" ||
      /assert_clubhouse_capability|could not find the function/i.test(
        error.message ?? ""
      );
    if (missingFn) {
      // Server matrix already enforced above. DB RPC remains required —
      // do not bypass; operators must apply 20260413_staff_role_enforcement.sql.
      console.error(
        "assert_clubhouse_capability missing — apply migration 20260413_staff_role_enforcement.sql"
      );
      throw new Error(staffCapabilityMigrationMessage());
    }
    if (
      error.code === "42501" ||
      /permission denied|not authorized|capability/i.test(error.message ?? "")
    ) {
      throw new Error(denialMessage(capability));
    }
    console.error("assert_clubhouse_capability:", error.code ?? "error");
    throw new Error("Could not verify clubhouse permissions.");
  }

  return permission;
}

/** Score edits: scorekeeper and above (not readonly). */
export async function requireScoreEditPermission(
  session: ManagerSession
): Promise<ClubhousePermission> {
  return requireClubhouseCapability(session, "scoring.edit");
}

/**
 * Personal account updates (profile, password, own notifications).
 * Still requires an active clubhouse membership.
 */
export async function requireAccountSelfPermission(
  session: ManagerSession
): Promise<ClubhousePermission> {
  return requireClubhouseCapability(session, "account.self");
}
