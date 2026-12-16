import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type { GuestGolfer, GuestRound } from "@/lib/guests/types";

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

async function requireClubhouseId(session: ManagerSession): Promise<string> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found for this manager.");
  return clubhouse.id;
}

function mapGuest(row: Record<string, unknown>): GuestGolfer {
  return {
    id: String(row.id),
    clubhouse_id: String(row.clubhouse_id),
    first_name: String(row.first_name ?? ""),
    last_name: String(row.last_name ?? ""),
    handicap:
      row.handicap === null || row.handicap === undefined
        ? null
        : Number(row.handicap),
    status: row.status as GuestGolfer["status"],
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    archived_at: row.archived_at ? String(row.archived_at) : null,
  };
}

export async function listGuestGolfersForManager(
  session: ManagerSession,
  options?: { includeArchived?: boolean }
): Promise<GuestGolfer[]> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  let query = supabase
    .from("clubhouse_guest_golfers")
    .select("*")
    .eq("clubhouse_id", clubhouseId)
    .order("last_name", { ascending: true })
    .order("first_name", { ascending: true });
  if (!options?.includeArchived) {
    query = query.eq("status", "active");
  }
  const { data, error } = await query;
  if (error) {
    console.error("listGuestGolfersForManager:", error);
    throw new Error("Could not load guest golfers.");
  }
  return (data ?? []).map((r) => mapGuest(r as Record<string, unknown>));
}

export async function createGuestGolfer(
  session: ManagerSession,
  input: {
    first_name: string;
    last_name: string;
    handicap?: number | null;
  }
): Promise<GuestGolfer> {
  const clubhouseId = await requireClubhouseId(session);
  const first = input.first_name.trim();
  const last = input.last_name.trim();
  if (!first || !last) throw new Error("First and last name are required.");
  if (
    input.handicap !== null &&
    input.handicap !== undefined &&
    (input.handicap < -10 || input.handicap > 54)
  ) {
    throw new Error("Guest handicap must be between -10 and 54.");
  }

  const supabase = requireSupabase();
  const id = randomUUID();
  const { data, error } = await supabase
    .from("clubhouse_guest_golfers")
    .insert({
      id,
      clubhouse_id: clubhouseId,
      first_name: first,
      last_name: last,
      handicap: input.handicap ?? null,
      status: "active",
      created_by_manager_id: session.id,
    })
    .select("*")
    .single();
  if (error || !data) {
    console.error("createGuestGolfer:", error);
    throw new Error("Could not create guest golfer.");
  }
  return mapGuest(data as Record<string, unknown>);
}

export async function updateGuestGolfer(
  session: ManagerSession,
  guestId: string,
  patch: {
    first_name?: string;
    last_name?: string;
    handicap?: number | null;
    status?: "active" | "archived";
  }
): Promise<GuestGolfer> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  const { data: existing } = await supabase
    .from("clubhouse_guest_golfers")
    .select("id, clubhouse_id")
    .eq("id", guestId)
    .maybeSingle();
  if (!existing || String(existing.clubhouse_id) !== clubhouseId) {
    throw new Error("Guest golfer not found in this clubhouse.");
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.first_name !== undefined) updates.first_name = patch.first_name.trim();
  if (patch.last_name !== undefined) updates.last_name = patch.last_name.trim();
  if (patch.handicap !== undefined) updates.handicap = patch.handicap;
  if (patch.status !== undefined) {
    updates.status = patch.status;
    updates.archived_at =
      patch.status === "archived" ? new Date().toISOString() : null;
  }

  const { data, error } = await supabase
    .from("clubhouse_guest_golfers")
    .update(updates)
    .eq("id", guestId)
    .eq("clubhouse_id", clubhouseId)
    .select("*")
    .single();
  if (error || !data) {
    console.error("updateGuestGolfer:", error);
    throw new Error("Could not update guest golfer.");
  }
  return mapGuest(data as Record<string, unknown>);
}

export async function listGuestRounds(
  session: ManagerSession,
  guestId: string
): Promise<GuestRound[]> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  const { data: guest } = await supabase
    .from("clubhouse_guest_golfers")
    .select("id")
    .eq("id", guestId)
    .eq("clubhouse_id", clubhouseId)
    .maybeSingle();
  if (!guest) throw new Error("Guest golfer not found in this clubhouse.");

  const { data, error } = await supabase
    .from("guest_golf_rounds")
    .select("*")
    .eq("guest_golfer_id", guestId)
    .eq("clubhouse_id", clubhouseId)
    .order("played_on", { ascending: false });
  if (error) {
    console.error("listGuestRounds:", error);
    throw new Error("Could not load guest rounds.");
  }
  return (data ?? []).map((row) => ({
    id: String(row.id),
    guest_golfer_id: String(row.guest_golfer_id),
    played_on: String(row.played_on),
    holes: Number(row.holes) as 9 | 18,
    gross_score: row.gross_score === null ? null : Number(row.gross_score),
    net_score: row.net_score === null ? null : Number(row.net_score),
    handicap_used:
      row.handicap_used === null || row.handicap_used === undefined
        ? null
        : Number(row.handicap_used),
    notes: String(row.notes ?? ""),
    league_id: row.league_id ? String(row.league_id) : null,
    league_event_id: row.league_event_id ? String(row.league_event_id) : null,
    created_at: String(row.created_at),
  }));
}
