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

/**
 * Resolve the authorized clubhouse for a manager session.
 * Uses managers.clubhouse_id / clubhouse_managers only — never course-name lookup.
 * If a legacy manager has no clubhouse yet, creates a dedicated new one for them.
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

  if (manager.clubhouse_id) {
    // Confirm explicit authorization row
    const { data: auth } = await supabase
      .from("clubhouse_managers")
      .select("id")
      .eq("manager_id", session.id)
      .eq("clubhouse_id", manager.clubhouse_id)
      .maybeSingle();

    if (!auth) {
      await ensureClubhouseManagerLink(
        String(manager.clubhouse_id),
        session.id,
        "owner"
      );
    }

    const { data: existing, error } = await supabase
      .from("clubhouses")
      .select("*")
      .eq("id", manager.clubhouse_id)
      .maybeSingle();
    if (error) {
      console.error("resolveClubhouseForManager clubhouse:", error);
      return null;
    }
    if (existing) return mapClubhouse(existing as Record<string, unknown>);
  }

  // No authorized clubhouse yet — create a dedicated one (do NOT join by name)
  const courseName = String(manager.course_name || session.course_name).trim();
  const clubhouse = await createDedicatedClubhouse({ courseName });
  if (!clubhouse) return null;

  const { error: linkError } = await supabase
    .from("managers")
    .update({ clubhouse_id: clubhouse.id })
    .eq("id", session.id)
    .is("clubhouse_id", null);

  if (linkError) {
    console.error("resolveClubhouseForManager link manager:", linkError);
    return null;
  }

  await ensureClubhouseManagerLink(clubhouse.id, session.id, "owner");

  // Attach only this manager's leagues (by manager_id), never all leagues with same name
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
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse || clubhouse.id !== clubhouseId) {
    throw new Error("You do not have access to this clubhouse.");
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { data: auth } = await supabase
    .from("clubhouse_managers")
    .select("id")
    .eq("manager_id", session.id)
    .eq("clubhouse_id", clubhouseId)
    .maybeSingle();

  if (!auth) {
    throw new Error("You do not have access to this clubhouse.");
  }

  return clubhouse;
}
