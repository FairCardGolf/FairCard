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
 * Resolve the stable clubhouse for a manager session.
 * Creates the clubhouse row when missing (safe for legacy managers).
 * Always validates the manager owns the clubhouse via managers.id + clubhouse_id.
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

  const courseName = String(manager.course_name || session.course_name).trim();
  if (!courseName) return null;
  const normalized = normalizeCourseName(courseName);

  const { data: byName } = await supabase
    .from("clubhouses")
    .select("*")
    .eq("name_normalized", normalized)
    .maybeSingle();

  let clubhouse = byName ? mapClubhouse(byName as Record<string, unknown>) : null;

  if (!clubhouse) {
    const now = new Date().toISOString();
    const { data: created, error: createError } = await supabase
      .from("clubhouses")
      .insert({
        name: courseName,
        name_normalized: normalized,
        created_at: now,
        updated_at: now,
      })
      .select("*")
      .maybeSingle();

    if (createError) {
      // Race: another request created it
      const { data: raced } = await supabase
        .from("clubhouses")
        .select("*")
        .eq("name_normalized", normalized)
        .maybeSingle();
      if (!raced) {
        console.error("resolveClubhouseForManager create:", createError);
        return null;
      }
      clubhouse = mapClubhouse(raced as Record<string, unknown>);
    } else if (created) {
      clubhouse = mapClubhouse(created as Record<string, unknown>);
    }
  }

  if (!clubhouse) return null;

  await supabase
    .from("managers")
    .update({ clubhouse_id: clubhouse.id })
    .eq("id", session.id)
    .is("clubhouse_id", null);

  await supabase
    .from("leagues")
    .update({ clubhouse_id: clubhouse.id })
    .eq("course_name", session.course_name)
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
  return clubhouse;
}
