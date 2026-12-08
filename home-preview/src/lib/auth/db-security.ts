import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * Detect whether staff capability RPCs from 20260413 are installed.
 * Used to surface an actionable migration message (never bypasses checks).
 */
export async function isStaffCapabilityRpcAvailable(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  // Probe with impossible UUIDs — missing function → PostgREST/Postgres error;
  // installed function → permission denied (42501) or success void.
  const { error } = await supabase.rpc("assert_clubhouse_capability", {
    p_manager_id: "00000000-0000-0000-0000-000000000000",
    p_clubhouse_id: "00000000-0000-0000-0000-000000000000",
    p_capability: "account.self",
  });

  if (!error) return true;

  const missingFn =
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /assert_clubhouse_capability|could not find the function/i.test(
      error.message ?? ""
    );
  return !missingFn;
}

export async function isStandingsDisplayTokensTableAvailable(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase
    .from("standings_display_tokens")
    .select("id")
    .limit(1);
  if (!error) return true;
  return !(
    error.code === "42P01" ||
    /standings_display_tokens|does not exist/i.test(error.message ?? "")
  );
}

export const STAFF_ROLE_MIGRATION =
  "20260413_staff_role_enforcement.sql";
export const STANDINGS_TV_MIGRATION =
  "20260414_standings_display_tokens.sql";

export function staffCapabilityMigrationMessage() {
  return `Staff permission checks are not configured in the database yet. In Supabase SQL Editor, run ${STAFF_ROLE_MIGRATION} (after 20260412), then ${STANDINGS_TV_MIGRATION} for TV display links.`;
}

export function standingsTvMigrationMessage() {
  return `TV display tokens are not configured yet. In Supabase SQL Editor, run ${STANDINGS_TV_MIGRATION} after ${STAFF_ROLE_MIGRATION}.`;
}
