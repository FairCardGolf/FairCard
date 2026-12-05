import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import type { ManagerNotification } from "@/lib/clubhouse/types";

export type NotificationInput = {
  type:
    | "golfer_joined_clubhouse"
    | "handicap_review_required"
    | "pairings_required"
    | "tee_times_required"
    | "results_attention"
    | "general";
  title: string;
  body?: string;
  href?: string;
  relatedGolferId?: string | null;
  relatedLeagueId?: string | null;
  relatedEventId?: string | null;
};

async function managersForClubhouse(clubhouseId: string): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  // Only explicitly authorized managers (never name-matched)
  const { data } = await supabase
    .from("clubhouse_managers")
    .select("manager_id")
    .eq("clubhouse_id", clubhouseId);
  return (data ?? []).map((row) => String(row.manager_id));
}

/** Notify every manager of a clubhouse (one row each). Ignores unique conflicts. */
export async function notifyClubhouseManagers(
  clubhouseId: string,
  input: NotificationInput
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;

  const managerIds = await managersForClubhouse(clubhouseId);
  if (managerIds.length === 0) return;

  const rows = managerIds.map((managerId) => ({
    clubhouse_id: clubhouseId,
    manager_id: managerId,
    type: input.type,
    title: input.title,
    body: input.body ?? "",
    href: input.href ?? "/dashboard",
    related_golfer_id: input.relatedGolferId ?? null,
    related_league_id: input.relatedLeagueId ?? null,
    related_event_id: input.relatedEventId ?? null,
  }));

  for (const row of rows) {
    const { error } = await supabase.from("manager_notifications").insert(row);
    if (error && error.code !== "23505") {
      console.error("notifyClubhouseManagers:", error);
    }
  }
}

export async function listNotificationsForManager(
  session: ManagerSession,
  limit = 20
): Promise<ManagerNotification[]> {
  if (!isSupabaseConfigured()) return [];
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return [];

  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("manager_notifications")
    .select("id, type, title, body, href, created_at, read_at")
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouse.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("listNotificationsForManager:", error);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    type: String(row.type),
    title: String(row.title),
    body: String(row.body ?? ""),
    href: String(row.href ?? "/dashboard"),
    createdAt: String(row.created_at),
    readAt: row.read_at ? String(row.read_at) : null,
  }));
}

export async function countUnreadNotifications(
  session: ManagerSession
): Promise<number> {
  if (!isSupabaseConfigured()) return 0;
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return 0;

  const supabase = getSupabaseAdmin();
  if (!supabase) return 0;

  const { count, error } = await supabase
    .from("manager_notifications")
    .select("id", { count: "exact", head: true })
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouse.id)
    .is("read_at", null);

  if (error) {
    console.error("countUnreadNotifications:", error);
    return 0;
  }
  return count ?? 0;
}

export async function markNotificationRead(
  session: ManagerSession,
  notificationId: string
): Promise<void> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { error } = await supabase
    .from("manager_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouse.id)
    .is("read_at", null);

  if (error) {
    console.error("markNotificationRead:", error);
    throw new Error("Could not mark notification as read.");
  }
}

export async function markAllNotificationsRead(
  session: ManagerSession
): Promise<void> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { error } = await supabase
    .from("manager_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouse.id)
    .is("read_at", null);

  if (error) {
    console.error("markAllNotificationsRead:", error);
    throw new Error("Could not mark notifications as read.");
  }
}
