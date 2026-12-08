import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import type { ClubhouseActivityItem } from "@/lib/clubhouse/types";

export type ActivityInput = {
  activityType:
    | "golfer_joined_clubhouse"
    | "golfer_joined_league"
    | "league_created"
    | "tournament_created"
    | "handicap_approved"
    | "handicap_adjusted"
    | "pairings_updated"
    | "tee_times_assigned"
    | "scores_submitted"
    | "score_corrected"
    | "results_finalized"
    | "course_updated"
    | "course_ratings_updated"
    | "staff_permission_changed"
    | "account_security_changed"
    | "clubhouse_updated"
    | "general";
  title: string;
  summary?: string;
  href?: string;
  golferId?: string | null;
  leagueId?: string | null;
  relatedEventId?: string | null;
  managerId?: string | null;
};

export async function recordClubhouseActivity(
  clubhouseId: string,
  input: ActivityInput
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;

  const { error } = await supabase.from("clubhouse_activity").insert({
    clubhouse_id: clubhouseId,
    activity_type: input.activityType,
    title: input.title,
    summary: input.summary ?? "",
    href: input.href ?? "/dashboard",
    golfer_id: input.golferId ?? null,
    league_id: input.leagueId ?? null,
    manager_id: input.managerId ?? null,
    related_event_id: input.relatedEventId ?? null,
  });

  if (error) {
    console.error("recordClubhouseActivity:", error);
  }
}

export async function listRecentActivityForManager(
  session: ManagerSession,
  limit = 12
): Promise<ClubhouseActivityItem[]> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return [];

  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("clubhouse_activity")
    .select("id, activity_type, title, summary, href, created_at")
    .eq("clubhouse_id", clubhouse.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("listRecentActivityForManager:", error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    activityType: String(row.activity_type),
    title: String(row.title),
    summary: String(row.summary ?? ""),
    href: String(row.href ?? "/dashboard"),
    createdAt: String(row.created_at),
  }));
}
