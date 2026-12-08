import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type { Clubhouse } from "@/lib/clubhouse/types";

function normalizeCourseName(name: string) {
  return name.trim().toLowerCase();
}

function mapClubhouse(row: Record<string, unknown>): Clubhouse {
  return {
    id: String(row.id),
    name: String(row.name),
    name_normalized: String(row.name_normalized),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/**
 * Create a brand-new clubhouse for a manager.
 * Never attaches to an existing clubhouse by matching course name.
 */
export async function createDedicatedClubhouse(input: {
  courseName: string;
}): Promise<Clubhouse | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const courseName = input.courseName.trim() || "FairCard Clubhouse";
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("clubhouses")
    .insert({
      name: courseName,
      name_normalized: normalizeCourseName(courseName),
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (error || !data) {
    console.error("createDedicatedClubhouse:", error);
    return null;
  }
  return mapClubhouse(data as Record<string, unknown>);
}

async function ensureClubhouseManagerLink(
  clubhouseId: string,
  managerId: string,
  role: "owner" | "manager" = "owner"
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("clubhouse_managers").insert({
    clubhouse_id: clubhouseId,
    manager_id: managerId,
    role,
  });
  if (error && error.code !== "23505") {
    console.error("ensureClubhouseManagerLink:", error);
  }
}

async function loadClubhouseById(clubhouseId: string): Promise<Clubhouse | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("clubhouses")
    .select("*")
    .eq("id", clubhouseId)
    .maybeSingle();
  if (error) {
    console.error("loadClubhouseById:", error);
    return null;
  }
  if (!data) return null;
  return mapClubhouse(data as Record<string, unknown>);
}

/**
 * Resolve the authorized clubhouse for a manager session.
 *
 * Authorization comes only from an active `clubhouse_managers` row.
 * A stale `managers.clubhouse_id` after staff revocation must NEVER
 * recreate membership or grant owner access.
 */
export async function resolveClubhouseForManager(
  session: ManagerSession
): Promise<Clubhouse | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data: manager, error: managerError } = await supabase
    .from("managers")
    .select("id, course_name, clubhouse_id")
    .eq("id", session.id)
    .maybeSingle();

  if (managerError) {
    console.error("resolveClubhouseForManager manager:", managerError);
    return null;
  }
  if (!manager || manager.id !== session.id) return null;

  const { data: memberships, error: membershipError } = await supabase
    .from("clubhouse_managers")
    .select("clubhouse_id, role")
    .eq("manager_id", session.id);

  if (membershipError) {
    console.error("resolveClubhouseForManager memberships:", membershipError);
    return null;
  }

  const activeIds = (memberships ?? [])
    .map((row) => String(row.clubhouse_id))
    .filter(Boolean);

  const preferredId = manager.clubhouse_id
    ? String(manager.clubhouse_id)
    : null;

  // Stale pointer after revocation: clear it; do not re-insert membership.
  if (preferredId && !activeIds.includes(preferredId)) {
    await supabase
      .from("managers")
      .update({ clubhouse_id: null, updated_at: new Date().toISOString() })
      .eq("id", session.id)
      .eq("clubhouse_id", preferredId);
  }

  if (activeIds.length > 0) {
    const clubhouseId =
      preferredId && activeIds.includes(preferredId)
        ? preferredId
        : activeIds[0]!;

    // Keep managers.clubhouse_id aligned with an authorized membership only.
    if (preferredId !== clubhouseId) {
      await supabase
        .from("managers")
        .update({
          clubhouse_id: clubhouseId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", session.id);
    }

    return loadClubhouseById(clubhouseId);
  }

  // No active membership — create a dedicated clubhouse for this manager
  // (self-serve owner path). Never attach to another course by name.
  const courseName = String(manager.course_name || session.course_name).trim();
  const clubhouse = await createDedicatedClubhouse({ courseName });
  if (!clubhouse) return null;

  const { error: linkError } = await supabase
    .from("managers")
    .update({ clubhouse_id: clubhouse.id })
    .eq("id", session.id)
    .is("clubhouse_id", null);

  if (linkError) {
    // Another concurrent request may have linked them; re-read memberships.
    console.error("resolveClubhouseForManager link manager:", linkError);
  } else {
    await ensureClubhouseManagerLink(clubhouse.id, session.id, "owner");
  }

  // Confirm membership exists before returning (fail closed if link failed).
  const { data: auth } = await supabase
    .from("clubhouse_managers")
    .select("id")
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouse.id)
    .maybeSingle();

  if (!auth) {
    // Race: membership may already exist under a different clubhouse.
    const { data: again } = await supabase
      .from("clubhouse_managers")
      .select("clubhouse_id")
      .eq("manager_id", session.id)
      .limit(1)
      .maybeSingle();
    if (again?.clubhouse_id) {
      return loadClubhouseById(String(again.clubhouse_id));
    }
    return null;
  }

  // Attach only this manager's unscoped leagues (by manager_id).
  await supabase
    .from("leagues")
    .update({ clubhouse_id: clubhouse.id })
    .eq("manager_id", session.id)
    .is("clubhouse_id", null);

  return clubhouse;
}

export async function assertManagerClubhouseAccess(
  session: ManagerSession,
  clubhouseId: string
): Promise<Clubhouse> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  // Fail closed: require an active membership row for THIS clubhouse.
  const { data: auth } = await supabase
    .from("clubhouse_managers")
    .select("id")
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouseId)
    .maybeSingle();

  if (!auth) {
    throw new Error("You do not have access to this clubhouse.");
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse || clubhouse.id !== clubhouseId) {
    throw new Error("You do not have access to this clubhouse.");
  }

  return clubhouse;
}
